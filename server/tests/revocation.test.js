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

describe('Phase 6: Immediate Access Revocation (G2) & Owner-Only Control (G4)', () => {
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

  it('G2: revokes recipient access immediately across all endpoints and URLs', async () => {
    const owner = await createAuthenticatedAgent(app, {
      name: 'Owner Alice',
      email: 'alice@example.com',
    });
    const recipient = await createAuthenticatedAgent(app, {
      name: 'Recipient Bob',
      email: 'bob@example.com',
    });

    const upload = await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSamplePdfBuffer('Top Secret'), 'secret.pdf');
    const docId = upload.body.document.id;

    const shareRes = await owner.agent
      .post(`/api/documents/${docId}/share`)
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ recipientEmail: 'bob@example.com', permission: 'DOWNLOAD' });
    expect(shareRes.status).toBe(201);
    const shareId = shareRes.body.share.id;

    const viewUrl = `/api/documents/${docId}/view`;
    const downloadUrl = `/api/documents/${docId}/download`;

    // Recipient can view and download before revocation
    expect((await recipient.agent.get(viewUrl)).status).toBe(200);
    expect((await recipient.agent.get(downloadUrl)).status).toBe(200);

    // Owner revokes access
    const revokeRes = await owner.agent
      .delete(`/api/documents/${docId}/shares/${shareId}`)
      .set('X-CSRF-Token', owner.csrfToken);
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.share.isActive).toBe(false);
    expect(revokeRes.body.share.revokedAt).not.toBeNull();

    // Immediate rejection on same URLs & metadata & shared-with-me list
    expect((await recipient.agent.get(viewUrl)).status).toBe(403);
    expect((await recipient.agent.get(downloadUrl)).status).toBe(403);
    expect((await recipient.agent.get(`/api/documents/${docId}`)).status).toBe(403);

    const sharedList = await recipient.agent.get('/api/documents/shared-with-me');
    expect(sharedList.status).toBe(200);
    expect(sharedList.body.documents).toHaveLength(0);

    // Double-revoke fails cleanly
    const secondRevoke = await owner.agent
      .delete(`/api/documents/${docId}/shares/${shareId}`)
      .set('X-CSRF-Token', owner.csrfToken);
    expect(secondRevoke.status).toBe(404);

    // Exactly one DOCUMENT_REVOKE audit event
    const revokeLogs = await AuditLog.find({ action: AUDIT_ACTIONS.DOCUMENT_REVOKE });
    expect(revokeLogs).toHaveLength(1);
  });

  it('G4: prevents non-owners (including shared recipients) from sharing, revoking, or deleting', async () => {
    const owner = await createAuthenticatedAgent(app, {
      name: 'Owner Alice',
      email: 'alice@example.com',
    });
    const recipient = await createAuthenticatedAgent(app, {
      name: 'Recipient Bob',
      email: 'bob@example.com',
    });
    const outsider = await createAuthenticatedAgent(app, {
      name: 'Outsider Eve',
      email: 'eve@example.com',
    });

    const upload = await owner.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', createSamplePdfBuffer(), 'board-deck.pdf');
    const docId = upload.body.document.id;

    const shareRes = await owner.agent
      .post(`/api/documents/${docId}/share`)
      .set('X-CSRF-Token', owner.csrfToken)
      .send({ recipientEmail: 'bob@example.com', permission: 'DOWNLOAD' });
    const shareId = shareRes.body.share.id;

    // Neither recipient nor outsider can share, revoke, update permission, or delete
    for (const actor of [recipient, outsider]) {
      expect(
        (
          await actor.agent
            .post(`/api/documents/${docId}/share`)
            .set('X-CSRF-Token', actor.csrfToken)
            .send({ recipientEmail: 'eve@example.com', permission: 'VIEW' })
        ).status
      ).toBe(403);

      expect(
        (
          await actor.agent
            .patch(`/api/documents/${docId}/shares/${shareId}`)
            .set('X-CSRF-Token', actor.csrfToken)
            .send({ permission: 'VIEW' })
        ).status
      ).toBe(403);

      expect(
        (
          await actor.agent
            .delete(`/api/documents/${docId}/shares/${shareId}`)
            .set('X-CSRF-Token', actor.csrfToken)
        ).status
      ).toBe(403);

      expect(
        (
          await actor.agent
            .delete(`/api/documents/${docId}`)
            .set('X-CSRF-Token', actor.csrfToken)
        ).status
      ).toBe(403);
    }
  });
});
