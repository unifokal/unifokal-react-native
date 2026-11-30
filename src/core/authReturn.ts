// The RETURN of the sign-in of your users. The hosted link sends the user to the
// `return_url` registered in the dashboard (exact match with `auth_settings.return_urls`, https only) with
// `?code=...&state=...` appended.
//
// Unlike the verification return, this one carries a credential (the authorization code), so the destination is
// https ONLY: a claimed https link, Universal Link on iOS or App Link on Android (IETF RFC 8252, BCP 212, sections 7.2
// and 8.12: a private-use scheme can be claimed by any other app on the device, a claimed https URL is bound to the
// domain by the operating system). The code is useless without the PKCE verifier that stayed in the app, which is
// what makes a leak of the return URL harmless (RFC 7636 section 1).
//
// Recognizing the return is structural, never by text prefix: scheme, host, path and the query you declared must be
// equal after removing `code` and `state`; anything else is another deep link of the app.
import { isSafeReturnUrl } from './returnUrl';
import { AuthReturnError } from './errors';

/** `true` only for a return destination the sign-in accepts: a safe return URL that is https and has no fragment. */
export function isSafeAuthReturnUrl(raw: unknown): boolean {
  if (!isSafeReturnUrl(raw)) return false;
  const url = new URL(String(raw).trim());
  return url.protocol === 'https:' && url.hash === '' && !url.searchParams.has('code') && !url.searchParams.has('state');
}

/** The URL without `code` and `state`, in a canonical form (lower-case scheme and host, the rest as is). */
function withoutAuthParams(url: URL): string {
  const params = new URLSearchParams(url.search);
  params.delete('code');
  params.delete('state');
  const query = params.toString();
  return `${url.protocol}//${url.host}${url.pathname}${query === '' ? '' : `?${query}`}`;
}

/** `true` when `incoming` is a return of the sign-in to the declared destination (whatever `code` and `state`). */
export function isAuthReturnFor(declared: unknown, incoming: unknown): boolean {
  if (!isSafeAuthReturnUrl(declared) || typeof incoming !== 'string') return false;
  let url: URL;
  try {
    url = new URL(incoming.trim());
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.hash !== '' || url.username !== '' || url.password !== '') return false;
  return withoutAuthParams(url) === withoutAuthParams(new URL(String(declared).trim()));
}

export interface AuthReturn {
  /** The authorization code: send it with the `codeVerifier` to YOUR backend, which calls `auth.exchangeCode`. */
  readonly code: string;
  readonly state: string | null;
}

/**
 * Reads the code of a return already recognized by `isAuthReturnFor`. With `expectedState` (the one the app generated
 * for this sign-in), a different or missing `state` is refused (RFC 6749 10.12). One `code`, exactly.
 */
export function parseAuthReturn(incoming: string, expectedState?: string | null): AuthReturn {
  const params = new URL(incoming.trim()).searchParams;
  const codes = params.getAll('code');
  if (codes.length !== 1 || codes[0] === '') throw new AuthReturnError('missing_code');
  const states = params.getAll('state');
  const state = states.length === 1 ? states[0] : null;
  if (states.length > 1) throw new AuthReturnError('state_mismatch');
  if (expectedState !== undefined && expectedState !== null && state !== expectedState) throw new AuthReturnError('state_mismatch');
  return { code: codes[0], state };
}
