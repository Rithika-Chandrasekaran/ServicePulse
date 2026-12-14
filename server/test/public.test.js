import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import Incident from '../src/models/Incident.js';
import { setupTestDb } from './helpers/testDb.js';
import {
  UNKNOWN_ID,
  makeIncident,
  makeMonitor,
  seedKnownUsers,
} from './helpers/factories.js';

setupTestDb();

function collectKeys(value, acc = []) {
  if (Array.isArray(value)) {
    value.forEach((v) => collectKeys(v, acc));
  } else if (value && typeof value === 'object') {
    Object.entries(value).forEach(([k, v]) => {
      acc.push(k);
      collectKeys(v, acc);
    });
  }
  return acc;
}

describe('GET /api/public/status', () => {
  it('works with no token, excludes paused monitors, and leaks no private fields', async () => {
    const { admin } = await seedKnownUsers();
    const up = await makeMonitor({ createdBy: admin._id, name: 'Public Up', status: 'UP' });
    const down = await makeMonitor({ createdBy: admin._id, name: 'Public Down', status: 'DOWN' });
    await makeMonitor({ createdBy: admin._id, name: 'Paused Service', status: 'UP', active: false });
    await makeIncident({ monitor: down._id, status: 'Open', title: 'Down Service is down' });

    const res = await request(app).get('/api/public/status').expect(200);

    expect(res.body.data.summary.totalServices).toBe(2);
    expect(res.body.data.summary.downServices).toBe(1);
    expect(res.body.data.summary.overallStatus).toBe('degraded');
    const names = res.body.data.services.map((s) => s.name);
    expect(names).toContain('Public Up');
    expect(names).not.toContain('Paused Service');

    const keys = collectKeys(res.body);
    const forbidden = ['password', 'email', 'createdBy', 'assignedTo', 'notes', 'reporterEmail', 'reporterName'];
    for (const key of forbidden) {
      expect(keys, `public payload must not contain "${key}"`).not.toContain(key);
    }
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('$2a$');
    expect(serialized).not.toContain('@servicepulse.test');
  });

  it('reports operational when nothing is down', async () => {
    const { admin } = await seedKnownUsers();
    await makeMonitor({ createdBy: admin._id, status: 'UP' });
    const res = await request(app).get('/api/public/status').expect(200);
    expect(res.body.data.summary.overallStatus).toBe('operational');
  });
});

describe('POST /api/public/report', () => {
  it('creates an Open report incident and keeps contact details private', async () => {
    const { admin } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id });

    const res = await request(app)
      .post('/api/public/report')
      .send({
        monitor: monitor._id,
        title: 'Login page returns 500',
        description: 'Started after deploy at 09:00.',
        reporterName: 'Sam Visitor',
        reporterEmail: 'sam@example.org',
      })
      .expect(201);

    expect(res.body.incident.source).toBe('report');
    expect(res.body.incident.status).toBe('Open');
    expect(res.body.incident.severity).toBe('Medium');
    expect(res.body.incident.description).not.toContain('sam@example.org');

    const stored = await Incident.findById(res.body.incident._id);
    expect(stored.reporterEmail).toBe('sam@example.org');
    expect(stored.description).toBe('Started after deploy at 09:00.');
  });

  it('rejects missing title (400) and unknown monitor (404)', async () => {
    const { admin } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id });

    await request(app)
      .post('/api/public/report')
      .send({ monitor: monitor._id, title: '  ' })
      .expect(400);

    await request(app)
      .post('/api/public/report')
      .send({ monitor: UNKNOWN_ID, title: 'Something broke' })
      .expect(404);
  });
});
