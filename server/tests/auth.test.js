import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { connectDB, disconnectDB } from '../config/db.js';
import { createApp } from '../app.js';
import User from '../models/User.js';
import AuditLog, { AUDIT_ACTIONS } from '../models/AuditLog.js';
import AuditChainState from '../models/AuditChainState.js';
import { verifyAuditChain } from '../services/auditService.js';

let app;

async function getAgentWithCsrf() {
  const agent = request.agent(app);
  const res = await agent.get('/api/auth/csrf-token');
  expect(res.status).toBe(200);
  return { agent, csrfToken: res.body.csrfToken };
}

describe('Phase 2: Authentication, Sessions, CSRF & Input Security', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    await connectDB();
    app = createApp();
  });

  beforeEach(async () => {
    await User.deleteMany({});
    await AuditLog.collection.deleteMany({});
    await AuditChainState.deleteMany({});
  });

  afterAll(async () => {
    await disconnectDB();
  });

  it('registers a user with bcrypt password hashing and never allows admin self-registration', async () => {
    const { agent, csrfToken } = await getAgentWithCsrf();

    // Attempt to inject role: 'admin'
    const badRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'Alice AdminAttempt',
        email: 'alice@example.com',
        password: 'StrongPassword!123',
        confirmPassword: 'StrongPassword!123',
        role: 'admin',
      });
    expect(badRes.status).toBe(400);

    const res = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'Alice User',
        email: 'alice@example.com',
        password: 'StrongPassword!123',
        confirmPassword: 'StrongPassword!123',
      });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('user');
    expect(res.body.user.passwordHash).toBeUndefined();

    const dbUser = await User.findOne({ email: 'alice@example.com' }).select('+passwordHash');
    expect(dbUser.passwordHash).toBeDefined();
    expect(dbUser.passwordHash).not.toBe('StrongPassword!123');
    expect(dbUser.passwordHash.startsWith('$2b$')).toBe(true);
  });

  it('prevents duplicate email registrations and rejects weak passwords', async () => {
    const { agent, csrfToken } = await getAgentWithCsrf();

    const weakRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'Weak User',
        email: 'weak@example.com',
        password: 'password',
        confirmPassword: 'password',
      });
    expect(weakRes.status).toBe(400);

    const first = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'Bob User',
        email: 'bob@example.com',
        password: 'StrongPassword!123',
        confirmPassword: 'StrongPassword!123',
      });
    expect(first.status).toBe(201);

    const dup = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'Bob Duplicate',
        email: 'BOB@example.com',
        password: 'StrongPassword!123',
        confirmPassword: 'StrongPassword!123',
      });
    expect(dup.status).toBe(409);
  });

  it('logs in with HTTP-only cookie, regenerates session, logs one audit event, and invalidates on logout', async () => {
    const { agent, csrfToken } = await getAgentWithCsrf();

    await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'Carol User',
        email: 'carol@example.com',
        password: 'StrongPassword!123',
        confirmPassword: 'StrongPassword!123',
      });

    const sessionBeforeLogin = await agent.get('/api/auth/session');
    expect(sessionBeforeLogin.status).toBe(200);
    expect(sessionBeforeLogin.body.authenticated).toBe(false);
    expect(sessionBeforeLogin.body.user).toBeNull();
    expect(sessionBeforeLogin.body.csrfToken).toBeDefined();

    const loginRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', sessionBeforeLogin.body.csrfToken)
      .send({
        email: 'carol@example.com',
        password: 'StrongPassword!123',
      });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.email).toBe('carol@example.com');
    expect(loginRes.body.csrfToken).toBeDefined();
    expect(loginRes.body.csrfToken).not.toBe(sessionBeforeLogin.body.csrfToken); // rotated on login

    const sessionAfterLogin = await agent.get('/api/auth/session');
    expect(sessionAfterLogin.status).toBe(200);
    expect(sessionAfterLogin.body.authenticated).toBe(true);
    expect(sessionAfterLogin.body.user.email).toBe('carol@example.com');

    const setCookieHeader = loginRes.headers['set-cookie']?.join('; ') || '';
    expect(setCookieHeader).toContain('HttpOnly');

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('carol@example.com');

    // Exactly one LOGIN_SUCCESS audit record
    const logs = await AuditLog.find({ action: AUDIT_ACTIONS.LOGIN_SUCCESS });
    expect(logs).toHaveLength(1);
    const chainCheck = await verifyAuditChain();
    expect(chainCheck.valid).toBe(true);

    // Logout must invalidate session
    const logoutRes = await agent
      .post('/api/auth/logout')
      .set('X-CSRF-Token', loginRes.body.csrfToken);
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await agent.get('/api/auth/me');
    expect(meAfterLogout.status).toBe(401);
  });

  it('rejects invalid login, missing CSRF token, and NoSQL injection operators', async () => {
    const { agent, csrfToken } = await getAgentWithCsrf();

    const noCsrf = await agent
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'StrongPassword!123' });
    expect(noCsrf.status).toBe(403);

    const nosql = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({ email: { $ne: null }, password: { $ne: '' } });
    expect(nosql.status).toBe(400);

    const badLogin = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({ email: 'nobody@example.com', password: 'WrongPassword!1' });
    expect(badLogin.status).toBe(401);

    const logs = await AuditLog.find({});
    expect(logs).toHaveLength(0);
  });
});
