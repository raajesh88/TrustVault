import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { connectDB, disconnectDB } from '../config/db.js';
import { createApp } from '../app.js';
import env from '../config/env.js';
import User from '../models/User.js';
import Document from '../models/Document.js';
import Share from '../models/Share.js';
import AuditLog, { AUDIT_ACTIONS } from '../models/AuditLog.js';
import AuditChainState from '../models/AuditChainState.js';
import {
  clearTestLocalStorage,
  createAuthenticatedAgent,
  createSamplePdfBuffer,
  createSamplePngBuffer,
} from './testHelpers.js';

let app;

describe('Phase 3: Secure Document Upload & Private Storage', () => {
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

  it('rejects unauthenticated upload attempts', async () => {
    const anonAgent = request.agent(app);
    const csrfRes = await anonAgent.get('/api/auth/csrf-token');

    const res = await anonAgent
      .post('/api/auth/csrf-token'); // sanity
    expect(res.status).toBe(404);

    const uploadRes = await anonAgent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', csrfRes.body.csrfToken)
      .attach('file', createSamplePdfBuffer(), 'secret.pdf');

    expect(uploadRes.status).toBe(401);
  });

  it('uploads valid PDF & PNG, hides storageKey, sanitizes traversal names, and logs once', async () => {
    const { agent, user, csrfToken } = await createAuthenticatedAgent(app, {
      name: 'Uploader One',
      email: 'uploader@example.com',
    });

    const pdfRes = await agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', createSamplePdfBuffer(), '../../evil/report.pdf');

    expect(pdfRes.status).toBe(201);
    expect(pdfRes.body.document.originalName).toBe('report.pdf');
    expect(pdfRes.body.document.storageKey).toBeUndefined();
    expect(pdfRes.body.document.mimeType).toBe('application/pdf');
    expect(pdfRes.body.document.ownerId).toBe(user.id);

    const pngRes = await agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', createSamplePngBuffer(), 'diagram.png');

    expect(pngRes.status).toBe(201);
    expect(pngRes.body.document.mimeType).toBe('image/png');

    const dbDoc = await Document.findById(pdfRes.body.document.id).select('+storageKey');
    expect(dbDoc.storageKey).toMatch(/^vault\/.+\.pdf$/);

    const uploadLogs = await AuditLog.find({ action: AUDIT_ACTIONS.DOCUMENT_UPLOAD });
    expect(uploadLogs).toHaveLength(2);
  });

  it('rejects spoofed extensions, SVG/HTML uploads, and oversized files', async () => {
    const { agent, csrfToken } = await createAuthenticatedAgent(app, {
      name: 'Uploader Two',
      email: 'uploader2@example.com',
    });

    // HTML disguised as .pdf
    const spoofed = await agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'payload.pdf',
        contentType: 'application/pdf',
      });
    expect(spoofed.status).toBe(400);

    // SVG upload (forbidden)
    const svg = await agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', Buffer.from('<svg onload="alert(1)"></svg>'), {
        filename: 'image.svg',
        contentType: 'image/svg+xml',
      });
    expect(svg.status).toBe(400);

    // Oversized file
    const oversizedBuf = Buffer.alloc(env.maxFileSizeBytes + 1024, 0x41);
    const bigRes = await agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', oversizedBuf, {
        filename: 'huge.txt',
        contentType: 'text/plain',
      });
    expect(bigRes.status).toBe(413);

    const docs = await Document.find({});
    expect(docs).toHaveLength(0);
  });

  it('stores, streams, and deletes private files cleanly using GridFS storage provider', async () => {
    process.env.STORAGE_PROVIDER = 'gridfs';
    try {
      const { agent, csrfToken } = await createAuthenticatedAgent(app, {
        name: 'GridFS Tester',
        email: 'gridfs@example.com',
      });

      const payload = createSamplePdfBuffer('Persistent GridFS Document');
      const up = await agent
        .post('/api/documents/upload')
        .set('X-CSRF-Token', csrfToken)
        .attach('file', payload, 'gridfs-doc.pdf');

      expect(up.status).toBe(201);
      const docId = up.body.document.id;

      const viewRes = await agent.get(`/api/documents/${docId}/view`);
      expect(viewRes.status).toBe(200);
      expect(Buffer.from(viewRes.body).toString('utf8')).toContain('Persistent GridFS Document');

      const delRes = await agent
        .delete(`/api/documents/${docId}`)
        .set('X-CSRF-Token', csrfToken);
      expect(delRes.status).toBe(200);
      expect((await agent.get(`/api/documents/${docId}/view`)).status).toBe(404);
    } finally {
      process.env.STORAGE_PROVIDER = 'local';
    }
  });
});
