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

import { ChangeDetectionStrategy, Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
// import { PushService } from './_shared/service/push.service';
// import { RunService } from './service/run.service';
import { UtilityService } from './_shared/service/utility.service';
import { baseApi } from './_shared/constant.service';
import { NgbConfig } from '@ng-bootstrap/ng-bootstrap';
import { filter, map } from 'rxjs';
import { Router, RouterOutlet } from '@angular/router';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { getRuntimePath, isLocalRuntimeTesting, localAppPathKey, localAuthPathKey } from './_shared/app-identity';
// import { ToastsContainer } from './_shared/component/toasts-container.component';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { ToastsContainer } from './run/_component/toasts-container.component';
import { RunService } from './run/_service/run.service';
import { ThemeService } from './_shared/service/theme.service';
import { UserService } from './_shared/service/user.service';
// import { Title } from '@angular/platform-browser';
// import { Meta } from '@angular/platform-browser';

@Component({
    selector: 'app-root',
    templateUrl: './app.component.html',
    styleUrls: ['./app.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterOutlet, ToastsContainer, FaIconComponent, ReactiveFormsModule]
})
export class AppComponent implements OnInit, OnDestroy {

  private runService = inject(RunService)
  private swUpdate = inject(SwUpdate)
  private utilityService = inject(UtilityService)
  private ngbConfig = inject(NgbConfig)
  private themeService = inject(ThemeService);
  private router = inject(Router);
  private userService = inject(UserService);

  title = 'app';
  path = signal<string>('');
  pathExist = signal<boolean>(true);
  serverDown = signal<boolean>(false);
  appLoading = signal<boolean>(false);
  updateAvailable = signal<boolean>(false);
  readonly localTesting = isLocalRuntimeTesting();
  readonly selectingApp = signal(this.localTesting);
  readonly selectionError = signal('');
  readonly appPathControl = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^[a-zA-Z0-9_$-]+$/)]
  });
  private navigationStarted = false;
  private changingApp = false;

  constructor() {

    const updatesAvailable = this.swUpdate.versionUpdates.pipe(
      filter((evt): evt is VersionReadyEvent => evt.type === 'VERSION_READY'),
      map(evt => ({
        type: 'UPDATE_AVAILABLE',
        current: evt.currentVersion,
        available: evt.latestVersion,
      })));
    updatesAvailable.subscribe(evt => {
      this.updateAvailable.set(true);
    })
    this.utilityService.testOnline$().subscribe(online => this.offline.set(!online));

  }

  offline = signal<boolean>(false);

  ngOnInit() {
    if (this.localTesting) {
      let savedPath: string | null = null;
      try {
        savedPath = sessionStorage.getItem(localAppPathKey);
      } catch {
        this.selectionError.set('Browser session storage is unavailable. Enable storage to test an app.');
      }
      if (savedPath) {
        this.appPathControl.setValue(savedPath);
        if (this.appPathControl.valid) {
          this.checkLocalPath(savedPath);
        } else {
          this.selectionError.set('The saved app path is invalid. Enter an app path to continue.');
        }
      }
    } else {
      this.path.set(getRuntimePath());
      this.setAppLinks(this.path());
      this.checkPath(this.path());
    }

    
    if (window.self !== window.top) {
      document.documentElement.classList.add('is-embedded');
      document.body.classList.add('is-embedded');
    }

    document.addEventListener('click', this.globalClickListener, { passive: true, capture: true });
  }

  selectApp() {
    this.appPathControl.setValue(this.appPathControl.value.trim());
    if (this.appPathControl.invalid) {
      this.appPathControl.markAsTouched();
      this.selectionError.set('Enter an app path using letters, numbers, underscores, dollar signs or hyphens.');
      return;
    }
    this.checkLocalPath(this.appPathControl.value);
  }

  changeApp() {
    this.changingApp = true;
    this.selectionError.set('');
    this.selectingApp.set(true);
  }

  cancelChangeApp() {
    this.changingApp = false;
    this.appPathControl.setValue(this.path().replace(/^path:/, ''));
    this.selectingApp.set(false);
  }

  private checkLocalPath(appPath: string) {
    this.selectionError.set('');
    this.appLoading.set(true);
    this.runService.checkPath(`path:${appPath}`).subscribe({
      next: exists => {
        if (!exists) {
          this.appLoading.set(false);
          this.selectingApp.set(true);
          this.selectionError.set('No app exists with this path. Check the path and try again.');
          return;
        }
        let previousPath: string | null;
        let resetSession: boolean;
        try {
          previousPath = sessionStorage.getItem(localAppPathKey);
          const authPath = localStorage.getItem(localAuthPathKey);
          resetSession = authPath !== appPath || (this.changingApp && previousPath !== appPath);
        } catch {
          this.appLoading.set(false);
          this.selectingApp.set(true);
          this.selectionError.set('Browser storage is unavailable. Enable storage to test an app.');
          return;
        }
        if (resetSession) {
          this.userService.clearSession().subscribe({
            next: () => this.finishLocalSelection(appPath, previousPath, true),
            error: error => {
              console.error('Unable to clear the previous app session', error);
              this.appLoading.set(false);
              this.selectingApp.set(true);
              this.selectionError.set('Could not clear the previous app session. Check the backend connection and try again.');
            }
          });
        } else {
          this.finishLocalSelection(appPath, previousPath, false);
        }
      },
      error: () => {
        this.appLoading.set(false);
        this.selectingApp.set(true);
        this.selectionError.set('Could not check the app path. Check the backend connection and try again.');
      }
    });
  }

  private finishLocalSelection(appPath: string, previousPath: string | null, resetSession: boolean) {
    try {
      if (resetSession) {
        for (const key of ['auth', 'user', 'creator', 'server', 'redirect', 'appId', 'noframe', 'debugAppId', 'debugEmail']) {
          localStorage.removeItem(key);
        }
        for (const key of Object.keys(localStorage)) {
          if (key.startsWith('debugEmail-')) {
            localStorage.removeItem(key);
          }
        }
      }
      localStorage.setItem(localAuthPathKey, appPath);
      sessionStorage.setItem(localAppPathKey, appPath);
    } catch {
      this.appLoading.set(false);
      this.selectingApp.set(true);
      this.selectionError.set('Browser storage is unavailable. Enable storage to test an app.');
      return;
    }
    this.appLoading.set(false);
    this.path.set(`path:${appPath}`);
    this.setAppLinks(this.path());
    if (this.changingApp && previousPath !== appPath) {
      history.replaceState(null, '', `${location.pathname}#/`);
      this.reload();
      return;
    }
    this.changingApp = false;
    this.selectingApp.set(false);
    if (!this.navigationStarted) {
      this.navigationStarted = true;
      this.router.initialNavigation();
    }
  }

  private setAppLinks(path: string) {
    document.querySelector('#manifest-placeholder')?.setAttribute('href', `${baseApi}/app/${path}/manifest.json`);
    document.querySelector('#favicon-placeholder')?.setAttribute('href', `${baseApi}/app/${path}/logo/16`);
  }

  checkPath(p: string) {
    this.appLoading.set(true);
    this.runService.checkPath(p)
      .subscribe({
        next: res => {
          this.serverDown.set(false);
          this.pathExist.set(res);
          this.appLoading.set(false);

        }, error: err => {
          this.serverDown.set(true);
          this.appLoading.set(false);

        }
      })
  }

  reload() {
    window.location.reload();
  }
  
  ngOnDestroy() {
    // 2. Clean up to prevent memory leaks
    document.removeEventListener('click', this.globalClickListener, { capture: true });
  }

  // Create an arrow function so 'this' context is preserved if needed,
  // and so we can remove the exact same listener on destroy.
  private globalClickListener = (event: MouseEvent) => {
    const target = event.target as HTMLElement;
    if (!target) return;

    const rect = target.getBoundingClientRect();
    
    // Only calculate if the click was on an actual visible element
    if (rect.width === 0 || rect.height === 0) return;

    const elCenterX = rect.left + (rect.width / 2);
    const elCenterY = rect.top + (rect.height / 2);

    const x = Math.round((elCenterX / window.innerWidth) * 100);
    const y = Math.round((elCenterY / window.innerHeight) * 100);
    
    document.documentElement.style.setProperty('--click-x', `${x}%`);
    document.documentElement.style.setProperty('--click-y', `${y}%`);
  };

}
