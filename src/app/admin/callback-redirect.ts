export interface CallbackResult {
  ok: boolean;
  error?: string;
  returnPath?: string;
}

/** Where a Cognito return URL should land. The code/state entry is replaced in history. */
export function callbackRedirect(
  result: CallbackResult,
  signedIn: boolean
): { path: string; error?: string } | 'federated-logout' {
  if (result.ok) {
    return { path: result.returnPath || '/admin' };
  }
  if (result.error === 'email_not_allowlisted') {
    return 'federated-logout';
  }
  // The code was already exchanged. Back, or a second open of the same URL, is not a new failure.
  if (result.error === 'missing_pkce') {
    return { path: signedIn ? '/admin' : '/admin/login' };
  }
  return { path: '/admin/login', error: result.error || 'login_failed' };
}
