import { describe, expect, it } from 'vitest';
import { checkUrl } from '../src/services/monitorService.js';

/**
 * Real checkUrl against BLOCKED urls must return DOWN with nulls and must
 * never touch the network (validation fails before any DNS/socket work).
 * A real UP check over a socket cannot run here: the SSRF layer correctly
 * blocks localhost/127.0.0.1, and checkUrl offers no transport seam — the
 * UP/DOWN state machine is covered with a mocked checkUrl in monitoring.test.js.
 */
describe('checkUrl — blocked targets (no network)', () => {
  it.each([
    'http://localhost:5000/api/health',
    'http://127.0.0.1/admin',
    'http://[::ffff:7f00:1]/',
    'http://169.254.169.254/latest/meta-data/',
    'ftp://example.com/file',
    'https://user:pass@example.com/',
  ])('returns DOWN/nulls for %s', async (url) => {
    const result = await checkUrl(url);
    expect(result.status).toBe('DOWN');
    expect(result.httpStatus).toBeNull();
    expect(result.responseTimeMs).toBeNull();
    expect(result.error).toBeTruthy();
  });
});
