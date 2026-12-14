import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import Monitor from '../src/models/Monitor.js';
import CheckResult from '../src/models/CheckResult.js';
import Incident from '../src/models/Incident.js';
import { checkUrl } from '../src/services/monitorService.js';
import { runCheckForMonitor } from '../src/jobs/monitoringJob.js';
import { setupTestDb } from './helpers/testDb.js';
import { authHeader, makeIncident, makeMonitor, seedKnownUsers } from './helpers/factories.js';

vi.mock('../src/services/monitorService.js', () => ({
  checkUrl: vi.fn(),
  default: {},
}));

const downResult = () => ({ status: 'DOWN', httpStatus: 503, responseTimeMs: 42, error: 'HTTP 503' });
const upResult = () => ({ status: 'UP', httpStatus: 200, responseTimeMs: 25, error: null });

setupTestDb();

afterEach(() => {
  vi.mocked(checkUrl).mockReset();
});

describe('runCheckForMonitor — automatic incident lifecycle', () => {
  it('creates exactly one auto incident on DOWN, none at all while already down, and resolves on UP', async () => {
    const { admin } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id, status: 'UP' });

    // UP -> DOWN: one auto incident
    vi.mocked(checkUrl).mockResolvedValueOnce(downResult());
    await runCheckForMonitor(await Monitor.findById(monitor._id));
    expect(await Incident.countDocuments({ monitor: monitor._id, source: 'auto' })).toBe(1);

    // Still DOWN: no duplicate
    vi.mocked(checkUrl).mockResolvedValueOnce(downResult());
    await runCheckForMonitor(await Monitor.findById(monitor._id));
    expect(await Incident.countDocuments({ monitor: monitor._id, source: 'auto' })).toBe(1);

    // DOWN -> UP: incident auto-resolved
    vi.mocked(checkUrl).mockResolvedValueOnce(upResult());
    await runCheckForMonitor(await Monitor.findById(monitor._id));
    const incident = await Incident.findOne({ monitor: monitor._id, source: 'auto' });
    expect(incident.status).toBe('Resolved');
    expect(incident.resolvedAt).not.toBeNull();
    expect(incident.resolution).toMatch(/recovered automatically/i);

    // Every run recorded a CheckResult and rolled up uptime (1 UP of 3 = 33.33%)
    expect(await CheckResult.countDocuments({ monitor: monitor._id })).toBe(3);
    const stored = await Monitor.findById(monitor._id);
    expect(stored.status).toBe('UP');
    expect(stored.uptime30d).toBe(33.33);
  });

  it('does not create an auto incident when a manual incident is already active (and leaves it alone)', async () => {
    const { admin } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id, status: 'UP' });
    const manual = await makeIncident({ monitor: monitor._id, source: 'manual', status: 'Open', title: 'Manual: planned outage' });

    vi.mocked(checkUrl).mockResolvedValueOnce(downResult());
    await runCheckForMonitor(await Monitor.findById(monitor._id));
    expect(await Incident.countDocuments({ monitor: monitor._id, source: 'auto' })).toBe(0);

    vi.mocked(checkUrl).mockResolvedValueOnce(upResult());
    await runCheckForMonitor(await Monitor.findById(monitor._id));
    const stillOpen = await Incident.findById(manual._id);
    expect(stillOpen.status).toBe('Open'); // manual incidents are never auto-resolved
  });

  it('first-ever check returning UP creates no incident', async () => {
    const { admin } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id, status: 'UNKNOWN' });
    vi.mocked(checkUrl).mockResolvedValueOnce(upResult());
    await runCheckForMonitor(await Monitor.findById(monitor._id));
    expect(await Incident.countDocuments({ monitor: monitor._id })).toBe(0);
  });

  it('overlap guard: a concurrent run for the same monitor returns null', async () => {
    const { admin } = await seedKnownUsers();
    const monitor = await makeMonitor({ createdBy: admin._id, status: 'UP' });

    let release;
    vi.mocked(checkUrl).mockReturnValueOnce(new Promise((resolve) => { release = () => resolve(upResult()); }));

    const doc = await Monitor.findById(monitor._id);
    const first = runCheckForMonitor(doc); // in-flight now
    const second = await runCheckForMonitor(doc);
    expect(second).toBeNull();

    release();
    await first;
  });

  it('POST /api/monitors/:id/check drives the same lifecycle over HTTP', async () => {
    const { admin } = await seedKnownUsers();
    // Public URL only (SSRF layer); the HTTP check itself is mocked.
    const monitor = await makeMonitor({ createdBy: admin._id, url: 'https://example.com', status: 'UP' });

    vi.mocked(checkUrl).mockResolvedValueOnce(downResult());
    const res = await request(app)
      .post(`/api/monitors/${monitor._id}/check`)
      .set(authHeader(admin))
      .expect(200);

    expect(res.body.result.status).toBe('DOWN');
    expect(await Incident.countDocuments({ monitor: monitor._id, source: 'auto' })).toBe(1);
  });
});
