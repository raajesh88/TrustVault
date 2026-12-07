import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connectDB, disconnectDB } from '../config/db.js';
import { createApp } from '../app.js';
import User from '../models/User.js';
import Document from '../models/Document.js';
import Share from '../models/Share.js';
import AuditLog, { AUDIT_ACTIONS } from '../models/AuditLog.js';
import AuditChainState from '../models/AuditChainState.js';
import {
  clearTestLocalStorage,
  createAuthenticatedAgent,
  createSamplePdfBuffer,
} from './testHelpers.js';

let app;

describe('Phase 5: Document Sharing, G3 Permission Enforcement & G4 Owner-Only Share', () => {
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

  it('G3: enforces VIEW vs DOWNLOAD permissions strictly on backend endpoints', async () => {
    const owner = await createAuthenticatedAgent(app, {
      name: 'Owner Alice',
      email: 'alice@example.com',
    });
    const viewer = await createAuthenticatedAgent(app, {
      name: 'Recipient Bob',
      email: 'bob@example.com',
    });

    const upload = await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSamplePdfBuffer('Shared Content'), 'contract.pdf');
    const docId = upload.body.document.id;

    // 1. Share with VIEW permission
    const shareView = await owner.agent
      .post(`/api/documents/${docId}/share`)
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ recipientEmail: 'bob@example.com', permission: 'VIEW' });

    expect(shareView.status).toBe(201);
    const shareId = shareView.body.share.id;

    // Prevent duplicate active share
    const dupShare = await owner.agent
      .post(`/api/documents/${docId}/share`)
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ recipientEmail: 'bob@example.com', permission: 'DOWNLOAD' });
    expect(dupShare.status).toBe(409);

    // 2. Bob can view
    const viewRes = await viewer.agent.get(`/api/documents/${docId}/view`);
    expect(viewRes.status).toBe(200);

    // 3. Bob CANNOT download -> must return 403
    const dlForbidden = await viewer.agent.get(`/api/documents/${docId}/download`);
    expect(dlForbidden.status).toBe(403);

    // 4. Owner upgrades permission to DOWNLOAD
    const upgradeRes = await owner.agent
      .patch(`/api/documents/${docId}/shares/${shareId}`)
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ permission: 'DOWNLOAD' });
    expect(upgradeRes.status).toBe(200);

    // 5. Bob can now both view and download
    expect((await viewer.agent.get(`/api/documents/${docId}/view`)).status).toBe(200);
    expect((await viewer.agent.get(`/api/documents/${docId}/download`)).status).toBe(200);

    // Shared-with-me endpoint lists the document
    const sharedList = await viewer.agent.get('/api/documents/shared-with-me');
    expect(sharedList.status).toBe(200);
    expect(sharedList.body.documents).toHaveLength(1);
    expect(sharedList.body.documents[0].permission).toBe('DOWNLOAD');
  });

  it('G4 (partial) & validation: rejects non-owner share attempts, invalid recipients, and self-shares', async () => {
    const owner = await createAuthenticatedAgent(app, {
      name: 'Owner Alice',
      email: 'alice@example.com',
    });
    const nonOwner = await createAuthenticatedAgent(app, {
      name: 'User Bob',
      email: 'bob@example.com',
    });
    const thirdUser = await createAuthenticatedAgent(app, {
      name: 'User Carol',
      email: 'carol@example.com',
    });

    const upload = await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSamplePdfBuffer(), 'policy.pdf');
    const docId = upload.body.document.id;

    // Non-owner cannot share or view share list
    const nonOwnerShare = await nonOwner.agent
      .post(`/api/documents/${docId}/share`)
      .set('X-CSRF-Token', nonOwner.csrfToken)
      .send({ recipientEmail: 'carol@example.com', permission: 'VIEW' });
    expect(nonOwnerShare.status).toBe(403);

    const nonOwnerList = await nonOwner.agent.get(`/api/documents/${docId}/shares`);
    expect(nonOwnerList.status).toBe(403);

    // Self-share and nonexistent recipient rejected
    const selfShare = await owner.agent
      .post(`/api/documents/${docId}/share`)
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ recipientEmail: 'alice@example.com', permission: 'VIEW' });
    expect(selfShare.status).toBe(400);

    const missingRecipient = await owner.agent
      .post(`/api/documents/${docId}/share`)
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ recipientEmail: 'ghost@example.com', permission: 'VIEW' });
    expect(missingRecipient.status).toBe(404);

    // Share with Carol succeeds and writes exactly 1 DOCUMENT_SHARE audit log
    const okShare = await owner.agent
      .post(`/api/documents/${docId}/share`)
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ recipientEmail: thirdUser.user.email, permission: 'VIEW' });
    expect(okShare.status).toBe(201);

    const shareLogs = await AuditLog.find({ action: AUDIT_ACTIONS.DOCUMENT_SHARE });
    expect(shareLogs).toHaveLength(1);
  });
});
