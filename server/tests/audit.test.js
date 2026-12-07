import bcrypt from 'bcrypt';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connectDB, disconnectDB } from '../config/db.js';
import { createApp } from '../app.js';
import User from '../models/User.js';
import Document from '../models/Document.js';
import Share from '../models/Share.js';
import AuditLog, { AUDIT_ACTIONS } from '../models/AuditLog.js';
import AuditChainState from '../models/AuditChainState.js';
import { appendAuditLog, verifyAuditChain } from '../services/auditService.js';
import {
  clearTestLocalStorage,
  createAuthenticatedAgent,
  createSamplePdfBuffer,
} from './testHelpers.js';
import request from 'supertest';

let app;

describe('Phase 7: Tamper-Evident Audit Chain (G5), Concurrency, Isolation & Admin Auth', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    await connectDB();
    app = createApp();
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Document.deleteMany({}),
      Share.deleteMany({}),
      AuditLog.collection.deleteMany({}),
      AuditChainState.deleteMany({}),
      clearTestLocalStorage(),
    ]);
  });

  afterAll(async () => {
    await clearTestLocalStorage();
    await disconnectDB();
  });

  it('G5: logs full lifecycle once per action, blocks API/ORM mutation, and detects DB tampering or deletion', async () => {
    const owner = await createAuthenticatedAgent(app, {
      name: 'Owner Alice',
      email: 'alice@example.com',
    });
    const viewer = await createAuthenticatedAgent(app, {
      name: 'Viewer Bob',
      email: 'bob@example.com',
    });

    // 1. Upload
    const up = await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSamplePdfBuffer('Audit Life'), 'audit.pdf');
    expect(up.status).toBe(201);
    const docId = up.body.document.id;

    // 2. Share
    const sh = await owner.agent
      .post(`/api/documents/${docId}/share`)
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ recipientEmail: 'bob@example.com', permission: 'DOWNLOAD' });
    expect(sh.status).toBe(201);
    const shareId = sh.body.share.id;

    // 3. View
    expect((await viewer.agent.get(`/api/documents/${docId}/view`)).status).toBe(200);

    // 4. Download
    expect((await viewer.agent.get(`/api/documents/${docId}/download`)).status).toBe(200);

    // 5. Revoke
    expect(
      (
        await owner.agent
          .delete(`/api/documents/${docId}/shares/${shareId}`)
          .set('X-CSRF-Token', owner.csrfToken)
      ).status
    ).toBe(200);

    // 6. Verify exactly one event per action
    const docEvents = await AuditLog.find({ documentId: docId }).sort({ sequence: 1 });
    expect(docEvents.map((e) => e.action)).toEqual([
      AUDIT_ACTIONS.DOCUMENT_UPLOAD,
      AUDIT_ACTIONS.DOCUMENT_SHARE,
      AUDIT_ACTIONS.DOCUMENT_VIEW,
      AUDIT_ACTIONS.DOCUMENT_DOWNLOAD,
      AUDIT_ACTIONS.DOCUMENT_REVOKE,
    ]);

    const loginEvents = await AuditLog.find({ action: AUDIT_ACTIONS.LOGIN_SUCCESS });
    expect(loginEvents).toHaveLength(2); // Alice + Bob

    // Chain is valid
    const verifyRes = await owner.agent.get('/api/audit/verify');
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.valid).toBe(true);
    expect(verifyRes.body.totalRecords).toBe(7);

    // 7-8. Attempt to modify or delete audit record through API -> rejected (405)
    const targetAuditId = docEvents[0]._id.toString();
    expect(
      (
        await owner.agent
          .put(`/api/audit/${targetAuditId}`)
          .set('X-CSRF-Token', owner.csrfToken)
          .send({ action: 'TAMPERED' })
      ).status
    ).toBe(405);
    expect(
      (
        await owner.agent
          .delete(`/api/audit/${targetAuditId}`)
          .set('X-CSRF-Token', owner.csrfToken)
      ).status
    ).toBe(405);

    // Mongoose ODM mutation hooks also block tampering
    await expect(
      AuditLog.updateOne({ _id: docEvents[0]._id }, { $set: { action: 'LOGIN_SUCCESS' } })
    ).rejects.toThrow();
    await expect(AuditLog.deleteOne({ _id: docEvents[0]._id })).rejects.toThrow();

    // 9. Simulate raw DB record modification -> chain validation must fail
    await AuditLog.collection.updateOne(
      { _id: docEvents[1]._id },
      { $set: { 'metadata.permission': 'VIEW' } }
    );
    const tamperedCheck = await verifyAuditChain();
    expect(tamperedCheck.valid).toBe(false);
    expect(tamperedCheck.issues.length).toBeGreaterThan(0);

    // Restore then simulate missing record -> chain validation must fail
    await AuditLog.collection.deleteOne({ _id: docEvents[1]._id });
    const missingCheck = await verifyAuditChain();
    expect(missingCheck.valid).toBe(false);
    expect(missingCheck.issues.length).toBeGreaterThan(0);
  });

  it('maintains valid hash chain under high-concurrency audit writes', async () => {
    const user = await createAuthenticatedAgent(app, {
      name: 'Concurrent User',
      email: 'conc@example.com',
    });

    await Promise.all(
      Array.from({ length: 15 }, (_, idx) =>
        appendAuditLog({
          actorId: user.user.id,
          action: AUDIT_ACTIONS.LOGIN_SUCCESS,
          documentId: null,
          metadata: { burstIndex: idx },
        })
      )
    );

    const check = await verifyAuditChain();
    expect(check.valid).toBe(true);
    expect(check.totalRecords).toBe(16); // 1 initial login + 15 concurrent writes

    const logs = await AuditLog.find({}).sort({ sequence: 1 }).lean();
    expect(logs.map((l) => l.sequence)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
  });

  it('prevents cross-user audit access and enforces admin-only endpoints', async () => {
    const alice = await createAuthenticatedAgent(app, {
      name: 'Alice',
      email: 'alice@example.com',
    });
    const bob = await createAuthenticatedAgent(app, {
      name: 'Bob',
      email: 'bob@example.com',
    });

    const up = await alice.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', alice.csrfToken)
      .attach('file', createSamplePdfBuffer(), 'alice-only.pdf');
    const aliceDocId = up.body.document.id;

    // Bob cannot query Alice's document audit logs
    const bobProbe = await bob.agent.get(`/api/audit?documentId=${aliceDocId}`);
    expect(bobProbe.status).toBe(403);

    // Bob's general audit listing never includes Alice's document events
    const bobLogs = await bob.agent.get('/api/audit');
    expect(bobLogs.status).toBe(200);
    expect(bobLogs.body.logs.every((l) => l.document === null)).toBe(true);

    // Regular users cannot access admin endpoints
    expect((await bob.agent.get('/api/admin/overview')).status).toBe(403);

    // Seeded admin can log in and access admin overview + all logs
    const passwordHash = await bcrypt.hash('AdminStrongPass!123', 4);
    await User.create({
      name: 'System Admin',
      email: 'admin@example.com',
      passwordHash,
      role: 'admin',
    });

    const adminAgent = request.agent(app);
    const csrfRes = await adminAgent.get('/api/auth/csrf-token');
    const adminLogin = await adminAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfRes.body.csrfToken)
      .send({ email: 'admin@example.com', password: 'AdminStrongPass!123' });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.role).toBe('admin');

    const overview = await adminAgent.get('/api/admin/overview');
    expect(overview.status).toBe(200);
    expect(overview.body.overview.totalUsers).toBe(3);
    expect(overview.body.overview.totalDocuments).toBe(1);

    const allLogs = await adminAgent.get('/api/audit');
    expect(allLogs.status).toBe(200);
    expect(allLogs.body.logs.some((l) => l.document?.id === aliceDocId)).toBe(true);
  });
});
