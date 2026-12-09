import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  let component: LoginComponent;
  let fixture: ComponentFixture<LoginComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
    imports: [LoginComponent],
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
})
    .compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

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
  });
});
