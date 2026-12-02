import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { PlatformLocation } from '@angular/common';
import { MockPlatformLocation } from '@angular/common/testing';
import { HttpClient, HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { ActivatedRoute, NavigationEnd, Router, provideRouter, withDisabledInitialNavigation, withHashLocation } from '@angular/router';
import { Meta, Title } from '@angular/platform-browser';
import { SwUpdate } from '@angular/service-worker';
import { NgbConfig } from '@ng-bootstrap/ng-bootstrap';
import { EMPTY, filter, firstValueFrom, of, throwError } from 'rxjs';
import { AppComponent } from './app.component';
import { getRuntimePath, localAppPathKey, localAuthPathKey } from './_shared/app-identity';
import { ThemeService } from './_shared/service/theme.service';
import { UtilityService } from './_shared/service/utility.service';
import { RunService } from './run/_service/run.service';
import { AuthenticationInterceptor } from './_shared/service/auth-interceptor.service';
import { UserService } from './_shared/service/user.service';
import { baseApi } from './_shared/constant.service';
import { LoginComponent } from './login/login.component';
import { RxStompService } from './_shared/service/rx-stomp.service';

describe('local app selection', () => {
  let component: AppComponent;
  let checkPath: jasmine.Spy;
  let initialNavigation: jasmine.Spy;
  let session: Map<string, string>;
  let local: Map<string, string>;
  let clearSession: jasmine.Spy;

  beforeEach(() => {
    session = new Map();
    local = new Map();
    spyOn(sessionStorage, 'getItem').and.callFake(key => session.get(key) ?? null);
    spyOn(sessionStorage, 'setItem').and.callFake((key, value) => { session.set(key, value); });
    spyOn(localStorage, 'getItem').and.callFake(key => local.get(key) ?? null);
    spyOn(localStorage, 'setItem').and.callFake((key, value) => { local.set(key, value); });
    spyOn(localStorage, 'removeItem').and.callFake(key => { local.delete(key); });
    checkPath = jasmine.createSpy().and.returnValue(of(true));
    initialNavigation = jasmine.createSpy();
    clearSession = jasmine.createSpy().and.returnValue(of(undefined));
    TestBed.configureTestingModule({
      providers: [
        { provide: RunService, useValue: { checkPath } },
        { provide: Router, useValue: { initialNavigation } },
        { provide: SwUpdate, useValue: { versionUpdates: EMPTY } },
        { provide: UtilityService, useValue: { testOnline$: () => of(true) } },
        { provide: NgbConfig, useValue: {} },
        { provide: ThemeService, useValue: {} },
        { provide: UserService, useValue: { clearSession } }
      ]
    });

    component = TestBed.runInInjectionContext(() => new AppComponent());
    expect(component.localTesting).toBeTrue();
  });

  afterEach(() => component.ngOnDestroy());

  it('waits for a valid path before starting routing and clears unrelated credentials', () => {
    local.set('auth', 'old-token');
    local.set(localAuthPathKey, 'old-app');
    component.ngOnInit();
    expect(initialNavigation).not.toHaveBeenCalled();

    component.appPathControl.setValue(' sample--dev ');
    component.selectApp();

    expect(checkPath).toHaveBeenCalledOnceWith('path:sample--dev');
    expect(session.get(localAppPathKey)).toBe('sample--dev');
    expect(local.has('auth')).toBeFalse();
    expect(local.get(localAuthPathKey)).toBe('sample--dev');
    expect(clearSession).toHaveBeenCalledTimes(1);
    expect(component.selectingApp()).toBeFalse();
    expect(initialNavigation).toHaveBeenCalledTimes(1);
  });

  it('restores a validated session path without clearing its authentication', () => {
    session.set(localAppPathKey, 'sample');
    local.set(localAuthPathKey, 'sample');
    local.set('auth', 'token');
    component.ngOnInit();
    expect(checkPath).toHaveBeenCalledOnceWith('path:sample');
    expect(local.get('auth')).toBe('token');
    expect(initialNavigation).toHaveBeenCalledTimes(1);
    expect(clearSession).not.toHaveBeenCalled();
  });

  it('keeps the selector open for invalid, missing, or unreachable apps', () => {
    component.ngOnInit();
    component.appPathControl.setValue('../bad');
    component.selectApp();
    expect(checkPath).not.toHaveBeenCalled();

    component.appPathControl.setValue('missing');
    checkPath.and.returnValue(of(false));
    component.selectApp();
    expect(component.selectionError()).toContain('No app exists');
    expect(session.has(localAppPathKey)).toBeFalse();

    checkPath.and.returnValue(throwError(() => new Error('offline')));
    component.selectApp();
    expect(component.selectionError()).toContain('backend connection');
    expect(component.selectingApp()).toBeTrue();
    expect(initialNavigation).not.toHaveBeenCalled();
  });

  it('reports storage failure without starting navigation', () => {
    component.ngOnInit();
    (sessionStorage.setItem as jasmine.Spy).and.throwError('storage denied');
    component.appPathControl.setValue('sample');
    component.selectApp();
    expect(component.selectionError()).toContain('storage is unavailable');
    expect(initialNavigation).not.toHaveBeenCalled();
  });

  it('clears authentication and the previous route when switching apps', () => {
    session.set(localAppPathKey, 'first');
    local.set(localAuthPathKey, 'first');
    local.set('auth', 'token');
    component.ngOnInit();
    const replaceState = spyOn(history, 'replaceState');
    const reload = spyOn(component, 'reload');

    component.changeApp();
    component.appPathControl.setValue('second');
    component.selectApp();

    expect(session.get(localAppPathKey)).toBe('second');
    expect(local.has('auth')).toBeFalse();
    expect(local.get(localAuthPathKey)).toBe('second');
    expect(replaceState).toHaveBeenCalledOnceWith(null, '', `${location.pathname}#/`);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(clearSession).toHaveBeenCalledTimes(1);
    expect(initialNavigation).toHaveBeenCalledTimes(1);
  });

  it('does not switch apps when clearing the cookie session fails', () => {
    session.set(localAppPathKey, 'first');
    local.set(localAuthPathKey, 'first');
    component.ngOnInit();
    clearSession.and.returnValue(throwError(() => new Error('offline')));
    spyOn(console, 'error');
    component.changeApp();
    component.appPathControl.setValue('second');
    component.selectApp();
    expect(session.get(localAppPathKey)).toBe('first');
    expect(local.get(localAuthPathKey)).toBe('first');
    expect(component.selectionError()).toContain('clear the previous app session');
  });
});

@Component({ template: '' })
class TestRouteComponent {}

describe('local initial navigation', () => {
  it('resolves the selected app before a deep-link guard runs', async () => {
    const session = new Map<string, string>();
    spyOn(sessionStorage, 'getItem').and.callFake(key => session.get(key) ?? null);
    spyOn(sessionStorage, 'setItem').and.callFake((key, value) => { session.set(key, value); });
    spyOn(localStorage, 'getItem').and.returnValue(null);
    spyOn(localStorage, 'setItem');
    spyOn(localStorage, 'removeItem');
    const guard = jasmine.createSpy().and.callFake(() => {
      expect(getRuntimePath()).toBe('path:sample--dev');
      return true;
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'form/:id', component: TestRouteComponent, canActivate: [guard] }],
          withHashLocation(), withDisabledInitialNavigation()),
        { provide: PlatformLocation, useValue: new MockPlatformLocation({ startUrl: '/#/form/42?token=abc' }) },
        { provide: RunService, useValue: { checkPath: () => of(true) } },
        { provide: SwUpdate, useValue: { versionUpdates: EMPTY } },
        { provide: UtilityService, useValue: { testOnline$: () => of(true) } },
        { provide: NgbConfig, useValue: {} },
        { provide: ThemeService, useValue: {} },
        { provide: UserService, useValue: { clearSession: () => of(undefined) } }
      ]
    });
    const router = TestBed.inject(Router);
    const component = TestBed.runInInjectionContext(() => new AppComponent());
    component.ngOnInit();
    expect(guard).not.toHaveBeenCalled();
    const navigation = firstValueFrom(router.events.pipe(filter(event => event instanceof NavigationEnd)));
    component.appPathControl.setValue('sample--dev');
    component.selectApp();
    await navigation;
    expect(guard).toHaveBeenCalledTimes(1);
    expect(router.url).toBe('/form/42?token=abc');
    component.ngOnDestroy();
  });
});

describe('local app path checks', () => {
  it('does not send stale authentication or log out on a failed check', () => {
    const user = jasmine.createSpyObj<UserService>('UserService', ['logout']);
    const interceptor = new AuthenticationInterceptor(user);
    const handle = jasmine.createSpy().and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    spyOn(localStorage, 'getItem').and.returnValue('old-auth');
    const request = new HttpRequest('GET', `${baseApi}/app/check-by-key`);

    interceptor.intercept(request, { handle }).subscribe({ error: () => {} });

    expect(handle).toHaveBeenCalledOnceWith(request);
    expect(user.logout).not.toHaveBeenCalled();
  });

  it('sends the in-memory credential and cookie only to the backend', () => {
    const user = jasmine.createSpyObj<UserService>('UserService', ['getAuth', 'isLoggedIn', 'logout']);
    user.getAuth.and.returnValue({ accessToken: 'session-token' });
    const interceptor = new AuthenticationInterceptor(user);
    const handle = jasmine.createSpy().and.returnValue(of(new HttpResponse()));
    interceptor.intercept(new HttpRequest('GET', `${baseApi}/app`), { handle }).subscribe();
    const internal = handle.calls.mostRecent().args[0] as HttpRequest<unknown>;
    expect(internal.withCredentials).toBeTrue();
    expect(internal.headers.get('Authorization')).toBe('Bearer session-token');

    interceptor.intercept(new HttpRequest('GET', `https://untrusted.example/?url=${baseApi}`), { handle }).subscribe();
    const external = handle.calls.mostRecent().args[0] as HttpRequest<unknown>;
    expect(external.withCredentials).toBeFalse();
    expect(external.headers.has('Authorization')).toBeFalse();
  });

  it('does not log out when a session restoration request returns 401', () => {
    const user = jasmine.createSpyObj<UserService>('UserService', ['getAuth', 'isLoggedIn', 'logout']);
    user.getAuth.and.returnValue(null);
    user.isLoggedIn.and.returnValue(true);
    const interceptor = new AuthenticationInterceptor(user);
    const handle = jasmine.createSpy().and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    interceptor.intercept(new HttpRequest('GET', `${baseApi.replace(/\/api$/, '')}/auth/session`), { handle })
      .subscribe({ error: () => {} });
    expect(user.logout).not.toHaveBeenCalled();
  });
});

describe('local app login', () => {
  let getRunAppByPath: jasmine.Spy;
  let setApp: jasmine.Spy;

  beforeEach(() => {
    spyOn(sessionStorage, 'getItem').and.callFake(key => key === localAppPathKey ? 'sample--dev' : null);
    getRunAppByPath = jasmine.createSpy().and.returnValue(of({ title: 'Sample', enabledSignin: [] }));
    setApp = jasmine.createSpy();
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { queryParams: of({}) } },
        { provide: RunService, useValue: { getRunAppByPath, $app: { set: setApp } } },
        { provide: UserService, useValue: {} },
        { provide: Title, useValue: { setTitle: jasmine.createSpy() } },
        { provide: Meta, useValue: { addTag: jasmine.createSpy() } }
      ]
    });
  });

  it('loads login configuration using the selected app path', () => {
    const login = TestBed.runInInjectionContext(() => new LoginComponent());
    login.ngOnInit();

    expect(getRunAppByPath).toHaveBeenCalledOnceWith('path:sample--dev');
    expect(setApp).toHaveBeenCalledOnceWith({ title: 'Sample', enabledSignin: [] });
  });

  it('shows an error when the app cannot be loaded', () => {
    getRunAppByPath.and.returnValue(throwError(() => new Error('not found')));
    spyOn(console, 'error');
    const login = TestBed.runInInjectionContext(() => new LoginComponent());
    login.ngOnInit();

    expect(login.appLoadError()).toContain('Unable to load the app');
    expect(login.app()).toBeNull();
  });
});

describe('runtime app loading', () => {
  it('reports a missing app instead of reading fields from null', () => {
    const get = jasmine.createSpy().and.returnValue(of(null));
    TestBed.configureTestingModule({
      providers: [
        RunService,
        { provide: HttpClient, useValue: { get } },
        { provide: RxStompService, useValue: {} }
      ]
    });

    let receivedError: Error | undefined;
    TestBed.inject(RunService).getRunAppByPath('path:missing').subscribe({
      error: error => receivedError = error
    });
    expect(receivedError?.message).toBe('App not found for path: path:missing');
  });
});
