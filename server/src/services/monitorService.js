import dns from 'dns/promises';
import http from 'http';
import https from 'https';
import { validateMonitorUrl, isPrivateIp } from '../utils/urlValidation.js';

/**
 * monitorService — performs a single SSRF-safe HTTP check against a monitor URL.
 *
 * - Validates the URL (public http/https only, standard ports only).
 * - Resolves the hostname ONCE via dns.lookup, rejects the check if ANY
 *   resolved address is non-public, and pins the connection to a validated
 *   address through a custom `lookup` — closing the DNS-rebinding TOCTOU
 *   window where a TTL-0 attacker name could answer differently the second
 *   time it was resolved. Host header / TLS SNI still use the original name.
 * - Hard timeout (default 10s); response time measured end-to-end.
 * - UP = 200-399; anything else (or a network error) = DOWN.
 */

const DEFAULT_TIMEOUT_MS = 10000;
const MAX_REDIRECTS = 3;

/** Resolve a hostname to all A/AAAA addresses; throws on failure. */
const resolveAll = async (hostname) => {
  const records = await dns.lookup(hostname, { all: true });
  if (!records?.length) throw new Error(`Cannot resolve host: ${hostname}`);
  return records;
};

/**
 * Build a `lookup` compatible with http(s).request that returns only the
 * pre-validated addresses. Node calls lookup(hostname, options, callback);
 * family 0 means "any", so we honour an explicit family when requested.
 */
const pinnedLookup = (records) => (hostname, options, callback) => {
  const cb = typeof options === 'function' ? options : callback;
  const opts = typeof options === 'object' ? options : {};
  const wantFamily = opts?.family || 0;

  const candidates = wantFamily
    ? records.filter((r) => r.family === wantFamily)
    : records;
  const chosen = candidates[0] || records[0];

  if (!chosen) {
    const err = new Error(`getaddrinfo ENOTFOUND ${hostname}`);
    err.code = 'ENOTFOUND';
    process.nextTick(cb, err);
    return;
  }

  if (opts?.all) {
    process.nextTick(cb, null, candidates.length ? candidates : records);
  } else {
    process.nextTick(cb, null, chosen.address, chosen.family);
  }
};

const requestOnce = (url, timeoutMs, records) =>
  new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const lib = parsed.protocol === 'https:' ? https : http;
    const start = Date.now();

    const req = lib.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: 'GET',
        headers: {
          'User-Agent': 'ServicePulse-Monitor/1.0',
          Accept: '*/*',
        },
        timeout: timeoutMs,
        lookup: pinnedLookup(records),
      },
      (res) => {
        res.resume(); // drain body — we only need status + timing
        resolve({
          statusCode: res.statusCode,
          responseTimeMs: Date.now() - start,
          headers: res.headers,
          location: res.headers.location,
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    req.end();
  });

/**
 * Check one monitor URL. Never throws — returns a result object.
 * @param {string} rawUrl
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<{ status: 'UP'|'DOWN', httpStatus: number|null, responseTimeMs: number|null, error: string|null }>}
 */
export const checkUrl = async (rawUrl, options = {}) => {
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  const startedAt = Date.now();

  const validation = validateMonitorUrl(rawUrl);
  if (!validation.ok) {
    return {
      status: 'DOWN',
      httpStatus: null,
      responseTimeMs: null,
      error: validation.error,
    };
  }

  try {
    let currentUrl = validation.url;
    let result = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const parsed = new URL(currentUrl);

      // Re-validate every hop (redirect targets included).
      const hopValidation = validateMonitorUrl(currentUrl);
      if (!hopValidation.ok) {
        throw new Error(hopValidation.error);
      }

      // Resolve once and refuse when ANY address is non-public; the pinned
      // lookup below guarantees the socket uses these exact addresses.
      // eslint-disable-next-line no-await-in-loop
      const records = await resolveAll(parsed.hostname);
      if (records.some((r) => isPrivateIp(r.address))) {
        throw new Error('Target resolves to a private or blocked address');
      }

      // eslint-disable-next-line no-await-in-loop
      result = await requestOnce(currentUrl, timeoutMs, records);

      const isRedirect = [301, 302, 303, 307, 308].includes(result.statusCode);
      if (isRedirect && result.location) {
        currentUrl = new URL(result.location, currentUrl).toString();
        // eslint-disable-next-line no-continue
        continue;
      }
      break;
    }

    const elapsed = Date.now() - startedAt;
    const isUp = result.statusCode >= 200 && result.statusCode < 400;

    return {
      status: isUp ? 'UP' : 'DOWN',
      httpStatus: result.statusCode,
      responseTimeMs: elapsed,
      error: isUp ? null : `HTTP ${result.statusCode}`,
    };
  } catch (error) {
    return {
      status: 'DOWN',
      httpStatus: null,
      responseTimeMs: Date.now() - startedAt,
      error: error.message?.slice(0, 500) || 'Request failed',
    };
  }
};

export default { checkUrl };
