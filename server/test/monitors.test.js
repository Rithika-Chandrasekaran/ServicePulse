import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import Monitor from '../src/models/Monitor.js';
import { setupTestDb } from './helpers/testDb.js';
import { authHeader, makeMonitor, seedKnownUsers } from './helpers/factories.js';

setupTestDb();

describe('monitor CRUD', () => {
  it('admin creates a monitor (201) and it persists', async () => {
    const { admin } = await seedKnownUsers();
    const res = await request(app)
      .post('/api/monitors')
      .set(authHeader(admin))
      .send({ name: 'Docs Site', url: 'https://example.com', intervalMs: 60000 })
      .expect(201);

    expect(res.body.monitor.name).toBe('Docs Site');
    expect(res.body.monitor.status).toBe('UNKNOWN');
    const stored = await Monitor.findById(res.body.monitor._id);
    expect(stored).not.toBeNull();
    expect(stored.createdBy.toString()).toBe(admin._id.toString());
  });

  it('admin lists all monitors; technical user lists only their own', async () => {
    const { admin, tech } = await seedKnownUsers();
    await makeMonitor({ createdBy: admin._id, name: 'Admin Service' });
    await makeMonitor({ createdBy: tech._id, name: 'Tech Service' });

    const asAdmin = await request(app).get('/api/monitors').set(authHeader(admin)).expect(200);
    expect(asAdmin.body.monitors).toHaveLength(2);

    const asTech = await request(app).get('/api/monitors').set(authHeader(tech)).expect(200);
    expect(asTech.body.monitors).toHaveLength(1);
    expect(asTech.body.monitors[0].name).toBe('Tech Service');
  });

  it('technical user cannot create or mutate monitors (403)', async () => {
    const { admin, tech } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id });

    await request(app)
      .post('/api/monitors')
      .set(authHeader(tech))
      .send({ name: 'Env', url: 'https://example.org' })
      .expect(403);

    await request(app)
      .patch(`/api/monitors/${monitor._id}`)
      .set(authHeader(tech))
      .send({ name: 'Hijacked' })
      .expect(403);

    await request(app).delete(`/api/monitors/${monitor._id}`).set(authHeader(tech)).expect(403);
    await request(app).post(`/api/monitors/${monitor._id}/check`).set(authHeader(tech)).expect(403);
  });

  it('admin can update and delete a monitor', async () => {
    const { admin } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id, name: 'Before' });

    const updated = await request(app)
      .patch(`/api/monitors/${monitor._id}`)
      .set(authHeader(admin))
      .send({ name: 'After', active: false })
      .expect(200);
    expect(updated.body.monitor.name).toBe('After');
    expect(updated.body.monitor.active).toBe(false);

    await request(app).delete(`/api/monitors/${monitor._id}`).set(authHeader(admin)).expect(200);
    expect(await Monitor.findById(monitor._id)).toBeNull();
  });
});

describe('monitor SSRF protection', () => {
  it.each([
    'http://localhost:8080/health',
    'http://127.0.0.1/admin',
    'http://192.168.1.5/status',
    'http://10.1.2.3/',
    'http://172.20.0.9/',
    'http://[::1]/',
    'http://[::ffff:7f00:1]/',
    'http://100.100.100.200/',
  ])('create with %s returns 400 and persists nothing', async (url) => {
    const { admin } = await seedKnownUsers();
    await request(app)
      .post('/api/monitors')
      .set(authHeader(admin))
      .send({ name: 'Blocked', url })
      .expect(400);
    expect(await Monitor.countDocuments({ name: 'Blocked' })).toBe(0);
  });

  it('PATCHing a monitor URL to a private address is refused and unchanged', async () => {
    const { admin } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id, url: 'https://example.com' });

    await request(app)
      .patch(`/api/monitors/${monitor._id}`)
      .set(authHeader(admin))
      .send({ url: 'http://127.0.0.1/internal' })
      .expect(400);

    const stored = await Monitor.findById(monitor._id);
    // Factory-seeded docs bypass controller URL normalisation, so assert the seeded value.
    expect(stored.url).toBe('https://example.com');
  });
});
