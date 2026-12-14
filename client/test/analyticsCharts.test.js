import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mapIncidentsChart, mapResponseTimeChart } from '../src/utils/analyticsCharts.js';

describe('analytics chart mapping', () => {
  it('maps sorted UTC response-time buckets without shifting their date labels', () => {
    const points = mapResponseTimeChart([
      { date: '2026-03-02', responseCount: 0, avgResponseTimeMs: null },
      { date: '2026-03-01', responseCount: 2, avgResponseTimeMs: 125 },
    ]);

    assert.deepEqual(
      points.map(({ date, value, display }) => ({ date, value, display })),
      [
        { date: '2026-03-01', value: 125, display: '125 ms' },
        { date: '2026-03-02', value: null, display: 'No response data' },
      ]
    );
    assert.ok(points.every((point) => point.label.length > 0));
  });

  it('maps incident counts and ignores invalid dates and counts', () => {
    const points = mapIncidentsChart([
      { date: '2026-03-02', count: 0 },
      { date: '2026-02-30', count: 9 },
      { date: '2026-03-01', count: 3 },
      { date: '2026-03-03', count: -1 },
    ]);

    assert.deepEqual(
      points.map(({ date, value, display }) => ({ date, value, display })),
      [
        { date: '2026-03-01', value: 3, display: '3' },
        { date: '2026-03-02', value: 0, display: '0' },
      ]
    );
  });

  it('returns no points when an API chart series is unavailable', () => {
    assert.deepEqual(mapResponseTimeChart(null), []);
    assert.deepEqual(mapIncidentsChart(undefined), []);
  });
});
