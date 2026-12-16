import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { callbackRedirect } from './callback-redirect';

/** One callback per page load. A second guard run must not treat the same code as a new sign-in. */
let callbackConsumed = false;

function stripCallbackParams(): void {
  const url = new URL(window.location.href);
  for (const key of ['code', 'state', 'error', 'error_description']) {
    url.searchParams.delete(key);
  }
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) {
    history.replaceState(history.state, '', next);
  }
}

export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const url = new URL(window.location.href);
  if ((url.searchParams.has('code') || url.searchParams.has('error')) && !callbackConsumed) {
    callbackConsumed = true;
    // handleRedirectCallback reads the code synchronously. Strip before the next guard run so it cannot loop.
    const pending = auth.handleRedirectCallback();
    stripCallbackParams();
    const result = await pending;
    const next = callbackRedirect(result, auth.isAuthenticated() && !!auth.getIdToken());
    if (next === 'federated-logout') {
      auth.clearFederatedSession('email_not_allowlisted');
      return false;
    }
    const tree = router.parseUrl(next.path);
    if (next.error) {
      tree.queryParams = { error: next.error };
    }
    return new RedirectCommand(tree, { replaceUrl: true });
  }

  if (auth.isAuthenticated() && auth.getIdToken()) {
    return true;
  }

  return router.createUrlTree(['/admin/login']);
};
