import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { setupTestDb } from './helpers/testDb.js';
import { UNKNOWN_ID, authHeader, makeMonitor, seedKnownUsers } from './helpers/factories.js';

setupTestDb();

describe('unauthenticated access is refused (401)', () => {
  it.each([
    ['GET', '/api/monitors'],
    ['GET', '/api/incidents'],
    ['GET', '/api/analytics/dashboard'],
    ['GET', '/api/users'],
    ['GET', '/api/auth/me'],
  ])('%s %s without a token returns 401', async (method, path) => {
    const res = await request(app)[method.toLowerCase()](path).expect(401);
    expect(res.body.success).toBe(false);
  });

  it('garbage bearer token returns 401', async () => {
    await request(app)
      .get('/api/monitors')
      .set({ Authorization: 'Bearer not-a-real-token' })
      .expect(401);
  });
});

describe('technical users hit admin-only routes (403)', () => {
  it('403 matrix', async () => {
    const { admin, tech } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id });

    const cases = [
      ['post', '/api/monitors', { name: 'X', url: 'https://example.org' }],
      ['patch', `/api/monitors/${monitor._id}`, { name: 'X' }],
      ['delete', `/api/monitors/${monitor._id}`, undefined],
      ['post', `/api/monitors/${monitor._id}/check`, undefined],
      ['post', '/api/incidents', { monitor: monitor._id, title: 'Manual incident' }],
      ['post', `/api/incidents/${UNKNOWN_ID}/assign`, { assignedTo: tech._id }],
      ['get', '/api/users', undefined],
      ['post', '/api/users', { name: 'X', email: 'x@example.com', password: 'password123' }],
    ];

    for (const [method, path, body] of cases) {
      let req = request(app)[method](path).set(authHeader(tech));
      if (body !== undefined) req = req.send(body);
      const res = await req;
      expect(res.status, `${method.toUpperCase()} ${path} should be 403`).toBe(403);
    }
  });
});
