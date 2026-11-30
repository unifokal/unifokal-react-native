// SDK oficial da UNIFOKAL para React Native. Superficie publica INTEIRA, e ela e pequena de proposito:
// a verificacao roda no widget web, que ja e o produto testado, e este pacote e a ergonomia de abrir,
// voltar e conferir.
export { UnifokalVerification, consumeInitialReturn, openVerification } from './verification';
export type {
  LinkingPort,
  StartOptions,
  VerificationOptions,
  VerificationResult,
} from './verification';

export {
  parseHandoffUrl,
  parseHostedLink,
  parseVerificationUrl,
  hostedLinkTokenFromFragment,
  normalizeOrigins,
  HANDOFF_TOKEN_PREFIX,
  HOSTED_LINK_TOKEN_PREFIX,
  DEFAULT_ALLOWED_ORIGINS,
} from './core/handoff';
export type { HandoffTarget, HostedLinkTarget, ParseOptions, VerificationTarget } from './core/handoff';

export { isSafeReturnUrl, returnUrlScheme, BROWSER_SCHEMES, RETURN_URL_MAX, SCHEME_GRAMMAR } from './core/returnUrl';

export { isReturnFor, canonicalReturnUrl, returnParam } from './core/match';

export { isTerminalFlow, nextFlowState } from './core/flow';
export type { FlowEvent, FlowState } from './core/flow';

export {
  parseHostEvent,
  parseWebViewMessage,
  isDoneEvent,
  HOST_EVENT_DONE,
  HOST_EVENT_STATE,
  KNOWN_HOST_OUTCOMES,
} from './core/hostEvent';
export type {
  HostEvent,
  HostEventName,
  HostOutcome,
  KnownHostOutcome,
  WebViewMessageLike,
  WebViewMessageOptions,
} from './core/hostEvent';

export {
  UnifokalError,
  InvalidHandoffUrlError,
  InvalidVerificationUrlError,
  InvalidReturnUrlError,
  VerificationInProgressError,
  BrowserUnavailableError,
  SecureRandomUnavailableError,
  AuthReturnError,
} from './core/errors';
export type { AuthReturnFailure } from './core/errors';

// O login dos seus usuarios: link hospedado no navegador do sistema, volta por link
// https reivindicado e PKCE no aplicativo.
export { UnifokalSignIn, openSignIn, consumeInitialSignInReturn } from './signIn';
export type { SignInOptions, SignInResult, SignInStartOptions } from './signIn';
export { createPkce, createState, pkceChallenge, sha256, base64url, PKCE_METHOD, PKCE_VERIFIER_BYTES, STATE_BYTES } from './core/pkce';
export type { PkcePair, RandomSource } from './core/pkce';
export { isSafeAuthReturnUrl, isAuthReturnFor, parseAuthReturn } from './core/authReturn';
export type { AuthReturn } from './core/authReturn';

// Captura atestada pelo aparelho: Play Integrity no Android e App Attest no iOS, verificados
// no servidor. A ponte nativa fica em `native/` (Kotlin e Swift) e entra por porta injetada, como o `Linking`.
export {
  attestCapture,
  nativeAttestationPort,
  NATIVE_ATTESTATION_MODULE,
  captureClientData,
  normalizeMediaDigests,
  CaptureAttestationError,
  CAPTURE_CLIENT_DATA_VERSION,
  MAX_ATTESTED_MEDIA,
} from './core/captureAttestation';
export type { AttestationNativePort, AttestCaptureOptions, CaptureAttestationResult, FetchLike } from './core/captureAttestation';
