import { URL } from 'url';
import { isIP } from 'net';

/**
 * SSRF / local-network protection for monitor URLs.
 * Only public http/https endpoints may be monitored. Blocks:
 *  - non-http(s) schemes
 *  - non-standard ports (override with MONITOR_ALLOW_CUSTOM_PORTS=true)
 *  - localhost / *.local / .internal hostnames
 *  - private, loopback, link-local, CGNAT, documentation and multicast
 *    IP ranges (IPv4 and IPv6, including IPv4-mapped IPv6 in dotted AND
 *    hex form, e.g. [::ffff:7f00:1])
 *  - credentials-in-URL tricks
 */

const BLOCKED_HOSTNAMES = new Set(['localhost', 'localhost.localdomain']);

export const isPrivateIPv4 = (ip) => {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
  const [a, b] = parts;
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local (cloud metadata)
  if (a === 0) return true; // 0.0.0.0/8 unspecified
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 0 && parts[2] === 2) return true; // 192.0.2.0/24 TEST-NET-1 documentation
  if (a === 198 && b === 51 && parts[2] === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && parts[2] === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a >= 224) return true; // multicast / reserved / broadcast
  return false;
};

/**
 * Expand an IPv6 address to eight 16-bit groups, handling "::" compression
 * and an embedded dotted-IPv4 tail. Returns null when unparsable.
 */
const ipv6ToHextets = (ip) => {
  let addr = ip.toLowerCase();

  // Embedded IPv4 tail (::ffff:127.0.0.1) -> two hextets.
  const v4Tail = addr.match(/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4Tail) {
    const [hi, lo] = [
      (Number(v4Tail[1]) << 8) | Number(v4Tail[2]),
      (Number(v4Tail[3]) << 8) | Number(v4Tail[4]),
    ];
    addr = `${addr.slice(0, v4Tail.index)}${hi.toString(16)}:${lo.toString(16)}`;
  }

  const halves = addr.split('::');
  if (halves.length > 2) return null;

  const parseSide = (side) => (side === '' ? [] : side.split(':').map((h) => parseInt(h, 16)));
  const left = parseSide(halves[0]);
  const right = halves.length === 2 ? parseSide(halves[1]) : [];
  if ([...left, ...right].some(Number.isNaN)) return null;

  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...Array(missing).fill(0), ...right];
};

export const isPrivateIPv6 = (ip) => {
  const groups = ipv6ToHextets(ip);
  if (!groups) return true; // unparsable IPv6: block defensively

  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;

  // :: (unspecified), ::1 (loopback)
  if (groups.every((g) => g === 0)) return true;
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0 && g6 === 0 && g7 === 1) return true;

  // IPv4-mapped ::ffff:a.b.c.d (dotted or hex after URL normalisation) and
  // IPv4-compatible ::a.b.c.d — classify by the embedded IPv4 address.
  const mapped = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff;
  const compatible = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0;
  if (mapped || compatible) {
    const v4 = `${(g6 >> 8) & 0xff}.${g6 & 0xff}.${(g7 >> 8) & 0xff}.${g7 & 0xff}`;
    return isPrivateIPv4(v4);
  }

  // 64:ff9b::/96 NAT64 well-known prefix embeds IPv4 in the low 32 bits too.
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    const v4 = `${(g6 >> 8) & 0xff}.${g6 & 0xff}.${(g7 >> 8) & 0xff}.${g7 & 0xff}`;
    return isPrivateIPv4(v4);
  }

  if (g0 >= 0xfe80 && g0 <= 0xfebf) return true; // fe80::/10 link-local
  if (g0 >= 0xfc00 && g0 <= 0xfdff) return true; // fc00::/7 unique local
  if (g0 >= 0xff00) return true; // ff00::/8 multicast
  if (g0 === 0x2001 && g1 === 0x0db8) return true; // 2001:db8::/32 documentation
  return false;
};

/** True when an IP literal (v4 or v6, any equivalent form) is not public. */
export const isPrivateIp = (ip) => {
  const version = isIP(ip);
  if (version === 4) return isPrivateIPv4(ip);
  if (version === 6) return isPrivateIPv6(ip);
  return true; // not an IP literal at all
};

/**
 * Validate a monitor URL. Returns { ok: true, url } or { ok: false, error }.
 */
export const validateMonitorUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { ok: false, error: 'URL is required' };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Invalid URL format' };
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, error: 'Only http and https URLs are allowed' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URL must not contain credentials' };
  }

  // Restrict explicit ports to the standard web ports (blind port-probing
  // protection). Deployments that monitor non-standard ports can opt in.
  if (
    parsed.port &&
    parsed.port !== '80' &&
    parsed.port !== '443' &&
    process.env.MONITOR_ALLOW_CUSTOM_PORTS !== 'true'
  ) {
    return { ok: false, error: 'Only ports 80 and 443 are allowed for monitored URLs' };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (!hostname) {
    return { ok: false, error: 'URL must include a hostname' };
  }

  if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    return { ok: false, error: 'Localhost and internal hostnames are blocked' };
  }

  const ipVersion = isIP(hostname);
  if (ipVersion === 4 && isPrivateIPv4(hostname)) {
    return { ok: false, error: 'Private or loopback IP addresses are blocked' };
  }
  if (ipVersion === 6 && isPrivateIPv6(hostname)) {
    return { ok: false, error: 'Private or loopback IPv6 addresses are blocked' };
  }

  return { ok: true, url: parsed.toString() };
};

/**
 * Re-check a resolved address before connecting (DNS rebinding / TOCTOU mitigation).
 * Synchronous IP-literal classification; throws when the address is not public.
 */
export const assertPublicHost = async (hostname) => {
  const bare = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (isIP(bare) && isPrivateIp(bare)) {
    throw new Error('Resolved address is a private or non-public IP');
  }
};
