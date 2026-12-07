import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../config/db.js';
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

describe('Phase 4: Centralized Authorization & G1 Unauthorized Access Prevention', () => {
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

  it('G1: blocks User B from accessing, viewing, downloading, or deleting User A private documents', async () => {
    const userA = await createAuthenticatedAgent(app, {
      name: 'User A',
      email: 'usera@example.com',
    });
    const userB = await createAuthenticatedAgent(app, {
      name: 'User B',
      email: 'userb@example.com',
    });

    const uploadRes = await userA.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', userA.csrfToken)
      .attach('file', createSamplePdfBuffer('Private A Data'), 'private-a.pdf');

    expect(uploadRes.status).toBe(201);
    const docId = uploadRes.body.document.id;

    // Owner can view and download with strict security headers
    const ownerView = await userA.agent.get(`/api/documents/${docId}/view`);
    expect(ownerView.status).toBe(200);
    expect(ownerView.headers['content-disposition']).toContain('inline;');
    expect(ownerView.headers['x-content-type-options']).toBe('nosniff');
    expect(ownerView.headers['cache-control']).toContain('no-store');

    const ownerDl = await userA.agent.get(`/api/documents/${docId}/download`);
    expect(ownerDl.status).toBe(200);
    expect(ownerDl.headers['content-disposition']).toContain('attachment;');

    // User B cannot access metadata, view, download, or delete User A's document
    expect((await userB.agent.get(`/api/documents/${docId}`)).status).toBe(403);
    expect((await userB.agent.get(`/api/documents/${docId}/view`)).status).toBe(403);
    expect((await userB.agent.get(`/api/documents/${docId}/download`)).status).toBe(403);
    expect(
      (await userB.agent.delete(`/api/documents/${docId}`).set('X-CSRF-Token', userB.csrfToken))
        .status
    ).toBe(403);

    // Guessed / modified ObjectId and malformed IDs are rejected
    const fakeId = new mongoose.Types.ObjectId().toString();
    expect((await userB.agent.get(`/api/documents/${fakeId}/view`)).status).toBe(404);
    expect((await userB.agent.get('/api/documents/not-an-id/view')).status).toBe(404);

    // Owner deletes document -> subsequent owner view returns 404
    const delRes = await userA.agent
      .delete(`/api/documents/${docId}`)
      .set('X-CSRF-Token', userA.csrfToken);
    expect(delRes.status).toBe(200);
    expect((await userA.agent.get(`/api/documents/${docId}/view`)).status).toBe(404);
  });
});
