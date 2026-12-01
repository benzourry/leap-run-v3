import { ApplicationConfig, provideZoneChangeDetection, isDevMode, importProvidersFrom, provideZonelessChangeDetection, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withDisabledInitialNavigation, withHashLocation, withViewTransitions } from '@angular/router';

import { routes } from './app.routes';
import { provideServiceWorker } from '@angular/service-worker';
import { SharedModule } from './_shared/shared.module';
import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { AuthenticationInterceptor } from './_shared/service/auth-interceptor.service';
// import { LoadingInterceptor } from './_shared/service/loading-interceptor.service';
import { initialConfig, provideEnvironmentNgxMask } from 'ngx-mask';
import { isLocalRuntimeTesting } from './_shared/app-identity';

export const appConfig: ApplicationConfig = {
  providers: [
        provideEnvironmentNgxMask({
          dropSpecialCharacters: false,
          patterns: {
            ...initialConfig.patterns,
            a: { pattern: /[a-z]/ },
            A: { pattern: /[A-Z]/ },
            B: { pattern: /[a-zA-Z]/ }
          }
        }),
        importProvidersFrom(SharedModule),
        // provideZoneChangeDetection({ eventCoalescing: true }), 
        provideZonelessChangeDetection(),
        provideBrowserGlobalErrorListeners(),
        provideRouter(routes, withHashLocation(),
          ...(isLocalRuntimeTesting() ? [withDisabledInitialNavigation()] : []),
          withViewTransitions({
            onViewTransitionCreated: ({ transition }) => {
              // 2. Remove the safe mode class only AFTER the transition animation is totally done
              transition.finished.finally(() => {
                document.body.classList.remove('vt-safe-mode');
              });
            }, skipInitialTransition: true
          })
        ), 
        provideServiceWorker('ngsw-worker.js', {
          enabled: !isDevMode(),
          registrationStrategy: 'registerWhenStable:30000'
        }), 
        {
            provide: HTTP_INTERCEPTORS,
            useClass: AuthenticationInterceptor,
            multi: true
        },
        //  {
        //     provide: HTTP_INTERCEPTORS,
        //     useClass: LoadingInterceptor,
        //     multi: true
        // },
        provideHttpClient(withInterceptorsFromDi()), 
          provideServiceWorker('ngsw-worker.js', {
            enabled: !isDevMode(),
            registrationStrategy: 'registerWhenStable:30000'
          }),
        ]
};
