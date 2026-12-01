import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { btoaUTF } from '../utils';
import { UserService } from './user.service';

describe('UserService actual user', () => {
  let service: UserService;
  let storedUser: string | null;

  beforeEach(() => {
    storedUser = null;
    spyOn(localStorage, 'getItem').and.callFake(key => key === 'user' ? storedUser : null);
    TestBed.configureTestingModule({
      providers: [
        UserService,
        { provide: Router, useValue: {} },
        { provide: HttpClient, useValue: {} }
      ]
    });
    service = TestBed.inject(UserService);
  });

  it('returns the authenticated user stored by the runtime', () => {
    storedUser = btoaUTF(JSON.stringify({ email: 'test@example.com', name: 'Test' }));
    expect(service.getActualUser()).toEqual({ email: 'test@example.com', name: 'Test' });
  });

  it('returns null when no user is stored', () => {
    expect(service.getActualUser()).toBeNull();
  });

  it('reports corrupt stored user data', () => {
    storedUser = 'not-valid-base64';
    const warning = spyOn(console, 'warn');
    expect(service.getActualUser()).toBeNull();
    expect(warning).toHaveBeenCalled();
  });
});
