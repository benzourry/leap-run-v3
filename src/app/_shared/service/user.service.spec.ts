import { HTTP_INTERCEPTORS, HttpClient, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { base, OAUTH } from '../constant.service';
import { btoaUTF } from '../utils';
import { UserService } from './user.service';
import { AuthenticationInterceptor } from './auth-interceptor.service';

describe('UserService cookie sessions', () => {
  let http: HttpTestingController;
  let service: UserService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        UserService, provideRouter([]), provideHttpClient(withInterceptorsFromDi()),
        { provide: HTTP_INTERCEPTORS, useClass: AuthenticationInterceptor, multi: true },
        provideHttpClientTesting()
      ]
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(UserService);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('restores a cookie session and keeps its token and profile in memory', () => {
    localStorage.setItem('auth', btoaUTF(JSON.stringify({ accessToken: 'stale' })));
    localStorage.setItem('user', 'old-profile');
    let restored = false;
    service.restoreSession().subscribe(result => restored = result);

    const request = http.expectOne(`${base}/auth/session`);
    expect(request.request.withCredentials).toBeTrue();
    expect(request.request.headers.get('X-Client-Context')).toBe('runtime');
    request.flush({ accessToken: 'cookie-token' });

    expect(restored).toBeTrue();
    expect(service.getToken()).toBe('cookie-token');
    expect(localStorage.getItem('auth')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
    service.getUser().subscribe();
    const profile = http.expectOne(OAUTH.USER_URI);
    expect(profile.request.withCredentials).toBeTrue();
    profile.flush({ email: 'test@example.com' });
    expect(service.getActualUser()?.email).toBe('test@example.com');
    expect(localStorage.getItem('user')).toBeNull();
  });

  it('migrates a legacy token only when no cookie session exists', () => {
    localStorage.setItem('auth', btoaUTF(JSON.stringify({ accessToken: 'legacy-token' })));
    let restored = false;
    service.restoreSession().subscribe(result => restored = result);

    http.expectOne(`${base}/auth/session`).flush(null, { status: 401, statusText: 'Unauthorized' });
    const migration = http.expectOne(`${base}/auth/session`);
    expect(migration.request.method).toBe('POST');
    expect(migration.request.body).toEqual({ accessToken: 'legacy-token' });
    expect(localStorage.getItem('auth')).not.toBeNull();
    migration.flush({ accessToken: 'legacy-token' });
    expect(restored).toBeTrue();
    expect(service.getToken()).toBe('legacy-token');
    expect(localStorage.getItem('auth')).toBeNull();
  });

  it('retains the legacy token when migration fails due to a server error', () => {
    const stored = btoaUTF(JSON.stringify({ accessToken: 'legacy-token' }));
    localStorage.setItem('auth', stored);
    let status: number | undefined;
    service.restoreSession().subscribe({ error: error => status = error.status });
    http.expectOne(`${base}/auth/session`).flush(null, { status: 401, statusText: 'Unauthorized' });
    http.expectOne(`${base}/auth/session`).flush(null, { status: 500, statusText: 'Server error' });
    expect(status).toBe(500);
    expect(localStorage.getItem('auth')).toBe(stored);
  });

  it('removes a rejected legacy credential and reports no session', () => {
    localStorage.setItem('auth', btoaUTF(JSON.stringify({ accessToken: 'expired-token' })));
    let restored = true;
    service.restoreSession().subscribe(result => restored = result);
    http.expectOne(`${base}/auth/session`).flush(null, { status: 401, statusText: 'Unauthorized' });
    http.expectOne(`${base}/auth/session`).flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(restored).toBeFalse();
    expect(localStorage.getItem('auth')).toBeNull();
  });

  it('clears the cookie using a credentialed logout request', () => {
    service.setAuth({ accessToken: 'token' });
    service.setUser({ email: 'test@example.com' });
    service.clearSession().subscribe();
    const request = http.expectOne(`${base}/oauth2/logout`);
    expect(request.request.withCredentials).toBeTrue();
    expect(request.request.headers.get('X-Client-Context')).toBe('runtime');
    request.flush(null);
    expect(service.isLoggedIn()).toBeFalse();
    expect(service.getActualUser()).toBeNull();
  });

  it('does not send the runtime context to an unrelated origin', () => {
    TestBed.inject(HttpClient).get('https://untrusted.example/data').subscribe();
    const request = http.expectOne('https://untrusted.example/data');
    expect(request.request.headers.has('X-Client-Context')).toBeFalse();
    expect(request.request.withCredentials).toBeFalse();
    request.flush({});
  });

  it('retains the runtime session when logout revocation fails', () => {
    service.setAuth({ accessToken: 'runtime-token' });
    spyOn(window, 'alert');
    spyOn(console, 'error');
    service.logout();
    const request = http.expectOne(`${base}/oauth2/logout`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer runtime-token');
    request.flush(null, { status: 503, statusText: 'Unavailable' });
    expect(service.getToken()).toBe('runtime-token');
    expect(window.alert).toHaveBeenCalled();
  });

  it('normalises the nullable one-off flag of a loaded profile', () => {
    service.getUser().subscribe();
    http.expectOne(OAUTH.USER_URI).flush({ email: 'test@example.com', once: null });
    expect(service.getActualUser()?.['once']).toBeFalse();

    service.setUser({ email: 'test@example.com', once: true });
    expect(service.getActualUser()?.['once']).toBeTrue();
  });
});

describe('UserService run-as identity', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  const createService = () => {
    TestBed.configureTestingModule({
      providers: [UserService, provideRouter([]), provideHttpClient(withInterceptorsFromDi())]
    });
    return TestBed.inject(UserService);
  };

  it('moves a legacy run-as email onto its app key', () => {
    localStorage.setItem('debugAppId', '42');
    localStorage.setItem('debugEmail', 'preview@example.com');
    createService();
    expect(localStorage.getItem('debugEmail-42')).toBe('preview@example.com');
    expect(localStorage.getItem('debugEmail')).toBeNull();
  });

  it('discards a run-as identity stored for app id 0', () => {
    localStorage.setItem('debugAppId', '0');
    localStorage.setItem('debugEmail-0', 'preview@example.com');
    createService();
    expect(localStorage.getItem('debugAppId')).toBeNull();
    expect(localStorage.getItem('debugEmail-0')).toBeNull();
  });
});
