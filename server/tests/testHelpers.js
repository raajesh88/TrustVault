import fs from 'fs/promises';
import path from 'path';
import request from 'supertest';
import env from '../config/env.js';

export async function createAuthenticatedAgent(app, { name, email, password = 'StrongPassword!123' }) {
  const agent = request.agent(app);
  const csrfRes = await agent.get('/api/auth/csrf-token');
  const initialCsrf = csrfRes.body.csrfToken;

  const regRes = await agent
    .post('/api/auth/register')
    .set('X-CSRF-Token', initialCsrf)
    .send({ name, email, password, confirmPassword: password });

  if (regRes.status !== 201) {
    throw new Error(`Register failed (${regRes.status}): ${JSON.stringify(regRes.body)}`);
  }

  const loginRes = await agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', initialCsrf)
    .send({ email, password });

  if (loginRes.status !== 200) {
    throw new Error(`Login failed (${loginRes.status}): ${JSON.stringify(loginRes.body)}`);
  }

  return {
    agent,
    user: loginRes.body.user,
    csrfToken: loginRes.body.csrfToken,
  };
}

export function createSamplePdfBuffer(text = 'TrustVault Confidential PDF') {
  return Buffer.from(`%PDF-1.4\n% ${text}\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n`, 'utf8');
}

export function createSamplePngBuffer() {
  // Minimal valid PNG header + IHDR + IEND bytes for signature testing
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
    0xde, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
    0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
}

export async function clearTestLocalStorage() {
  const vaultDir = path.join(env.localStoragePath, 'vault');
  await fs.rm(vaultDir, { recursive: true, force: true });
}
