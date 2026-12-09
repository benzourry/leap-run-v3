// Copyright (C) 2018 Razif Baital
//
// This file is part of LEAP.
//
// LEAP is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 2 of the License, or
// (at your option) any later version.
//
// LEAP is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with LEAP.  If not, see <http://www.gnu.org/licenses/>.

import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { catchError, finalize, first, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import { base, OAUTH } from '../constant.service';
import { atobUTF } from '../utils';

export interface RuntimeAuth {
  accessToken?: string;
  apiKey?: string;
}

@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly auth = signal<RuntimeAuth | null>(null);
  private readonly actualUser = signal<({ email?: string } & Record<string, unknown>) | null>(null);
  private restoreRequest: Observable<boolean> | null = null;

  user: Observable<any> = of(null);
  base = base;

  constructor() {
    this.discardInvalidRunAsIdentity();
  }

  /**
   * Older builds could leave a Run As identity bound to app id 0 (or a bare
   * `debugEmail`). Impersonating a non-existent app makes the API answer 403/404,
   * which the runtime then reports as a broken session.
   */
  private discardInvalidRunAsIdentity() {
    try {
      const debugAppId = localStorage.getItem('debugAppId');
      const legacyEmail = localStorage.getItem('debugEmail');
      if (debugAppId && debugAppId !== '0' && legacyEmail) {
        localStorage.setItem(`debugEmail-${debugAppId}`, legacyEmail);
      }
      localStorage.removeItem('debugEmail');
      localStorage.removeItem('debugEmail-0');
      if (debugAppId === '0') {
        localStorage.removeItem('debugAppId');
      }
    } catch {
      // Storage can be unavailable; impersonation simply stays disabled.
    }
  }

  isLoggedIn(): boolean {
    return this.auth() !== null;
  }

  login(cred: any) {
    return this.http.post<RuntimeAuth>(`${base}/auth/login`, cred, { withCredentials: true });
  }

  register(cred: any) {
    return this.http.post<any>(`${base}/auth/signup`, cred);
  }

  changePwd(cred: any) {
    return this.http.post<any>(`${base}/auth/changepwd`, cred);
  }

  resetPwd(email: string, appId: number) {
    return this.http.post<any>(`${base}/auth/resetpwd?email=${email}&appId=${appId}`, {});
  }

  setUser(user: any) {
    const normalized = this.normalizeUser(user);
    this.actualUser.set(normalized);
    this.user = of(normalized);
  }

  /**
   * `User.once` is a nullable column on the backend, so a fresh account comes
   * back with `null`. The one-off screen branch must see a real boolean or it
   * keeps re-opening the acceptance screen after it was accepted.
   */
  private normalizeUser<T extends { once?: unknown }>(user: T): T {
    if (!user || typeof user !== 'object' || !('once' in user)) {
      return user;
    }
    return { ...user, once: user.once === true };
  }

  setAuth(auth: RuntimeAuth) {
    this.auth.set(auth);
    localStorage.removeItem('auth');
  }

  getAuth(): RuntimeAuth | null {
    return this.auth();
  }

  getToken(): string | null {
    return this.auth()?.accessToken || null;
  }

  getActualUser(): ({ email?: string } & Record<string, unknown>) | null {
    return this.actualUser();
  }

  restoreSession(): Observable<boolean> {
    if (this.isLoggedIn()) {
      return of(true);
    }
    if (!this.restoreRequest) {
      localStorage.removeItem('user');
      localStorage.removeItem('creator');
      this.restoreRequest = this.readCookieSession().pipe(
        switchMap(restored => restored ? of(true) : this.migrateLegacySession()),
        finalize(() => this.restoreRequest = null),
        shareReplay(1)
      );
    }
    return this.restoreRequest;
  }

  private migrateLegacySession(): Observable<boolean> {
    const stored = localStorage.getItem('auth');
    if (!stored) {
      return of(false);
    }

    let credential: RuntimeAuth;
    try {
      credential = JSON.parse(atobUTF(stored, null));
    } catch {
      try {
        credential = JSON.parse(stored);
      } catch (error) {
        console.warn('Discarding invalid saved authentication state', error);
        localStorage.removeItem('auth');
        return of(false);
      }
    }
    if (!credential?.accessToken && !credential?.apiKey) {
      console.warn('Discarding invalid saved authentication state');
      localStorage.removeItem('auth');
      return of(false);
    }
    return this.establishSession(credential).pipe(
      tap(() => localStorage.removeItem('auth')),
      map(() => true),
      catchError(error => {
        if (error.status === 401) {
          localStorage.removeItem('auth');
          return of(false);
        }
        return throwError(() => error);
      })
    );
  }

  private readCookieSession(): Observable<boolean> {
    return this.http.get<RuntimeAuth>(`${base}/auth/session`, { withCredentials: true }).pipe(
      tap(auth => this.setAuth(auth)),
      map(() => true),
      catchError(error => error.status === 401 ? of(false) : throwError(() => error))
    );
  }

  establishSession(credentials: RuntimeAuth): Observable<RuntimeAuth> {
    return this.http.post<RuntimeAuth>(`${base}/auth/session`, credentials, { withCredentials: true }).pipe(
      tap(auth => this.setAuth(auth))
    );
  }

  exchangeProviderToken(accessToken: string, provider: string, appId: string, appPath: string) {
    const params = new HttpParams().set('appId', appId).set('appPath', appPath);
    return this.http.post<{ auth: RuntimeAuth; user: any }>(
      OAUTH.TOKEN_GET, { accessToken, provider }, { params, withCredentials: true }
    );
  }

  getUser(appId?: string, appPath?: string): Observable<any> {
    let params = new HttpParams();
    if (appId) {
      params = params.set('appId', appId);
    }
    if (appPath) {
      params = params.set('appPath', appPath);
    }
    return this.http.get<any>(OAUTH.USER_URI, { params, withCredentials: true }).pipe(
      tap(user => this.setUser(user)),
      first()
    );
  }

  clearStorage(attr: string) {
    const attributes = attr.split(',').map(value => value.trim());
    attributes.forEach(attribute => localStorage.removeItem(attribute));
    if (attributes.includes('auth')) {
      this.auth.set(null);
    }
    if (attributes.includes('user')) {
      this.setUser(null);
    }
  }

  clearSession(): Observable<void> {
    return this.http.post<void>(`${base}/oauth2/logout`, {}, { withCredentials: true }).pipe(
      tap(() => this.clearStorage('auth,user,creator,server,pushDismissed'))
    );
  }

  logout() {
    this.clearSession().subscribe({
      next: () => this.router.navigate(['/login']),
      error: error => {
        console.error('Unable to revoke the authentication session', error);
        alert('Unable to sign out. Please check your connection and try again.');
      }
    });
  }
}
