// As URLs DE IDA, lidas do lado do APLICATIVO. Sao duas, e as duas abrem a mesma verificacao:
//
// 1. O LINK HOSPEDADO (recomendado): `https://{host}/v#vlt_...`, que o SEU backend recebe de
//    `POST /verification-links`. O token viaja no FRAGMENTO, que nao chega a log de servidor nenhum.
// 2. A `handoff_url`, que o SEU backend recebe de `POST /verification-sessions/self/handoff` (o id da sessao so no Authorization), com o token
//    `ho_` de uso unico e cinco minutos de vida. Ela aparece em duas formas, e as duas sao aceitas: com
//    os parametros na query (`h.html?t=ho_...&b=...`) e com os parametros no fragmento
//    (`h.html#t=ho_...&b=...`).
//
// POR QUE VALE PARSEAR NO APP, se a pagina parseia de novo. Porque a recusa da pagina acontece DEPOIS de
// o titular ter saido do aplicativo: ele ve uma pagina que nao boota e o app nao fica sabendo de nada. A
// mesma recusa aqui e um erro sincrono, no seu teste, com o motivo escrito.
//
// A TRAVA DA `handoff_url` e o `b`. Ele diz a pagina para ONDE vao as chamadas da verificacao, e chega
// pela URL, ou seja, e 100% controlado por quem montou o link. A pagina so aceita `b` que seja EXATAMENTE
// a origem de onde ela foi servida. No aplicativo nao existe `location` para comparar, entao a origem
// confiavel e a da PROPRIA `handoff_url`: um link servido por `https://widget.suaempresa.com` com
// `b=https://evil.tld` e recusado aqui pelo mesmo motivo que seria recusado la.
//
// A TRAVA DO LINK HOSPEDADO e a origem configurada: o link so abre se o host dele estiver na lista de
// origens permitidas (por padrao, `https://unifokal.com`).

/** Prefixo do token de handoff. Uso unico, TTL de 5 minutos. */
export const HANDOFF_TOKEN_PREFIX = 'ho_';

/** Prefixo do token do link hospedado. */
export const HOSTED_LINK_TOKEN_PREFIX = 'vlt_';

/** Origem padrao do link hospedado. Troque por `allowedOrigins` quando usar outro ambiente. */
export const DEFAULT_ALLOWED_ORIGINS: readonly string[] = ['https://unifokal.com'];

// Mesma forma que a pagina hospedada aceita: base64url de 32 bytes da 43 caracteres, com margem.
const HOSTED_TOKEN_RE = /^vlt_[A-Za-z0-9_-]{20,128}$/;

export interface HandoffTarget {
  /** A URL, byte a byte como recebida, pronta para `openURL`. */
  readonly url: string;
  /** Origem do widget (o `b`), ja provada igual a origem da propria URL. */
  readonly widgetOrigin: string;
  /** O token `ho_` decodificado. Uso unico: abrir a URL duas vezes gasta a segunda em 409. */
  readonly handoffToken: string;
}

export interface HostedLinkTarget {
  /** A URL, byte a byte como recebida, pronta para `openURL`. */
  readonly url: string;
  /** Origem do link, ja conferida contra as origens permitidas. */
  readonly origin: string;
  /** O token `vlt_` decodificado do fragmento. */
  readonly linkToken: string;
}

export type VerificationTarget =
  | ({ readonly kind: 'hosted_link' } & HostedLinkTarget)
  | ({ readonly kind: 'handoff' } & HandoffTarget);

export interface ParseOptions {
  /**
   * Origens de onde o aplicativo aceita abrir a verificacao. O link hospedado SEMPRE e conferido contra
   * esta lista (padrao `DEFAULT_ALLOWED_ORIGINS`). A `handoff_url` so e conferida contra ela quando voce
   * passa a lista de proposito, porque o host dela e o do widget que voce configurou.
   */
  readonly allowedOrigins?: string | readonly string[];
}

/**
 * Origem de `raw`, ou `null` quando nao da para provar (relativa, esquema exotico, lixo).
 *
 * Nao ha guarda contra origem vazia nem contra o literal 'null' porque, depois de `new URL` ter aceitado
 * e o esquema ser http(s), nenhuma das duas e alcancavel: origem opaca so sai de esquema nao-especial, e
 * esses ja cairam duas linhas acima.
 */
function httpOrigin(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** Normaliza a lista de origens permitidas para origens http(s); entrada invalida e descartada. */
export function normalizeOrigins(allowed: string | readonly string[] | undefined): readonly string[] {
  const list = allowed === undefined ? DEFAULT_ALLOWED_ORIGINS : typeof allowed === 'string' ? [allowed] : allowed;
  const out: string[] = [];
  for (const item of list) {
    const origin = typeof item === 'string' ? httpOrigin(item) : null;
    if (origin !== null && !out.includes(origin)) out.push(origin);
  }
  return out;
}

/** Os pares `t` e `b` de uma query ou de um fragmento, com split manual e a ultima chave vencendo. */
function readPairs(q: string): { t: string; b: string } | null {
  let t = '';
  let b = '';
  try {
    for (const pair of q.split('&')) {
      const [k, v = ''] = pair.split('=');
      if (k === 't') t = decodeURIComponent(v);
      else if (k === 'b') b = decodeURIComponent(v);
      // `s` e `m` de links antigos sao deliberadamente ignorados.
    }
  } catch {
    return null; // percent-encoding quebrado
  }
  return { t, b };
}

/** O fragmento carrega os parametros do handoff quando tem um par com a chave `t`. */
function fragmentWithHandoff(raw: string): string | null {
  const i = raw.indexOf('#');
  if (i === -1) return null;
  const frag = raw.slice(i + 1);
  return frag.split('&').some((pair) => pair.split('=')[0] === 't' && pair.includes('=')) ? frag : null;
}

/**
 * Le a `handoff_url` que o SEU backend recebeu de `POST /verification-sessions/self/handoff` (o id da sessao so no Authorization), nas duas
 * formas: parametros na query (`h.html?t=ho_...&b=...`) ou no fragmento (`h.html#t=ho_...&b=...`).
 *
 * Devolve `null` (falha fechado) quando a pagina tambem recusaria: sem `t=ho_`, sem `b=`, `b` de outra
 * origem, `b` com esquema que nao seja http(s), ou percent-encoding quebrado.
 *
 * Na forma de query a leitura e a mesma da pagina do widget, inclusive nos detalhes que parecem
 * acidentais e nao sao: split manual (nao `URLSearchParams`), `s=` e `m=` de links antigos ignorados em
 * silencio, e ultima chave repetida vencendo. Na forma de fragmento a regra e a mesma, aplicada ao que
 * vem depois do `#`.
 */
export function parseHandoffUrl(raw: unknown): HandoffTarget | null {
  if (typeof raw !== 'string' || !raw) return null;
  const selfOrigin = httpOrigin(raw);
  if (selfOrigin === null) return null;

  const frag = fragmentWithHandoff(raw);
  // Forma de query: so a entrada, sem o fragmento (ancora de pagina sem `t`), a mesma leitura da pagina
  // do widget. Sem o corte, `?b=X&t=ho_a#frag` daria aqui o token `ho_a#frag`, e a pagina, `ho_a`.
  const query = raw.indexOf('?') === -1 ? raw : raw.slice(raw.indexOf('?') + 1);
  const q = frag ?? (query.includes('#') ? query.slice(0, query.indexOf('#')) : query);
  const pairs = readPairs(q);
  if (pairs === null) return null;
  if (!pairs.t.startsWith(HANDOFF_TOKEN_PREFIX) || !pairs.b) return null;
  if (httpOrigin(pairs.b) !== selfOrigin) return null; // host de terceiro no `b`
  return { url: raw, widgetOrigin: selfOrigin, handoffToken: pairs.t };
}

/**
 * Le o token do fragmento de um link hospedado (`#vlt_...`), com a mesma regra da pagina: `#` inicial
 * opcional, `t=` opcional, percent-decode, e a forma do token conferida.
 */
export function hostedLinkTokenFromFragment(hash: string | null | undefined): string | null {
  if (!hash) return null;
  const rawValue = (hash.startsWith('#') ? hash.slice(1) : hash).trim();
  const candidate = rawValue.startsWith('t=') ? rawValue.slice(2) : rawValue;
  let decoded: string;
  try {
    decoded = decodeURIComponent(candidate);
  } catch {
    return null;
  }
  return HOSTED_TOKEN_RE.test(decoded) ? decoded : null;
}

/**
 * Le o link hospedado (`https://{host}/v#vlt_...`) que o SEU backend recebeu de
 * `POST /verification-links`. Devolve `null` quando o host nao esta nas origens permitidas, quando o
 * esquema nao e http(s) ou quando o fragmento nao traz um token `vlt_` valido.
 */
export function parseHostedLink(raw: unknown, options: ParseOptions = {}): HostedLinkTarget | null {
  if (typeof raw !== 'string' || !raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (!normalizeOrigins(options.allowedOrigins).includes(u.origin)) return null;
  const linkToken = hostedLinkTokenFromFragment(u.hash);
  if (linkToken === null) return null;
  return { url: raw, origin: u.origin, linkToken };
}

/**
 * Le qualquer URL de ida aceita pelo SDK: o link hospedado ou a `handoff_url` nas duas formas. E a
 * leitura que `UnifokalVerification.start` usa antes de abrir o navegador.
 */
export function parseVerificationUrl(raw: unknown, options: ParseOptions = {}): VerificationTarget | null {
  const link = parseHostedLink(raw, options);
  if (link !== null) return { kind: 'hosted_link', ...link };
  const handoff = parseHandoffUrl(raw);
  if (handoff === null) return null;
  if (options.allowedOrigins !== undefined && !normalizeOrigins(options.allowedOrigins).includes(handoff.widgetOrigin)) {
    return null;
  }
  return { kind: 'handoff', ...handoff };
}
