// The sign-in of your users in a native app: the hosted link in the SYSTEM browser
// and the return through a claimed https link, with PKCE generated in the app.
//
// Why the system browser and not a WebView: IETF RFC 8252 (BCP 212) section 8.12 says native apps MUST NOT use
// embedded user-agents for authorization requests; the app could read the password typed in a WebView, and the user
// gets none of the browser protections (password manager, the real address bar). `Linking.openURL` hands the link to
// the default browser, on both systems, with zero native code.
//
// The flow, end to end:
//   1. app      `const pkce = createPkce(); const state = createState();`
//   2. app      sends `pkce.codeChallenge` and `state` to YOUR backend, which creates the session with the `auth`
//               block (`code_challenge`, `code_challenge_method: 'S256'`, `state`) and returns the hosted link.
//   3. app      `const result = await signIn.start({ url, returnUrl, state })`
//   4. app      sends `result.code` and `pkce.codeVerifier` to YOUR backend, which calls `auth.exchangeCode` with the
//               secret key and keeps the tokens. The app never sees the secret key.
import { InvalidReturnUrlError, InvalidVerificationUrlError, BrowserUnavailableError, VerificationInProgressError } from './core/errors';
import { normalizeOrigins, parseVerificationUrl } from './core/handoff';
import { isAuthReturnFor, isSafeAuthReturnUrl, parseAuthReturn } from './core/authReturn';
import { type FlowState, isTerminalFlow, nextFlowState } from './core/flow';
import type { LinkingPort } from './verification';

export interface SignInOptions {
  readonly linking: LinkingPort;
  /** Origins the app accepts to open the hosted link from (default `https://unifokal.com`). */
  readonly allowedOrigins?: string | readonly string[];
}

export interface SignInStartOptions {
  /** The hosted link your backend created for the sign-in session. */
  readonly url: string;
  /** The https return destination registered in the dashboard (Universal Link or App Link of the app). */
  readonly returnUrl: string;
  /** The `state` the app generated with `createState()` and sent to its backend. Strongly recommended. */
  readonly state?: string;
}

export interface SignInResult {
  /** `returned` (with `code`), `dismissed` or `failed`. */
  readonly state: Extract<FlowState, 'returned' | 'dismissed' | 'failed'>;
  /** The authorization code, only on `returned`. It is single-use and lives 60 s: exchange it right away. */
  readonly code: string | null;
  /** The return URL as the system delivered it, `null` when there was no return. */
  readonly returnedUrl: string | null;
  /** Transport failure, or the `AuthReturnError` of a return with a wrong `state` or without `code`. */
  readonly error: Error | null;
}

/** One sign-in per instance and one at a time. */
export class UnifokalSignIn {
  private readonly linking: LinkingPort;
  private readonly allowedOrigins: string | readonly string[] | undefined;
  private flow: FlowState = 'idle';
  private subscription: { remove(): void } | null = null;
  private settle: ((result: SignInResult) => void) | null = null;

  constructor(options: SignInOptions) {
    this.linking = options.linking;
    if (options.allowedOrigins !== undefined && normalizeOrigins(options.allowedOrigins).length === 0) {
      throw new InvalidVerificationUrlError('allowedOrigins sem nenhuma origem http(s) valida');
    }
    this.allowedOrigins = options.allowedOrigins;
  }

  get state(): FlowState {
    return this.flow;
  }

  /** Opens the hosted link in the system browser and resolves when the return arrives or the flow ends. */
  async start(options: SignInStartOptions): Promise<SignInResult> {
    if (this.flow !== 'idle') throw new VerificationInProgressError('ja existe um login aberto: chame cancel() antes de abrir outro');
    const target = parseVerificationUrl(options.url, { allowedOrigins: this.allowedOrigins });
    if (target === null) throw new InvalidVerificationUrlError();
    if (!isSafeAuthReturnUrl(options.returnUrl)) {
      throw new InvalidReturnUrlError('return_url do login invalida: use https de link universal (iOS) ou App Link (Android), sem fragmento');
    }
    this.flow = nextFlowState(this.flow, { type: 'start' });
    const declared = options.returnUrl;
    const wait = new Promise<SignInResult>((resolve) => {
      this.settle = resolve;
    });
    this.subscription = this.linking.addEventListener('url', (event) => {
      if (!isAuthReturnFor(declared, event?.url)) return; // another deep link of the app
      try {
        const parsed = parseAuthReturn(event.url, options.state);
        this.finish('returned', parsed.code, event.url, null);
      } catch (err) {
        this.finish('failed', null, event.url, err as Error);
      }
    });
    try {
      await this.linking.openURL(target.url);
      this.flow = nextFlowState(this.flow, { type: 'opened' });
    } catch (err) {
      this.finish('failed', null, null, new BrowserUnavailableError(undefined, err));
    }
    return wait;
  }

  /** Ends the wait as `dismissed` (the app came back to the foreground without the return). */
  cancel(): void {
    this.finish('dismissed', null, null, null);
  }

  /** Ready for a new sign-in, only after the previous one ended. */
  reset(): void {
    if (isTerminalFlow(this.flow)) this.flow = nextFlowState(this.flow, { type: 'reset' });
  }

  private finish(kind: 'returned' | 'dismissed' | 'failed', code: string | null, returnedUrl: string | null, error: Error | null): void {
    if (this.flow === 'idle' || isTerminalFlow(this.flow)) return;
    this.flow = nextFlowState(this.flow, { type: kind });
    const subscription = this.subscription;
    this.subscription = null;
    const resolve = this.settle;
    this.settle = null;
    try {
      subscription?.remove();
    } catch {
      /* a port that breaks while removing the listener never hangs the sign-in */
    }
    if (resolve) resolve({ state: kind, code, returnedUrl, error });
  }
}

/**
 * The return of the sign-in delivered as the INITIAL link of the process (cold start: the system killed the app while
 * the user was in the browser). Returns the code, or `null` when the initial link is not this return. Throws
 * `AuthReturnError` on a wrong `state` or a missing code.
 */
export async function consumeInitialSignInReturn(
  linking: LinkingPort,
  declaredReturnUrl: string,
  expectedState?: string,
): Promise<string | null> {
  const initial = await linking.getInitialURL();
  if (!isAuthReturnFor(declaredReturnUrl, initial)) return null;
  return parseAuthReturn(initial as string, expectedState).code;
}

/** One call: creates the `UnifokalSignIn` and opens the hosted link. */
export function openSignIn(options: SignInOptions & SignInStartOptions): Promise<SignInResult> {
  const { linking, allowedOrigins, ...start } = options;
  return new UnifokalSignIn({ linking, allowedOrigins }).start(start);
}
