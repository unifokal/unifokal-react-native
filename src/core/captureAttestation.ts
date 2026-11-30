// CAPTURA ATESTADA PELO APARELHO. O aplicativo captura as midias com a camera
// dele, sobe cada uma pela sessao (`POST /v1/uploads` com o `cs_` da sessao) e chama `attestCapture` com os arquivos.
// Este modulo:
//   1. calcula o SHA-256 de cada arquivo NO APARELHO (modulo nativo, sem copiar os bytes para o JS);
//   2. pede ao servidor um nonce de uso unico (`.../capture-attestation/challenge`);
//   3. monta o `clientData` canonico (mesmos bytes do servidor, provados por portao de
//      paridade no teste) e pede a atestacao da plataforma sobre o SHA-256 dele: Play Integrity (requisicao padrao, o
//      `requestHash` e o resumo em base64url) ou App Attest (a assercao sobre o resumo cru);
//   4. manda tudo ao servidor (`.../capture-attestation/verify`), que verifica com o Google ou com a cadeia da Apple.
// No iOS, a chave do App Attest e gerada e atestada uma vez por aparelho (`.../capture-attestation/ios-key`).
//
// 🔒 O resultado e so `verified` ou `rejected`, e NAO aprova nada: quem decide e o motor do servidor, pelo webhook
// assinado. O SDK nunca ve `sk_`; o `cs_` e o segredo da SESSAO que o backend do integrador entrega ao aplicativo.

/** A ponte nativa (Kotlin `UnifokalAttestationModule`, Swift `UnifokalAttestation`), injetada pelo aplicativo. */
export interface AttestationNativePort {
  platform(): 'android' | 'ios';
  /** SHA-256 (hex minusculo) do arquivo local, lido em blocos no nativo. */
  sha256File(uri: string): Promise<string>;
  /** SHA-256 (base64 padrao) dos bytes UTF-8 do texto. */
  sha256Base64(text: string): Promise<string>;
  /** Android: pacote do aplicativo (o `requestPackageName` que o servidor confere). */
  packageName?(): Promise<string>;
  /** Android: token da requisicao padrao do Play Integrity sobre o `requestHash`. */
  requestIntegrityToken?(cloudProjectNumber: string, requestHash: string): Promise<string>;
  /** iOS: App ID `TEAMID.bundle` do aplicativo. */
  appId?(): Promise<string>;
  /** iOS: a chave guardada (Keychain), ou `null`. */
  storedKeyId?(): Promise<string | null>;
  /** iOS: gera a chave no Secure Enclave, atesta sobre `clientDataHash` (base64) e devolve o objeto (base64). */
  generateAndAttestKey?(clientDataHashB64: string): Promise<{ keyId: string; attestationObject: string }>;
  /** iOS: assercao (base64) da chave sobre `clientDataHash` (base64). */
  generateAssertion?(keyId: string, clientDataHashB64: string): Promise<string>;
  /** iOS: esquece a chave (o servidor recusou: chave de outro tenant, aparelho restaurado). */
  forgetKey?(): Promise<void>;
}

/** O nome do modulo nativo que o autolinking registra (Kotlin `getName()` e Swift `@objc(UnifokalAttestation)`). */
export const NATIVE_ATTESTATION_MODULE = 'UnifokalAttestation';

const ANDROID_METHODS = ['sha256File', 'sha256Base64', 'packageName', 'requestIntegrityToken'] as const;
const IOS_METHODS = ['sha256File', 'sha256Base64', 'appId', 'storedKeyId', 'generateAndAttestKey', 'generateAssertion', 'forgetKey'] as const;

/**
 * Monta a porta nativa a partir do modulo que o autolinking registrou e do `Platform.OS`:
 * `nativeAttestationPort(NativeModules.UnifokalAttestation, Platform.OS)`. Recusa com `native_module_missing` quando o
 * modulo nao foi linkado (Expo Go, pod nao instalado) e com `platform_unsupported` fora de Android e iOS, para o app
 * seguir sem o selo em vez de quebrar na hora da captura.
 */
export function nativeAttestationPort(module: unknown, os: string): AttestationNativePort {
  if (os !== 'android' && os !== 'ios') throw new CaptureAttestationError('platform_unsupported');
  if (typeof module !== 'object' || module === null) throw new CaptureAttestationError('native_module_missing');
  const m = module as Record<string, unknown>;
  const names = os === 'android' ? ANDROID_METHODS : IOS_METHODS;
  const port: Record<string, unknown> = { platform: () => os };
  for (const name of names) {
    const fn = m[name];
    if (typeof fn !== 'function') throw new CaptureAttestationError('native_module_missing');
    port[name] = (...args: unknown[]) => (fn as (...a: unknown[]) => unknown).apply(module, args);
  }
  return port as unknown as AttestationNativePort;
}

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<{ status: number; json(): Promise<unknown> }>;

export interface AttestCaptureOptions {
  /** Base da API, por exemplo `https://api.unifokal.com/v1`. */
  apiBaseUrl: string;
  sessionId: string;
  /** O `cs_` da sessao (nunca a `sk_`). */
  clientSecret: string;
  /** Os arquivos que o aplicativo subiu (a selfie e os quadros), 1 a 16. */
  mediaUris: readonly string[];
  native: AttestationNativePort;
  fetch?: FetchLike;
}

export type CaptureAttestationResult = { state: 'verified' | 'rejected' };

export class CaptureAttestationError extends Error {
  constructor(readonly code: string) {
    super(`capture_attestation_failed:${code}`);
    this.name = 'CaptureAttestationError';
  }
}

export const CAPTURE_CLIENT_DATA_VERSION = 'unifokal-capture-v1';
export const MAX_ATTESTED_MEDIA = 16;
const SHA256_HEX = /^[0-9a-f]{64}$/;

/** O mesmo texto que o servidor monta: versao, sessao, tentativa, nonce e os resumos ordenados e unicos. */
export function captureClientData(input: {
  sessionId: string;
  attestationId: string;
  nonce: string;
  mediaSha256: readonly string[];
}): string {
  return [CAPTURE_CLIENT_DATA_VERSION, input.sessionId, input.attestationId, input.nonce, input.mediaSha256.join(',')].join('\n');
}

export function normalizeMediaDigests(digests: readonly string[]): string[] {
  if (digests.length === 0 || digests.length > MAX_ATTESTED_MEDIA) throw new CaptureAttestationError('media_count');
  const out = new Set<string>();
  for (const d of digests) {
    const v = d.toLowerCase();
    if (!SHA256_HEX.test(v)) throw new CaptureAttestationError('media_digest');
    out.add(v);
  }
  return [...out].sort();
}

export const base64ToBase64Url = (b64: string): string => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

interface Challenge {
  attestation_id: string;
  nonce: string;
  cloud_project_number?: string | null;
}

function client(opts: AttestCaptureOptions) {
  const doFetch: FetchLike = opts.fetch ?? (globalThis as unknown as { fetch: FetchLike }).fetch;
  const base = `${opts.apiBaseUrl.replace(/\/+$/, '')}/verification-sessions/self/capture-attestation`;
  return async <T>(path: string, body: unknown): Promise<T> => {
    const r = await doFetch(`${base}/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${opts.clientSecret}` },
      body: JSON.stringify(body),
    });
    if (r.status < 200 || r.status >= 300) throw new CaptureAttestationError(`http_${r.status}`);
    return (await r.json()) as T;
  };
}

function need<T>(v: T | undefined, code: string): T {
  if (v === undefined) throw new CaptureAttestationError(code);
  return v;
}

async function ensureIosKey(opts: AttestCaptureOptions, post: ReturnType<typeof client>): Promise<string> {
  const n = opts.native;
  const stored = await need(n.storedKeyId, 'native_ios_missing').call(n);
  if (stored) return stored;
  const ch = await post<Challenge>('challenge', { purpose: 'key' });
  // O App Attest atesta a chave sobre SHA-256(nonce) (passo 2 da Apple), e o servidor recalcula o mesmo.
  const hash = await n.sha256Base64(ch.nonce);
  const { keyId, attestationObject } = await need(n.generateAndAttestKey, 'native_ios_missing').call(n, hash);
  const appId = await need(n.appId, 'native_ios_missing').call(n);
  const r = await post<CaptureAttestationResult>('ios-key', {
    attestation_id: ch.attestation_id,
    app_id: appId,
    key_id: keyId,
    attestation_object: attestationObject,
  });
  if (r.state !== 'verified') {
    await n.forgetKey?.();
    throw new CaptureAttestationError('key_rejected');
  }
  return keyId;
}

/** Atesta as midias da captura. Resolve com o estado do SERVIDOR; nunca e um veredito da verificacao. */
export async function attestCapture(opts: AttestCaptureOptions): Promise<CaptureAttestationResult> {
  const n = opts.native;
  const post = client(opts);
  const media = normalizeMediaDigests(await Promise.all(opts.mediaUris.map((u) => n.sha256File(u))));
  const platform = n.platform();
  const keyId = platform === 'ios' ? await ensureIosKey(opts, post) : null;
  const ch = await post<Challenge>('challenge', { purpose: 'capture' });
  const digestB64 = await n.sha256Base64(
    captureClientData({ sessionId: opts.sessionId, attestationId: ch.attestation_id, nonce: ch.nonce, mediaSha256: media }),
  );
  if (platform === 'android') {
    const project = ch.cloud_project_number;
    if (!project) throw new CaptureAttestationError('android_not_configured');
    const token = await need(n.requestIntegrityToken, 'native_android_missing').call(n, project, base64ToBase64Url(digestB64));
    const packageName = await need(n.packageName, 'native_android_missing').call(n);
    return post<CaptureAttestationResult>('verify', {
      attestation_id: ch.attestation_id,
      platform,
      media_sha256: media,
      android: { package_name: packageName, integrity_token: token },
    });
  }
  const assertion = await need(n.generateAssertion, 'native_ios_missing').call(n, keyId as string, digestB64);
  return post<CaptureAttestationResult>('verify', {
    attestation_id: ch.attestation_id,
    platform,
    media_sha256: media,
    ios: { key_id: keyId, assertion },
  });
}
