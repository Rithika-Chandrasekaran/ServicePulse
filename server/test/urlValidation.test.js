import { describe, expect, it } from 'vitest';
import { assertPublicHost, validateMonitorUrl } from '../src/utils/urlValidation.js';

describe('validateMonitorUrl — allowed', () => {
  it.each([
    'https://example.com',
    'https://example.com/health?deep=1',
    'http://api.example.org/v1/status',
    'https://sub.domain.example.co.uk:443/',
    // Just outside the private ranges
    'https://172.32.0.1/',
    'https://192.169.0.1/',
    'https://11.0.0.1/',
    'https://8.8.8.8/',
  ])('allows %s', (url) => {
    expect(validateMonitorUrl(url).ok).toBe(true);
  });
});

describe('validateMonitorUrl — blocked', () => {
  it.each([
    // Schemes / garbage
    'ftp://example.com',
    'file:///etc/passwd',
    'not-a-url',
    '',
    // Credentials in URL
    'https://user:pass@example.com/',
    // Localhost & internal names
    'http://localhost/',
    'http://localhost:8080/health',
    'http://printer.local/',
    'http://db.internal/',
    // Private / loopback IPv4
    'http://127.0.0.1/',
    'http://127.255.0.9/',
    'http://10.0.0.5/',
    'http://172.16.0.1/',
    'http://172.31.255.255/',
    'http://192.168.1.10/',
    'http://169.254.169.254/latest/meta-data/',
    'http://0.0.0.0/',
    // CGNAT + documentation + benchmarking ranges
    'http://100.64.0.1/',
    'http://100.100.100.200/',
    'http://192.0.2.10/',
    'http://198.51.100.10/',
    'http://203.0.113.10/',
    'http://198.18.0.5/',
    // Multicast
    'http://224.0.0.1/',
    // IPv6 loopback / ULA / link-local / documentation
    'http://[::1]/',
    'http://[::]/',
    'http://[fd00::1]/',
    'http://[fe80::1]/',
    'http://[2001:db8::1]/',
    // IPv4-mapped IPv6 — dotted AND hex forms (security review H1)
    'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:7f00:1]/',
    'http://[::ffff:a9fe:a9fe]/', // 169.254.169.254 metadata endpoint, hex form
    // Non-standard ports (blind port probing)
    'https://example.com:8443/',
    'http://example.com:3000/',
  ])('blocks %s', (url) => {
    const result = validateMonitorUrl(url);
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it('allows a public IPv4-mapped IPv6 address', () => {
    // ::ffff:8.8.8.8 normalises to hex; the embedded address is public.
    expect(validateMonitorUrl('http://[::ffff:808:808]/').ok).toBe(true);
  });
});

describe('assertPublicHost', () => {
  it('resolves for public IP literals', async () => {
    await expect(assertPublicHost('8.8.8.8')).resolves.toBeUndefined();
    await expect(assertPublicHost('[2606:4700:4700::1111]')).resolves.toBeUndefined();
  });

  it('throws for private / mapped / non-public literals', async () => {
    await expect(assertPublicHost('127.0.0.1')).rejects.toThrow();
    await expect(assertPublicHost('::ffff:7f00:1')).rejects.toThrow();
    await expect(assertPublicHost('100.100.100.200')).rejects.toThrow();
    await expect(assertPublicHost('[::1]')).rejects.toThrow();
  });
});
