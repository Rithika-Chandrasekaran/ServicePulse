import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import Incident from '../src/models/Incident.js';
import { setupTestDb } from './helpers/testDb.js';
import { UNKNOWN_ID, authHeader, makeIncident, makeMonitor, seedKnownUsers } from './helpers/factories.js';

setupTestDb();

describe('incident assignment', () => {
  it('admin assigns a technical user; Open becomes In Progress', async () => {
    const { admin, tech } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id });
    const incident = await makeIncident({ monitor: monitor._id, status: 'Open' });

    const res = await request(app)
      .post(`/api/incidents/${incident._id}/assign`)
      .set(authHeader(admin))
      .send({ assignedTo: tech._id })
      .expect(200);

    expect(res.body.incident.assignedTo._id).toBe(tech._id.toString());
    expect(res.body.incident.status).toBe('In Progress');
  });

  it('refuses to assign to an admin user (400) or a missing user (404)', async () => {
    const { admin, admin2 } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id });
    const incident = await makeIncident({ monitor: monitor._id });

    await request(app)
      .post(`/api/incidents/${incident._id}/assign`)
      .set(authHeader(admin))
      .send({ assignedTo: admin2._id })
      .expect(400);

    await request(app)
      .post(`/api/incidents/${incident._id}/assign`)
      .set(authHeader(admin))
      .send({ assignedTo: UNKNOWN_ID })
      .expect(404);
  });
});

describe('investigation notes', () => {
  it('assignee can add a note (201, trimmed, Open -> In Progress)', async () => {
    const { admin, tech } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id });
    const incident = await makeIncident({ monitor: monitor._id, status: 'Open', assignedTo: tech._id });

    const res = await request(app)
      .post(`/api/incidents/${incident._id}/notes`)
      .set(authHeader(tech))
      .send({ text: '  Restarted the API container; watching logs.  ' })
      .expect(201);

    expect(res.body.incident.notes).toHaveLength(1);
    expect(res.body.incident.notes[0].text).toBe('Restarted the API container; watching logs.');
    expect(res.body.incident.status).toBe('In Progress');
  });

  it('a non-assignee technical user cannot add notes (403)', async () => {
    const { admin, tech, tech2 } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id });
    const incident = await makeIncident({ monitor: monitor._id, assignedTo: tech._id });

    await request(app)
      .post(`/api/incidents/${incident._id}/notes`)
      .set(authHeader(tech2))
      .send({ text: 'sneaky note' })
      .expect(403);
    const stored = await Incident.findById(incident._id);
    expect(stored.notes).toHaveLength(0);
  });

  it('empty note text is rejected (400)', async () => {
    const { admin, tech } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id });
    const incident = await makeIncident({ monitor: monitor._id, assignedTo: tech._id });

    await request(app)
      .post(`/api/incidents/${incident._id}/notes`)
      .set(authHeader(tech))
      .send({ text: '   ' })
      .expect(400);
  });
});

describe('incident scoping & updates', () => {
  it('technical user list contains only incidents assigned to them — even with ?assignedTo= tampering', async () => {
    const { admin, tech, tech2 } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id });
    await makeIncident({ monitor: monitor._id, title: 'Tess incident', assignedTo: tech._id });
    await makeIncident({ monitor: monitor._id, title: 'Theo incident', assignedTo: tech2._id });

    const own = await request(app).get('/api/incidents').set(authHeader(tech)).expect(200);
    expect(own.body.incidents.map((i) => i.title)).toEqual(['Tess incident']);

    // Security review M2: the forced scope must win over query input.
    const tampered = await request(app)
      .get(`/api/incidents?assignedTo=${tech2._id}`)
      .set(authHeader(tech))
      .expect(200);
    expect(tampered.body.incidents.map((i) => i.title)).toEqual(['Tess incident']);
  });

  it('assignee can resolve their incident with resolution details and resolvedAt is set', async () => {
    const { admin, tech } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id });
    const incident = await makeIncident({ monitor: monitor._id, status: 'In Progress', assignedTo: tech._id });

    const res = await request(app)
      .patch(`/api/incidents/${incident._id}`)
      .set(authHeader(tech))
      .send({ status: 'Resolved', resolution: 'Restarted the upstream DB.' })
      .expect(200);

    expect(res.body.incident.status).toBe('Resolved');
    expect(res.body.incident.resolvedAt).toBeTruthy();
  });
});
