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

import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { baseApi, OAUTH } from '../_shared/constant.service';
import { UserService } from '../_shared/service/user.service';
import { Meta, Title } from '@angular/platform-browser';
import { getPath } from '../_shared/utils';
import { SafePipe } from '../_shared/pipe/safe.pipe';
import { FormsModule } from '@angular/forms';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { RunService } from '../run/_service/run.service';
import { IconSplitPipe } from '../_shared/pipe/icon-split.pipe';

const STANDARD_PROVIDERS: { key: string; icon: any; name: string; flag: string }[] = [
  { key: 'sarawakid', icon: ['far', 'circle-user'], name: 'SarawakID', flag: 'useSarawakid' },
  { key: 'unimasid', icon: ['fas', 'university'], name: 'UNIMAS ID', flag: 'useUnimasid' },
  { key: 'unimas', icon: ['fas', 'university'], name: 'UNIMAS ID (v1)', flag: 'useUnimas' },
  { key: 'icatsid', icon: ['fas', 'university'], name: 'i-CATS Identity', flag: 'useIcatsid' },
  { key: 'ssone', icon: ['fas', 'university'], name: 'ssOne', flag: 'useSsone' },
  { key: 'google', icon: ['fab', 'google'], name: 'Google', flag: 'useGoogle' },
  { key: 'azuread', icon: ['fab', 'microsoft'], name: 'Microsoft', flag: 'useAzuread' },
  { key: 'facebook', icon: ['fab', 'facebook-f'], name: 'Facebook', flag: 'useFacebook' },
  { key: 'twitter', icon: ['fab', 'twitter'], name: 'Twitter', flag: 'useTwitter' },
  { key: 'github', icon: ['fab', 'github'], name: 'GitHub', flag: 'useGithub' },
  { key: 'linkedin', icon: ['fab', 'linkedin'], name: 'LinkedIn', flag: 'useLinkedin' },
];

/** Provider name renamed in App Properties, stored per app in `app.x.signinLbl`. */
function signinLabel(app: any, key: string, fallback: string): string {
  const label = app?.x?.signinLbl?.[key];
  const trimmed = typeof label === 'string' ? label.trim() : '';
  return trimmed || fallback;
}

@Component({
    selector: 'app-login',
    templateUrl: './login.component.html',
    styleUrls: ['./login.component.css'],
    imports: [FaIconComponent, FormsModule, SafePipe]
})
export class LoginComponent implements OnInit {

  private route = inject(ActivatedRoute)
  private runService = inject(RunService)
  private userService = inject(UserService)
  private titleService = inject(Title)
  private meta = inject(Meta)

  redirect: string = '';
  app = signal<any>(null);

  /** Email/password form is driven by the `local` provider key, or the legacy flags it replaced. */
  emailEnabled = computed(() => {
    const app = this.app();
    return !!app && !!(app.useEmail || app.useLocal || (app.enabledSignin || []).includes('local'));
  });

  appLoadError = signal('');
  baseApi: string = baseApi;

  iconSplitPipe = new IconSplitPipe();

  loginList = signal<any[]>([]);

  cred: any = {};
  privacyPolicy: string = OAUTH.PRIVACY_POLICY;

  passwordType:string="password";

  constructor() { }

  ngOnInit() {
    // Get the query params
    this.route.queryParams
      .subscribe(params => this.redirect = params['redirect'] || '/');

    this.runService.getRunAppByPath(this.getPath())
      .subscribe({
        next: res => {
          this.buildLoginList(res);
          this.app.set(res);
          this.runService.$app.set(res);
          this.titleService.setTitle('Login ' + res.title);
          let desc = res.title;
          if (res.description) {
            desc = res.description;
          }
          this.meta.addTag({name:'description', content: desc});
        },
        error: err => {
          console.error('Unable to load app login configuration', err);
          this.appLoadError.set('Unable to load the app. Check the app path and backend connection, then try again.');
        }
      });
  }

  buildLoginList(app) {
    const enabled: string[] = app.enabledSignin || [];

    // Providers configured before the enabledSignin migration stay available until the legacy flags are dropped.
    const legacy = STANDARD_PROVIDERS
      .filter(p => app[p.flag] && !enabled.includes(p.key))
      .map(p => p.key);

    // `local` renders the email form below, not an OAuth button.
    const keys = [...enabled, ...legacy].filter(key => key !== 'local');

    this.loginList.set(keys.map(key => {
      const standard = STANDARD_PROVIDERS.find(p => p.key === key);
      if (standard) {
        return { icon: standard.icon, text: `Login with ${signinLabel(app, key, standard.name)}`, key };
      }

      // Custom providers are registered on the server; fall back to a formatted key when labels are unavailable.
      const name = app.providerNames?.[key]
        || key.replace(/^custom-/, '').replace(/^./, c => c.toUpperCase());

      return {
        icon: this.iconSplitPipe.transform(app.providerIcons?.[key] ?? 'fas:id-badge'),
        text: `Login with ${signinLabel(app, key, name)}`,
        key
      };
    }));
  }

  getPath = getPath;

  login(server) {
    window.localStorage.setItem('server', server);
    window.localStorage.setItem('redirect', this.redirect); 
    window.localStorage.setItem('appId',this.app().id);
    // Dynamic provider login triggers the standard OAuth2 pipeline transparently
    location.href = `${OAUTH.AUTH_URI}/${server}?appId=${this.app().id}&client_context=runtime&redirect_uri=${encodeURIComponent(OAUTH.CALLBACK)}`;
  }

  register = signal<boolean>(false);
  error = signal<any>(null);
  
  signin(data) {
    data.appId=this.app().id;
    if (this.app().x?.userFromApp){
      data.appId = this.app().x?.userFromApp;
    }
    this.userService.login(data)
    .subscribe({
      next:(res)=>{
        var token = res.accessToken;
        if (token !== undefined && token !== null) {
          this.userService.setAuth({ accessToken: token });
          this.userService.getUser().subscribe({
            next: () => {
              location.href = this.redirect ? "/#" + this.redirect : OAUTH.FINAL_URI;
            },
            error: err => this.error.set(err.error || { message: 'Unable to load account details' })
          });

        } else {
          this.error.set({message:"Problem authenticating"});
          alert("Problem authenticating");
        }
      },
      error:(err)=>{
        this.error.set(err.error);
      }
    });
  }

  message = signal<string>(null);
  
  reset(email){
    this.userService.resetPwd(email,this.app().id)
    .subscribe({
      next: (res)=>{
        this.message.set(res.message);
        this.error.set(false);
      },
      error: (err)=>{
        this.error.set(err.error);
      }
    })
  }

  signup(data) {
    data.appId=this.app().id;
    if (this.app().x?.userFromApp){
      data.appId = this.app().x?.userFromApp;
    }
    this.userService.register(data)
      .subscribe({
        next: (res)=>{
          this.message.set(res.message);
          this.register.set(false);
          this.error.set(false);
        },
        error: (err)=>{
          this.error.set(err.error);
        }
      })
  }

}