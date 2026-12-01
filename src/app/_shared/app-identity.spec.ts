import { isLocalRuntimeTesting, resolveHostPath } from './app-identity';

describe('runtime app identity', () => {
  it('only enables local testing on development loopback hosts', () => {
    for (const host of ['localhost', '127.0.0.1', '127.10.2.3', '[::1]']) {
      expect(isLocalRuntimeTesting(host, true)).withContext(host).toBeTrue();
      expect(isLocalRuntimeTesting(host, false)).withContext(host).toBeFalse();
    }
    for (const host of ['app.localhost', '127.0.0.256', '192.168.1.1', 'example.com']) {
      expect(isLocalRuntimeTesting(host, true)).withContext(host).toBeFalse();
    }
  });

  it('distinguishes app subdomains, the base domain and forwarded domains', () => {
    expect(resolveHostPath('Example--dev.ireka.my', 'ireka.my')).toBe('path:example--dev');
    expect(resolveHostPath('ireka.my', 'ireka.my')).toBe('domain:ireka.my');
    expect(resolveHostPath('notireka.my', 'ireka.my')).toBe('domain:notireka.my');
    expect(resolveHostPath('ireka.my.example.com', 'ireka.my')).toBe('domain:ireka.my.example.com');
    expect(resolveHostPath('custom.example.com', 'ireka.my')).toBe('domain:custom.example.com');
  });
});
