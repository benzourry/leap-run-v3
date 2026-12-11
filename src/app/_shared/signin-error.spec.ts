import { OAUTH } from './constant.service';
import { signInErrorMessage, signInRetryUrl, stripSignInError } from './signin-error';

describe('signin error helpers', () => {
  let originalUrl: string;

  beforeEach(() => {
    originalUrl = location.href;
  });

  afterEach(() => {
    history.replaceState(null, '', originalUrl);
  });

  it('explains a consumed or expired authorization request', () => {
    expect(signInErrorMessage('authorization_request_not_found'))
      .toBe('Your sign-in session expired or was already used. Please sign in again.');
    expect(signInErrorMessage('invalid_state')).toBe(signInErrorMessage('authorization_request_not_found'));
    expect(signInErrorMessage('access_denied')).toBe('Sign-in was cancelled.');
    expect(signInErrorMessage('server_error')).toContain('server_error');
  });

  it('retries the known provider with the app context', () => {
    const url = signInRetryUrl('google', '12', 'my/app');
    expect(url.startsWith(`${OAUTH.AUTH_URI}/google?`)).toBeTrue();
    expect(url).toContain('appId=12');
    expect(url).toContain('appPath=my%2Fapp');
    expect(url).toContain('client_context=runtime');
    expect(url).toContain(`redirect_uri=${encodeURIComponent(OAUTH.CALLBACK)}`);
  });

  it('falls back to the sign-in list when no provider is known', () => {
    expect(signInRetryUrl('', '12', 'my/app')).toBe(`${location.origin}${location.pathname}#/login`);
  });

  it('strips the callback error while keeping the hash route', () => {
    history.replaceState(null, '', `${location.pathname}?error=access_denied#/run/42`);
    stripSignInError();
    expect(location.search).toBe('');
    expect(location.hash).toBe('#/run/42');
  });

  it('leaves the URL untouched when there is no callback error', () => {
    history.replaceState(null, '', `${location.pathname}?appId=12#/run/42`);
    stripSignInError();
    expect(location.search).toBe('?appId=12');
  });
});
