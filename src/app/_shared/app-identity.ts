import { isDevMode } from '@angular/core';
import { domainBase } from './constant.service';

export const localAppPathKey = 'leap.runtime.appPath';
export const localAuthPathKey = 'leap.runtime.authPath';

export function isLocalRuntimeTesting(hostname = window.location.hostname, development = isDevMode()): boolean {
  const host = hostname.toLowerCase();
  return development && (host === 'localhost' || host === '[::1]' || host === '::1' ||
    /^127(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(host));
}

export function resolveHostPath(hostname: string, baseDomain = domainBase): string {
  const host = hostname.toLowerCase();
  const suffix = `.${baseDomain.toLowerCase()}`;
  if (host.endsWith(suffix) && host.length > suffix.length) {
    return `path:${host.slice(0, -suffix.length)}`;
  }
  return `domain:${host}`;
}

export function getRuntimePath(): string {
  if (isLocalRuntimeTesting()) {
    const path = sessionStorage.getItem(localAppPathKey);
    if (!path) {
      throw new Error('Select an app path before starting the local runtime.');
    }
    return `path:${path}`;
  }
  return resolveHostPath(window.location.hostname);
}
