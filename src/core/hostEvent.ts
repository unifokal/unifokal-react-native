// O AVISO DE FIM, quando a verificacao roda numa WebView dentro do aplicativo.
//
// O widget ja fala React Native sem nenhuma cola: a ponte de host do widget procura
// `window.ReactNativeWebView.postMessage` e, se achar, publica cada transicao como JSON. Do lado do
// aplicativo isso chega no `onMessage` do componente `WebView`, em `event.nativeEvent.data`, como STRING.
// Este arquivo e o outro lado desse canal: transforma a string em evento tipado, ou em `null`.
//
// POR QUE PARSEAR COM RIGOR. O `onMessage` recebe QUALQUER `postMessage` de QUALQUER pagina carregada na
// WebView, inclusive uma pagina de terceiro para onde o titular navegou. Aceitar um objeto solto porque
// ele "parece" um evento nosso e como nao validar nada. So os dois nomes de evento do contrato entram.
//
// O QUE ESTE EVENTO E, E O QUE ELE NAO E. Ele e sinal de UI: fecha a tela, tira o spinner. Ele nao carrega
// `sessionId`, nem PII, nem resultado de modulo, e NAO E PROVA DE NADA. Um aplicativo que credite ou
// libere algo com base nele esta confiando num canal do browser, falsificavel por quem controla o
// aparelho. A verdade canonica e o webhook, no seu backend.
//
// A ORIGEM, alem da sintaxe (ASVS 5.0.0, requisito 3.5.5: mensagem de postMessage de origem nao confiavel
// ou de sintaxe invalida e descartada). Sintaxe certa nao prova quem mandou: uma pagina de terceiro para
// onde o titular navegou dentro da WebView pode escrever `{"event":"unifokal:done",...}` igual. O
// `onMessage` do `react-native-webview` entrega, junto do `data`, a `url` da pagina que estava carregada
// (`event.nativeEvent.url`); `parseWebViewMessage` confere a origem dessa URL contra as origens
// permitidas ANTES de olhar o conteudo, e so entao chama `parseHostEvent`. `parseHostEvent` sozinho
// continua exportado (le so a string), mas o caminho documentado e `parseWebViewMessage`.
//
// PORTAO: `tests/contract.gate.test.ts` carrega o `hostBridge.ts` e o `state.ts` REAIS do widget, produz
// as mensagens pelo `reactNativeSink` de verdade e alimenta este parser com elas. Nome de evento novo ou
// campo novo do lado de la deixa o portao vermelho.

import { normalizeOrigins } from './handoff';

/** Os dois nomes do contrato. Mudar qualquer uma das strings quebra integracao de cliente. */
export const HOST_EVENT_STATE = 'unifokal:state';
export const HOST_EVENT_DONE = 'unifokal:done';

export type HostEventName = typeof HOST_EVENT_STATE | typeof HOST_EVENT_DONE;

/**
 * Desfechos conhecidos hoje. A UNIAO E ABERTA de proposito: o widget ja acrescentou um terminal novo uma
 * vez (`analysis_incomplete`), e a promessa do contrato e que isso e adicao compativel. Trate o que nao
 * conhecer como "acabou, pergunte ao seu backend" em vez de quebrar.
 */
export type KnownHostOutcome =
  | 'approved'
  | 'pending'
  | 'declined'
  | 'failed'
  | 'expired'
  | 'analysis_incomplete';

/** Os fins da autenticacao, da lista de espera e da conta, fora dos terminais da verificacao. */
export type AuthHostOutcome = 'authenticated' | 'waitlist_joined' | 'signed_out' | 'account_deleted';

export type HostOutcome = KnownHostOutcome | (string & {});

export const KNOWN_HOST_OUTCOMES: readonly KnownHostOutcome[] = [
  'approved',
  'pending',
  'declined',
  'failed',
  'expired',
  'analysis_incomplete',
];

export interface HostEvent {
  readonly event: HostEventName;
  /** Estado de apresentacao do widget. Uniao aberta: estado novo nao quebra o aplicativo. */
  readonly state: string;
  /** Preenchido SO no `unifokal:done`; `null` em qualquer estado intermediario. */
  readonly outcome: HostOutcome | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Le o `event.nativeEvent.data` do `onMessage` da WebView.
 *
 * Devolve `null` para tudo que nao for, sem margem, um evento do widget: outra string, JSON quebrado,
 * objeto sem os campos, nome de evento desconhecido, `unifokal:done` sem desfecho ou `unifokal:state`
 * COM desfecho (as duas ultimas sao incoerencias que o produtor real nunca emite).
 */
export function parseHostEvent(raw: unknown): HostEvent | null {
  if (typeof raw !== 'string' || !raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;

  const { event, outcome, status } = parsed;
  if (event !== HOST_EVENT_STATE && event !== HOST_EVENT_DONE) return null;
  const finished = event === HOST_EVENT_DONE;
  // os fins da autenticacao trazem `status` e `state` nulo (o `state` ali e o opaco do
  // integrador ou nada); o estado de apresentacao passa a ser o proprio `status`. O codigo de autorizacao nao sai daqui.
  const state = typeof parsed.state === 'string' && parsed.state && !(finished && typeof status === 'string') ? parsed.state : finished && typeof status === 'string' ? status : null;
  if (typeof state !== 'string' || !state) return null;

  if (finished) {
    if (typeof outcome !== 'string' || !outcome) return null;
    return { event, state, outcome };
  }
  if (outcome !== null && outcome !== undefined) return null;
  return { event, state, outcome: null };
}

/** `true` quando o evento e o fim do fluxo (o aplicativo pode fechar a WebView). */
export function isDoneEvent(event: HostEvent): boolean {
  return event.event === HOST_EVENT_DONE;
}

/**
 * O argumento do `onMessage` do `react-native-webview`, so com o que este SDK le. Aceita tambem o
 * `nativeEvent` solto, para quem ja o desembrulhou.
 */
export interface WebViewMessageLike {
  readonly nativeEvent?: { readonly data?: unknown; readonly url?: unknown } | null;
  readonly data?: unknown;
  readonly url?: unknown;
}

export interface WebViewMessageOptions {
  /**
   * Origens de onde o aplicativo aceita evento: a da pagina que voce carregou na WebView. Aceita a
   * propria URL carregada (a `handoff_url` ou o link hospedado), da qual so a origem e usada. Padrao:
   * `https://unifokal.com`, a origem do link hospedado.
   */
  readonly allowedOrigins?: string | readonly string[];
}

/** Origem http(s) da pagina que mandou a mensagem, ou `null` quando nao da para provar. */
function pageOrigin(url: unknown): string | null {
  if (typeof url !== 'string' || !url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.origin;
  } catch {
    return null;
  }
}

/**
 * Le o evento do `onMessage` da WebView conferindo ORIGEM e sintaxe, nessa ordem.
 *
 * Devolve `null` quando a pagina que estava carregada (`nativeEvent.url`) nao tem origem http(s) entre as
 * permitidas, quando a URL falta ou nao e valida (falha fechado), ou quando o `data` nao e um evento do
 * widget pela regra de `parseHostEvent`.
 */
export function parseWebViewMessage(
  event: WebViewMessageLike | null | undefined,
  options: WebViewMessageOptions = {},
): HostEvent | null {
  if (!isRecord(event)) return null;
  const native = isRecord(event.nativeEvent) ? event.nativeEvent : event;
  const origin = pageOrigin(native.url);
  if (origin === null) return null;
  if (!normalizeOrigins(options.allowedOrigins).includes(origin)) return null;
  return parseHostEvent(native.data);
}
