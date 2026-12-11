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

import { Injectable, inject } from '@angular/core';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { getPath, getQuery } from '../utils';
import { signInErrorMessage, signInRetryUrl, stripSignInError } from '../signin-error';
import { UserService } from './user.service';

@Injectable({ providedIn: 'root' })
export class AuthGuardService {
  private readonly userService = inject(UserService);
  private readonly router = inject(Router);

  canActivate(route: ActivatedRouteSnapshot, state: RouterStateSnapshot): boolean | Observable<boolean> {
    const apiKey = getQuery('apiKey');
    const token = getQuery('token');
    const accessToken = getQuery('accessToken');
    const provider = getQuery('provider');
    const appId = getQuery('appId');
    const noframe = getQuery('noframe');
    const error = getQuery('error');
    const appPath = getPath();

    if (apiKey || token || accessToken) {
      this.removeCredentialsFromUrl();
      const session = accessToken
        ? this.userService.exchangeProviderToken(accessToken, provider, appId, appPath).pipe(
            tap(response => {
              if (!response.auth?.accessToken && !response.auth?.apiKey) {
                throw new Error('Unable to complete sign-in');
              }
              this.userService.setAuth(response.auth);
              this.userService.setUser(response.user);
            }),
            switchMap(() => this.userService.getUser(appId, appPath))
          )
        : this.userService.establishSession(apiKey ? { apiKey } : { accessToken: token }).pipe(
            switchMap(() => this.userService.getUser(appId, appPath))
          );
      return session.pipe(
        tap(() => {
          localStorage.setItem('noframe', noframe);
          if (token || accessToken) {
            this.restoreRedirect();
          }
        }),
        map(() => true),
        catchError(failure => this.redirectToError(failure, this.sanitizedRedirect(state.url), provider, appId, appPath))
      );
    }

    if (error) {
      const parts = error.split('|');
      localStorage.setItem('error', signInErrorMessage(parts[0]));
      // The backend only sends the code, so remember which provider to retry with.
      this.setNextUrl(parts[1] || localStorage.getItem('server') || '',
        parts[2] || localStorage.getItem('appId') || '', appPath);
      stripSignInError();
      window.location.href = '/assets/error.html';
      return of(false);
    }

    if (this.userService.isLoggedIn()) {
      return true;
    }
    return this.userService.restoreSession().pipe(
      tap(loggedIn => {
        if (loggedIn) {
          this.restoreRedirect();
        } else {
          this.router.navigate(['/login'], { queryParams: { redirect: state.url } });
        }
      }),
      catchError(failure => this.redirectToError(failure, state.url, provider, appId, appPath))
    );
  }

  private restoreRedirect() {
    const redirect = localStorage.getItem('redirect');
    if (redirect) {
      localStorage.removeItem('redirect');
      this.router.navigateByUrl(redirect);
    }
  }

  private redirectToError(error: any, redirect: string, provider: string, appId: string, appPath: string): Observable<boolean> {
    console.error('Unable to restore the runtime session', error);
    const message = error?.error?.message || error?.message || 'Unable to complete sign-in';
    const parts = String(message).split('|');
    localStorage.setItem('error', parts[0]);
    localStorage.setItem('redirect', redirect);
    if (parts[1] || provider) {
      this.setNextUrl(parts[1] || provider, parts[2] || appId, appPath);
    }
    window.location.href = '/assets/error.html';
    return of(false);
  }

  private setNextUrl(provider: string, appId: string, appPath: string) {
    localStorage.setItem('nextUrl', signInRetryUrl(provider, appId, appPath));
  }

  private sanitizedRedirect(redirect: string): string {
    const url = new URL(redirect, window.location.origin);
    for (const key of ['accessToken', 'apiKey', 'token']) {
      url.searchParams.delete(key);
    }
    return `${url.pathname}${url.search}${url.hash}`;
  }

  private removeCredentialsFromUrl() {
    const url = new URL(window.location.href);
    for (const key of ['accessToken', 'apiKey', 'token']) {
      url.searchParams.delete(key);
    }
    const queryIndex = url.hash.indexOf('?');
    if (queryIndex !== -1) {
      const hashPath = url.hash.slice(0, queryIndex);
      const params = new URLSearchParams(url.hash.slice(queryIndex + 1));
      for (const key of ['accessToken', 'apiKey', 'token']) {
        params.delete(key);
      }
      const remaining = params.toString();
      url.hash = remaining ? `${hashPath}?${remaining}` : hashPath;
    }
    window.history.replaceState(null, '', url.toString());
  }
}
