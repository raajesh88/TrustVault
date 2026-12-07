import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDB, disconnectDB, redactSensitiveUri } from '../config/db.js';
import { createApp } from '../app.js';
import User from '../models/User.js';
import Document from '../models/Document.js';
import Share from '../models/Share.js';
import AuditLog from '../models/AuditLog.js';
import AuditChainState from '../models/AuditChainState.js';
import {
  clearTestLocalStorage,
  createAuthenticatedAgent,
  createSamplePdfBuffer,
} from './testHelpers.js';

let app;

describe('Phase 9: Additional Security Controls (Expiry, CORS, Rate Limit, Profile, DOCX, Stats)', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    await connectDB();
    app = createApp();
  });

  beforeEach(async () => {
    delete process.env.AUTH_RATE_LIMIT_MAX;
    await Promise.all([
      User.deleteMany({}),
      Document.deleteMany({}),
      Share.deleteMany({}),
      AuditLog.collection.deleteMany({}),
      AuditChainState.deleteMany({}),
      mongoose.connection.collection('sessions').deleteMany({}),
      clearTestLocalStorage(),
    ]);
  });

  afterAll(async () => {
    delete process.env.AUTH_RATE_LIMIT_MAX;
    await clearTestLocalStorage();
    await disconnectDB();
  });

  it('rejects expired sessions across auth and document endpoints', async () => {
    const user = await createAuthenticatedAgent(app, {
      name: 'Session User',
      email: 'session@example.com',
    });

    expect((await user.agent.get('/api/auth/me')).status).toBe(200);

    // Expire all sessions in MongoDB (simulate TTL expiration)
    await mongoose.connection.collection('sessions').deleteMany({});

    expect((await user.agent.get('/api/auth/me')).status).toBe(401);
    expect((await user.agent.get('/api/documents/owned')).status).toBe(401);
  });

  it('blocks requests from disallowed CORS origins', async () => {
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil-attacker.example');

    expect(res.status).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('enforces brute-force rate limiting on authentication endpoints', async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '3';
    const limitedApp = createApp();
    const agent = request.agent(limitedApp);
    const csrfRes = await agent.get('/api/auth/csrf-token');
    const token = csrfRes.body.csrfToken;

    for (let i = 0; i < 3; i += 1) {
      const attempt = await agent
        .post('/api/auth/login')
        .set('X-CSRF-Token', token)
        .send({ email: 'missing@example.com', password: 'WrongPassword!123' });
      expect(attempt.status).toBe(401);
    }

    const blocked = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', token)
      .send({ email: 'missing@example.com', password: 'WrongPassword!123' });
    expect(blocked.status).toBe(429);
  });

  it('validates DOCX OOXML signatures and rejects arbitrary ZIP disguised as DOCX', async () => {
    const user = await createAuthenticatedAgent(app, {
      name: 'Docx Tester',
      email: 'docx@example.com',
    });

    // Arbitrary ZIP without OOXML markers
    const fakeZip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x00, 0x00]);
    const badDocx = await user.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', user.csrfToken)
      .attach('file', fakeZip, 'fake.docx');
    expect(badDocx.status).toBe(400);

    // Valid OOXML DOCX signature containing [Content_Types].xml and word/
    const validDocx = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from('[Content_Types].xml word/document.xml', 'latin1'),
    ]);
    const okDocx = await user.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', user.csrfToken)
      .attach('file', validDocx, 'real.docx');
    expect(okDocx.status).toBe(201);
  });

  it('computes accurate live dashboard statistics and prevents profile role escalation', async () => {
    const alice = await createAuthenticatedAgent(app, {
      name: 'Alice Dash',
      email: 'alice@example.com',
    });
    const bob = await createAuthenticatedAgent(app, {
      name: 'Bob Dash',
      email: 'bob@example.com',
    });

    // Reject role escalation in profile update
    const escalate = await alice.agent
      .put('/api/users/profile')
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ name: 'Alice', role: 'admin' });
    expect(escalate.status).toBe(400);

    // Upload 2 docs by Alice, share 1 with Bob
    const up1 = await alice.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', alice.csrfToken)
      .attach('file', createSamplePdfBuffer('Doc 1'), 'doc1.pdf');
    await alice.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', alice.csrfToken)
      .attach('file', createSamplePdfBuffer('Doc 2'), 'doc2.pdf');

    await alice.agent
      .post(`/api/documents/${up1.body.document.id}/share`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientEmail: 'bob@example.com', permission: 'VIEW' });

    const aliceStats = await alice.agent.get('/api/dashboard/stats');
    expect(aliceStats.status).toBe(200);
    expect(aliceStats.body.stats).toEqual({
      totalDocumentsOwned: 2,
      documentsSharedWithOthers: 1,
      documentsSharedWithMe: 0,
      activeShares: 1,
    });

    const bobStats = await bob.agent.get('/api/dashboard/stats');
    expect(bobStats.status).toBe(200);
    expect(bobStats.body.stats).toEqual({
      totalDocumentsOwned: 0,
      documentsSharedWithOthers: 0,
      documentsSharedWithMe: 1,
      activeShares: 0,
    });

    const activity = await alice.agent.get('/api/dashboard/recent-activity');
    expect(activity.status).toBe(200);
    expect(activity.body.activities.length).toBeGreaterThanOrEqual(4);
  });

  it('redacts MongoDB credentials from error strings and exposes safe health status', async () => {
    const redacted = redactSensitiveUri(
      'querySrv ENOTFOUND mongodb+srv://Trustvault:SuperSecret123@cluster0.abcd.mongodb.net/trustvault'
    );
    expect(redacted).not.toContain('SuperSecret123');
    expect(redacted).not.toContain('Trustvault:SuperSecret123');
    expect(redacted).toContain('mongodb+srv://[REDACTED]@');

    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.database).toBe('connected');
    expect(healthRes.body.databaseName).toBe('trustvault_test');
    expect(JSON.stringify(healthRes.body)).not.toContain('mongodb');
  });
});
