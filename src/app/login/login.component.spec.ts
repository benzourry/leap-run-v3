import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { localAppPathKey } from '../_shared/app-identity';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  let component: LoginComponent;
  let fixture: ComponentFixture<LoginComponent>;

  beforeEach(() => {
    sessionStorage.setItem(localAppPathKey, 'sample');

    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    });

    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => sessionStorage.removeItem(localAppPathKey));

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('sign-in options', () => {
    it('shows the email form when only the local provider is enabled', () => {
      component.app.set({ enabledSignin: ['local'] });
      component.buildLoginList(component.app());

      expect(component.emailEnabled()).toBe(true);
      expect(component.loginList()).toEqual([]);
    });

    it('renders one oauth button per enabled provider in the configured order', () => {
      component.app.set({ enabledSignin: ['github', 'google', 'local'] });
      component.buildLoginList(component.app());

      expect(component.loginList().map(l => l.key)).toEqual(['github', 'google']);
      expect(component.loginList()[0].text).toBe('Login with GitHub');
    });

    it('keeps providers enabled through legacy flags and never renders local as an oauth button', () => {
      component.app.set({ useEmail: true, useLocal: true, useGoogle: true });
      component.buildLoginList(component.app());

      expect(component.emailEnabled()).toBe(true);
      expect(component.loginList().map(l => l.key)).toEqual(['google']);
    });

    it('adds custom providers using the fallback name when no label is provided', () => {
      component.app.set({ enabledSignin: ['custom-acme'] });
      component.buildLoginList(component.app());

      expect(component.loginList()).toEqual([
        jasmine.objectContaining({ key: 'custom-acme', text: 'Login with Acme' })
      ]);
    });

    it('renames a provider with the label override saved in App Properties', () => {
      component.app.set({ enabledSignin: ['unimasid'], x: { signinLbl: { unimasid: 'UNIMAS Sign-in' } } });
      component.buildLoginList(component.app());

      expect(component.loginList()[0].text).toBe('Login with UNIMAS Sign-in');
    });

    it('falls back to the default name when the override is blank or belongs to another provider', () => {
      component.app.set({ enabledSignin: ['google'], x: { signinLbl: { google: '  ', unimasid: 'UNIMAS Sign-in' } } });
      component.buildLoginList(component.app());

      expect(component.loginList()[0].text).toBe('Login with Google');
    });

    it('applies the override to custom providers too', () => {
      component.app.set({
        enabledSignin: ['custom-acme'],
        providerNames: { 'custom-acme': 'Acme SSO' },
        x: { signinLbl: { 'custom-acme': 'Acme Sign-in' } }
      });
      component.buildLoginList(component.app());

      expect(component.loginList()[0].text).toBe('Login with Acme Sign-in');
    });
  });
});
