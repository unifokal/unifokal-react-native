// PKCE (RFC 7636) generated IN THE APP (IETF RFC 8252, BCP 212, section 8.1: a native app
// is a public client and MUST use PKCE). The app keeps `codeVerifier`, sends only `codeChallenge` to its backend (which
// puts it in the `auth` block of the session), and after the return hands the `code` and the `codeVerifier` to its
// backend, which calls `auth.exchangeCode` with the secret key. The secret key never reaches the app.
//
// Zero dependencies, so two pieces are here and not imported:
//   random   `crypto.getRandomValues` (WebCrypto). Hermes only has it with a polyfill (for example
//            `react-native-get-random-values`); without it the call FAILS, it never falls back to Math.random.
//            A custom source can be injected.
//   SHA-256  FIPS 180-4, pure TypeScript (Hermes has no `crypto.subtle`), checked against the published vectors and
//            against node:crypto in the tests.
import { SecureRandomUnavailableError } from './errors';

export const PKCE_VERIFIER_BYTES = 32;
export const PKCE_METHOD = 'S256';
/** The `state` is opaque and goes back in the return URL; the API caps it at 512 characters. */
export const STATE_BYTES = 32;

export type RandomSource = (bytes: Uint8Array) => Uint8Array;

export interface PkcePair {
  readonly codeVerifier: string;
  readonly codeChallenge: string;
  readonly codeChallengeMethod: 'S256';
}

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** SHA-256 (FIPS 180-4 section 6.2) of a byte string. */
export function sha256(message: Uint8Array): Uint8Array {
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const bitLength = message.length * 8;
  const padded = new Uint8Array(Math.ceil((message.length + 9) / 64) * 64);
  padded.set(message);
  padded[message.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(padded.length - 4, bitLength >>> 0);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let t = 0; t < 16; t += 1) w[t] = view.getUint32(offset + t * 4);
    for (let t = 16; t < 64; t += 1) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7]];
    for (let t = 0; t < 64; t += 1) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + w[t]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i += 1) outView.setUint32(i * 4, h[i]);
  return out;
}

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** base64url without padding (RFC 4648 section 5; RFC 7636 appendix A). */
export function base64url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64URL[(n >> 18) & 63] + B64URL[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += B64URL[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += B64URL[n & 63];
  }
  return out;
}

/** RFC 7636 4.1: unreserved characters, 43 to 128 of them. */
export const PKCE_VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

/** The S256 challenge of a verifier (RFC 7636 4.2). Throws on a verifier outside 4.1. */
export function pkceChallenge(codeVerifier: string): string {
  if (typeof codeVerifier !== 'string' || !PKCE_VERIFIER_PATTERN.test(codeVerifier)) {
    throw new TypeError('pkce: the code verifier must be 43 to 128 unreserved characters (RFC 7636 4.1)');
  }
  const ascii = new Uint8Array(codeVerifier.length);
  for (let i = 0; i < codeVerifier.length; i += 1) ascii[i] = codeVerifier.charCodeAt(i);
  return base64url(sha256(ascii));
}

function defaultRandom(): RandomSource | null {
  const c = (globalThis as { crypto?: { getRandomValues?: (b: Uint8Array) => Uint8Array } }).crypto;
  return c && typeof c.getRandomValues === 'function' ? (b) => c.getRandomValues!(b) : null;
}

function randomBytes(n: number, random?: RandomSource): Uint8Array {
  const source = random ?? defaultRandom();
  if (source === null) throw new SecureRandomUnavailableError();
  const bytes = new Uint8Array(n);
  source(bytes);
  // A source that returns without writing (a broken polyfill) would yield a constant verifier: refuse all zeros.
  if (bytes.every((b) => b === 0)) throw new SecureRandomUnavailableError('the random source returned only zeros');
  return bytes;
}

/** A new verifier of 32 CSPRNG bytes and its S256 challenge. One pair per sign-in, never reused. */
export function createPkce(options: { random?: RandomSource } = {}): PkcePair {
  const codeVerifier = base64url(randomBytes(PKCE_VERIFIER_BYTES, options.random));
  return { codeVerifier, codeChallenge: pkceChallenge(codeVerifier), codeChallengeMethod: PKCE_METHOD };
}

/** A new opaque `state` of 32 CSPRNG bytes (43 characters), to bind the return to this sign-in (RFC 6749 10.12). */
export function createState(options: { random?: RandomSource } = {}): string {
  return base64url(randomBytes(STATE_BYTES, options.random));
}
