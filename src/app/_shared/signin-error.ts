import { OAUTH } from './constant.service';

/** User-facing text for the `error` code a failed OAuth2 callback appends before the hash. */
export function signInErrorMessage(code: string): string {
  switch (code) {
    case 'access_denied':
      return 'Sign-in was cancelled.';
    case 'authorization_request_not_found':
    case 'invalid_state':
    case 'state_mismatch':
      return 'Your sign-in session expired or was already used. Please sign in again.';
    case 'temporarily_unavailable':
      return 'The sign-in service is temporarily unavailable. Please try again.';
    default:
      return `Sign-in failed (${code || 'unknown error'}). Please try again.`;
  }
}

/**
 * Where the error page sends the user next: a fresh provider flow when the provider is
 * known, otherwise the sign-in list, so a consumed authorization request is never a dead end.
 */
export function signInRetryUrl(provider: string, appId: string, appPath: string): string {
  if (!provider) {
    return `${location.origin}${location.pathname}#/login`;
  }
  return `${OAUTH.AUTH_URI}/${provider}?appId=${encodeURIComponent(appId)}&appPath=${encodeURIComponent(appPath)}&client_context=runtime&redirect_uri=${encodeURIComponent(OAUTH.CALLBACK)}`;
}

/**
 * Drops the callback `error` before leaving the SPA, so going Back does not replay the
 * same failure and bounce the user to the error page again.
 */
export function stripSignInError(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('error')) {
    return;
  }
  url.searchParams.delete('error');
  window.history.replaceState(window.history.state, '', url.toString());
}
