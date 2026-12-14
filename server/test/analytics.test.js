import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { setupTestDb } from './helpers/testDb.js';
import {
  authHeader,
  makeCheckResult,
  makeIncident,
  makeMonitor,
  seedKnownUsers,
} from './helpers/factories.js';

setupTestDb();

const dayMs = 24 * 60 * 60 * 1000;

async function seedAnalyticsFixture() {
  const users = await seedKnownUsers();
  const up = await makeMonitor({ createdBy: users.admin._id, name: 'Up Service', status: 'UP' });
  const down = await makeMonitor({ createdBy: users.admin._id, name: 'Down Service', status: 'DOWN' });

  // 20 checks in range: 10 UP (avg 120ms across both monitors) + 10 DOWN (no response time)
  for (let i = 0; i < 10; i += 1) {
    await makeCheckResult({ monitor: up._id, status: 'UP', responseTimeMs: i % 2 === 0 ? 100 : 200, checkedAt: new Date(Date.now() - i * dayMs) });
  }
  for (let i = 0; i < 10; i += 1) {
    await makeCheckResult({ monitor: down._id, status: 'DOWN', httpStatus: 503, error: 'HTTP 503', checkedAt: new Date(Date.now() - i * dayMs) });
  }
  // 1 out-of-window check (must be excluded from the 30d math)
  await makeCheckResult({ monitor: up._id, status: 'UP', responseTimeMs: 9999, checkedAt: new Date(Date.now() - 60 * dayMs) });

  await makeIncident({ monitor: down._id, status: 'Open', source: 'auto', openedAt: new Date() });
  await makeIncident({ monitor: up._id, status: 'Resolved', source: 'auto', openedAt: new Date(Date.now() - dayMs) });

  return { users, up, down };
}

describe('GET /api/analytics/dashboard', () => {
  it('computes summary math from seeded checks (no hardcoded numbers)', async () => {
    const { users, down } = await seedAnalyticsFixture();

    const res = await request(app)
      .get('/api/analytics/dashboard?days=30')
      .set(authHeader(users.admin))
      .expect(200);

    const { summary } = res.body.data;
    expect(summary.totalServices).toBe(2);
    expect(summary.operationalServices).toBe(1);
    expect(summary.downServices).toBe(1);
    expect(summary.totalChecks).toBe(20);
    expect(summary.avgResponseTimeMs).toBe(150); // 10 UP checks averaging (100+200)/2
    expect(summary.overallUptimePercent).toBe(50);
    expect(summary.activeIncidents).toBe(1);
    expect(summary.incidentsInRange).toBe(2);
    expect(res.body.data.services).toHaveLength(2);
    expect(res.body.data.recentIncidents[0].monitor._id).toBe(down._id.toString());
  });

  it('returns real, ascending UTC daily chart data for the last 14 days', async () => {
    const { users } = await seedAnalyticsFixture();
    const res = await request(app)
      .get('/api/analytics/dashboard')
      .set(authHeader(users.admin))
      .expect(200);
    const { responseTimeByDay, incidentsOpenedByDay } = res.body.data;

    expect(responseTimeByDay).toHaveLength(14);
    expect(incidentsOpenedByDay).toHaveLength(14);
    const dates = responseTimeByDay.map((day) => day.date);
    expect(dates).toEqual([...dates].sort());
    expect(dates[13]).toBe(new Date().toISOString().slice(0, 10));
    expect(dates.every((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))).toBe(true);

    expect(responseTimeByDay[13]).toMatchObject({
      checks: 2,
      responseCount: 1,
      avgResponseTimeMs: 100,
    });
    expect(responseTimeByDay[12]).toMatchObject({
      checks: 2,
      responseCount: 1,
      avgResponseTimeMs: 200,
    });
    expect(incidentsOpenedByDay[13]).toMatchObject({ date: dates[13], count: 1 });
    expect(incidentsOpenedByDay[12]).toMatchObject({ date: dates[12], count: 1 });
    expect(responseTimeByDay[0]).toMatchObject({
      checks: 0,
      responseCount: 0,
      avgResponseTimeMs: null,
    });
    expect(incidentsOpenedByDay[0].count).toBe(0);
  });

  it('scopes a technical user to outcomes they can see (no monitors of their own => zeroes/nulls)', async () => {
    const { users } = await seedAnalyticsFixture();
    const res = await request(app)
      .get('/api/analytics/dashboard')
      .set(authHeader(users.tech))
      .expect(200);
    expect(res.body.data.summary.totalServices).toBe(0);
    expect(res.body.data.summary.overallUptimePercent).toBeNull();
    expect(res.body.data.summary.avgResponseTimeMs).toBeNull();
    expect(res.body.data.responseTimeByDay).toHaveLength(14);
    expect(res.body.data.responseTimeByDay.every((day) => day.avgResponseTimeMs === null)).toBe(true);
    expect(res.body.data.incidentsOpenedByDay.every((day) => day.count === 0)).toBe(true);
  });

  it('clamps the days parameter to 365', async () => {
    const { users } = await seedAnalyticsFixture();
    const res = await request(app)
      .get('/api/analytics/dashboard?days=99999')
      .set(authHeader(users.admin))
      .expect(200);
    expect(res.body.data.rangeDays).toBe(365);
  });
});

describe('GET /api/analytics/services/:id', () => {
  it('returns per-service uptime, checks and daily buckets; tech non-owner gets 403', async () => {
    const { users, up } = await seedAnalyticsFixture();

    const res = await request(app)
      .get(`/api/analytics/services/${up._id}?days=30`)
      .set(authHeader(users.admin))
      .expect(200);
    expect(res.body.data.uptimePercent).toBe(100);
    expect(res.body.data.totalChecks).toBe(10);
    expect(res.body.data.days ?? res.body.data.rangeDays).toBe(30);

    await request(app)
      .get(`/api/analytics/services/${up._id}`)
      .set(authHeader(users.tech2))
      .expect(403);
  });
});
