import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { of } from 'rxjs';
import { localAppPathKey } from '../app-identity';
import { AuthGuardService } from './auth-guard.service';
import { UserService } from './user.service';

describe('AuthGuardService cookie sessions', () => {
  let guard: AuthGuardService;
  let user: jasmine.SpyObj<UserService>;
  let router: jasmine.SpyObj<Router>;
  let originalUrl: string;

  beforeEach(() => {
    originalUrl = location.href;
    history.replaceState(null, '', `${location.pathname}#/`);
    sessionStorage.setItem(localAppPathKey, 'sample');
    user = jasmine.createSpyObj<UserService>('UserService', [
      'isLoggedIn', 'restoreSession', 'establishSession', 'exchangeProviderToken',
      'getUser', 'setAuth', 'setUser'
    ]);
    router = jasmine.createSpyObj<Router>('Router', ['navigate', 'navigateByUrl']);
    user.isLoggedIn.and.returnValue(false);
    TestBed.configureTestingModule({
      providers: [AuthGuardService, { provide: UserService, useValue: user }, { provide: Router, useValue: router }]
    });
    guard = TestBed.inject(AuthGuardService);
  });

  afterEach(() => {
    history.replaceState(null, '', originalUrl);
    sessionStorage.removeItem(localAppPathKey);
    localStorage.removeItem('redirect');
    localStorage.removeItem('noframe');
  });

  function activate(): boolean[] {
    const values: boolean[] = [];
    const result = guard.canActivate({} as ActivatedRouteSnapshot, { url: '/start' } as RouterStateSnapshot);
    if (typeof result === 'boolean') {
      values.push(result);
    } else {
      result.subscribe(value => values.push(value));
    }
    return values;
  }

  it('restores a cookie session and the saved OAuth redirect', () => {
    localStorage.setItem('redirect', '/form/42');
    user.restoreSession.and.returnValue(of(true));
    expect(activate()).toEqual([true]);
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/form/42');
    expect(localStorage.getItem('redirect')).toBeNull();
  });

  it('sends an unauthenticated user to login', () => {
    user.restoreSession.and.returnValue(of(false));
    expect(activate()).toEqual([false]);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { redirect: '/start' } });
  });

  it('exchanges an explicit API key before restoring an existing session and removes it from the URL', () => {
    history.replaceState(null, '', `${location.pathname}#/?apiKey=secret&appId=12&noframe=true`);
    user.establishSession.and.returnValue(of({ apiKey: 'secret' }));
    user.getUser.and.returnValue(of({ email: 'user@example.com' }));
    expect(activate()).toEqual([true]);
    expect(user.establishSession).toHaveBeenCalledOnceWith({ apiKey: 'secret' });
    expect(user.restoreSession).not.toHaveBeenCalled();
    expect(user.getUser).toHaveBeenCalledOnceWith('12', 'path:sample');
    expect(location.href).not.toContain('secret');
    expect(location.href).toContain('noframe=true');
  });

  it('exchanges a provider token without leaving it in the URL', () => {
    localStorage.setItem('redirect', '/form/42');
    history.replaceState(null, '', `${location.pathname}#/?accessToken=provider-secret&provider=example&appId=12`);
    user.exchangeProviderToken.and.returnValue(of({
      auth: { accessToken: 'runtime-token' }, user: { email: 'user@example.com' }
    }));
    user.getUser.and.returnValue(of({ email: 'user@example.com' }));
    expect(activate()).toEqual([true]);
    expect(user.exchangeProviderToken).toHaveBeenCalledOnceWith('provider-secret', 'example', '12', 'path:sample');
    expect(user.setAuth).toHaveBeenCalledOnceWith({ accessToken: 'runtime-token' });
    expect(location.href).not.toContain('provider-secret');
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/form/42');
    expect(localStorage.getItem('redirect')).toBeNull();
  });
});
