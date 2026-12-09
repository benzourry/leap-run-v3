import { HttpInterceptor, HttpRequest, HttpHandler, HttpEvent, HttpErrorResponse } from "@angular/common/http";
import { Observable } from "rxjs";
import { tap } from "rxjs/operators";
import { Injectable } from "@angular/core";
import { UserService } from './user.service';
import { base, baseApi } from "../constant.service";
import { isLocalRuntimeTesting } from "../app-identity";

@Injectable()
export class AuthenticationInterceptor implements HttpInterceptor {
  constructor(private userService: UserService) { }
  
  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (isLocalRuntimeTesting() && req.url === `${baseApi}/app/check-by-key`) {
      return next.handle(req);
    }
    
    const apiUrl = new URL(base, window.location.origin);
    const requestUrl = new URL(req.url, window.location.origin);
    const apiPath = apiUrl.pathname.replace(/\/$/, '');
    const isInternalApi = requestUrl.origin === apiUrl.origin
      && (requestUrl.pathname === apiPath || requestUrl.pathname.startsWith(`${apiPath}/`));
    
    if (isInternalApi) {
      const headersToSet: Record<string, string> = { 'X-Client-Context': 'runtime' };
      const auth = this.userService.getAuth();
      if (!req.headers.get("clear")) {
        if (auth?.accessToken) {
          headersToSet.Authorization = `Bearer ${auth.accessToken}`;
        } else if (auth?.apiKey) {
          headersToSet.Authorization = `ApiKey ${auth.apiKey}`;
        }
        const currentUrl = window.location.href;
        if (currentUrl.includes('/run/') || currentUrl.includes('/embed/')) {
          // Only impersonate for a real app id: `X-Impersonate-App: 0` (left over
          // from older builds) is rejected by the API and breaks the session.
          const storedAppId = localStorage.getItem('debugAppId');
          const impersonateAppId = Number(storedAppId);
          const debugEmail = Number.isInteger(impersonateAppId) && impersonateAppId > 0
            ? localStorage.getItem(`debugEmail-${impersonateAppId}`) || localStorage.getItem('debugEmail')
            : null;
          if (debugEmail && storedAppId) {
            headersToSet['X-Impersonate-User'] = debugEmail;
            headersToSet['X-Impersonate-App'] = storedAppId;
          }
        }
      }
      req = req.clone({ withCredentials: true, setHeaders: headersToSet });
    }
    
    return next.handle(req).pipe(
      tap({
        next: (event: HttpEvent<any>) => {}, 
        error: (err: any) => {
          if (err instanceof HttpErrorResponse && err.status === 401 && isInternalApi
            && !req.url.includes('/auth/session') && !req.url.includes('/auth/login')
            && !req.url.includes('/oauth2/logout') && this.userService.isLoggedIn()) {
            
            // Protect the creator: Only trigger global logout if we are NOT in the run environment
            const currentUrl = window.location.href;
            if (!(currentUrl.includes('/run/') || currentUrl.includes('/embed/'))) {
              this.userService.logout();
            } else {
              console.warn("Debug session expired or unauthorized. Please restart 'Run As'.");
            }

          }
        }
      }));
  }
}