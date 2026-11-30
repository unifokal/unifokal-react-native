// A CASCA. Costura o nucleo puro no `Linking` do React Native e devolve o desfecho do FLUXO ao aplicativo.
//
// O TRANSPORTE, e por que ele e o navegador do sistema e nao um browser dentro do aplicativo:
// `SFSafariViewController` (o "navegador in-app" que a Apple oferece, e a base do
// `ASWebAuthenticationSession`) NAO da acesso confiavel a camera, e sem camera nao ha selfie nem
// documento. Por isso a propria descricao do campo `return_url` na referencia da API diz que "no iOS o
// caminho recomendado e abrir a verificacao no navegador do sistema". No Android o `Linking.openURL`
// entrega ao navegador padrao, que detem a permissao de camera e nao exige permissao nenhuma no
// manifesto do aplicativo. Um transporte so, os dois sistemas, zero codigo nativo, zero dependencia.
//
// A ALTERNATIVA e a WebView embutida (`react-native-webview`), que mantem o titular dentro do aplicativo
// e continua funcionando porque o widget ja fala `window.ReactNativeWebView.postMessage`. Ela custa
// configuracao NATIVA do integrador (permissao de camera, `onPermissionRequest` no Android,
// `NSCameraUsageDescription` e o delegate de captura no iOS) e nao e coberta por esta classe: para ela o
// SDK entrega o parser do canal (`parseWebViewMessage`, origem e sintaxe), que e a parte que da para provar sem aparelho.
//
// O QUE ESTA CLASSE NUNCA VE: a chave secreta. A sessao (ou o link hospedado) e criada no backend do integrador,
// com a chave dele. O aplicativo so recebe a URL de ida: o link hospedado (`/v#vlt_...`) ou a
// `handoff_url`, que carrega um token `ho_` de uso unico com cinco minutos de vida.
import {
  InvalidVerificationUrlError,
  InvalidReturnUrlError,
  BrowserUnavailableError,
  VerificationInProgressError,
} from './core/errors';
import { normalizeOrigins, parseVerificationUrl } from './core/handoff';
import { isSafeReturnUrl } from './core/returnUrl';
import { isReturnFor } from './core/match';
import { type FlowState, isTerminalFlow, nextFlowState } from './core/flow';

/**
 * A superficie do `Linking` do React Native que este SDK usa, e nada alem dela.
 *
 * O `Linking` importado de `react-native` satisfaz esta interface estruturalmente, entao a ligacao e uma
 * linha no aplicativo (`new UnifokalVerification({ linking: Linking })`) e o pacote continua sem nenhuma
 * dependencia. Quem preferir outro transporte (um browser in-app proprio, um duble de teste) passa outro
 * objeto com estes tres metodos.
 *
 * `canOpenURL` NAO faz parte da superficie de proposito: no iOS ele so responde `true` para esquemas
 * declarados em `LSApplicationQueriesSchemes`, entao usa-lo aqui transformaria um plist incompleto num
 * "nao da para abrir" mentiroso. Abrir e tratar a rejeicao e mais honesto.
 */
export interface LinkingPort {
  openURL(url: string): Promise<unknown>;
  addEventListener(type: 'url', handler: (event: { url: string }) => void): { remove(): void };
  getInitialURL(): Promise<string | null>;
}

export interface VerificationOptions {
  readonly linking: LinkingPort;
  /**
   * Origens de onde o aplicativo aceita abrir a verificacao. O link hospedado e sempre conferido contra
   * esta lista (padrao `https://unifokal.com`); a `handoff_url` so quando voce passa a lista.
   */
  readonly allowedOrigins?: string | readonly string[];
}

export interface StartOptions<T = never> {
  /**
   * A URL de ida. Recomendado: o link hospedado (`https://{host}/v#vlt_...`) de `POST /verification-links`.
   * Tambem aceita a `handoff_url` de `POST /v1/verification-sessions/self/handoff`, com os parametros na query
   * ou no fragmento.
   */
  readonly url?: string;
  /** Nome antigo de `url`, mantido por compatibilidade. Aceita as mesmas formas. */
  readonly handoffUrl?: string;
  /** O MESMO `return_url` que o seu backend declarou na criacao da sessao. */
  readonly returnUrl: string;
  /**
   * Como o aplicativo descobre o DESFECHO. Chamado depois da volta, e deve perguntar ao SEU backend,
   * que soube pelo webhook. O SDK nao oferece um default para isto de proposito: nao existe resposta
   * confiavel para "deu certo?" que venha do aparelho do titular.
   */
  readonly resolveOutcome?: () => Promise<T>;
}

export interface VerificationResult<T = never> {
  /** `returned`, `dismissed` ou `failed`. Nunca diz se a verificacao foi aprovada. */
  readonly state: Extract<FlowState, 'returned' | 'dismissed' | 'failed'>;
  /** A URL de volta, byte a byte como o sistema a entregou. `null` quando nao houve volta. */
  readonly returnedUrl: string | null;
  /** O que o `resolveOutcome` devolveu, se ele foi passado e nao falhou. */
  readonly outcome: T | null;
  /** Falha do transporte ou do `resolveOutcome`. */
  readonly error: Error | null;
}

/**
 * Uma verificacao por instancia e uma por vez.
 *
 * COLD START. Se o sistema matar o aplicativo enquanto o titular esta no navegador, a promessa de
 * `start()` morre com ele e a volta chega como link INICIAL do processo novo. Trate esse caso no boot do
 * aplicativo com `getInitialURL` e `isReturnFor`; este objeto nao tem como sobreviver ao proprio
 * processo, e fingir que tem seria o defeito mais dificil de achar deste fluxo inteiro.
 */
export class UnifokalVerification {
  private readonly linking: LinkingPort;
  private readonly allowedOrigins: string | readonly string[] | undefined;
  private flow: FlowState = 'idle';
  private subscription: { remove(): void } | null = null;
  private settle: ((result: VerificationResult<never>) => void) | null = null;

  constructor(options: VerificationOptions) {
    this.linking = options.linking;
    if (options.allowedOrigins !== undefined && normalizeOrigins(options.allowedOrigins).length === 0) {
      throw new InvalidVerificationUrlError('allowedOrigins sem nenhuma origem http(s) valida');
    }
    this.allowedOrigins = options.allowedOrigins;
  }

  /** Estado corrente do fluxo. */
  get state(): FlowState {
    return this.flow;
  }

  /**
   * Abre a verificacao no navegador do sistema e resolve quando o fluxo terminar.
   *
   * NUNCA rejeita por causa do titular: desistir e um desfecho (`dismissed`), nao um erro. Rejeita so
   * quando a chamada esta errada (URL invalida, verificacao ja aberta), que e defeito de integracao.
   */
  async start<T = never>(options: StartOptions<T>): Promise<VerificationResult<T>> {
    if (this.flow !== 'idle') throw new VerificationInProgressError();
    const target = parseVerificationUrl(options.url ?? options.handoffUrl, { allowedOrigins: this.allowedOrigins });
    if (target === null) throw new InvalidVerificationUrlError();
    if (!isSafeReturnUrl(options.returnUrl)) throw new InvalidReturnUrlError();

    this.flow = nextFlowState(this.flow, { type: 'start' });
    const declared = options.returnUrl;
    const wait = new Promise<VerificationResult<never>>((resolve) => {
      this.settle = resolve;
    });

    this.subscription = this.linking.addEventListener('url', (event) => {
      if (!isReturnFor(declared, event?.url)) return; // outro deep link do aplicativo, nao e nossa volta
      this.finish('returned', event.url, null);
    });

    try {
      await this.linking.openURL(target.url);
      // Corrida real: o sistema pode entregar o `url` ANTES de o `openURL` resolver. `finish` ja tera
      // deixado o fluxo terminal, e `nextFlowState` ignora `opened` ali, entao a volta que chegou
      // primeiro vale.
      this.flow = nextFlowState(this.flow, { type: 'opened' });
    } catch (err) {
      // `finish` so age em fluxo vivo: se a volta ja chegou, uma rejeicao tardia do `openURL` nao
      // rebaixa um `returned` para `failed`.
      this.finish('failed', null, new BrowserUnavailableError(undefined, err));
    }

    // SAIDA UNICA. Ter um `return` dentro do catch fazia o mesmo estado terminal se comportar diferente
    // conforme o caminho: a volta que chegasse durante um `openURL` que rejeita saia sem `resolveOutcome`.
    const rawValue = (await wait) as VerificationResult<T>;
    if (rawValue.state !== 'returned' || !options.resolveOutcome) return rawValue;
    try {
      return { ...rawValue, outcome: await options.resolveOutcome() };
    } catch (err) {
      return { ...rawValue, error: err instanceof Error ? err : new Error(String(err)) };
    }
  }

  /**
   * Encerra a espera como `dismissed`. Chame quando o aplicativo voltar ao primeiro plano sem ter
   * recebido a volta (o titular fechou a aba do navegador), tipicamente no `AppState`.
   */
  cancel(): void {
    this.finish('dismissed', null, null);
  }

  /** Zera para uma verificacao nova. So depois de terminada. */
  reset(): void {
    if (isTerminalFlow(this.flow)) this.flow = nextFlowState(this.flow, { type: 'reset' });
  }

  private finish(
    kind: 'returned' | 'dismissed' | 'failed',
    returnedUrl: string | null,
    error: Error | null,
  ): void {
    // So encerra fluxo VIVO. Sem esta guarda, a volta entregue duas vezes (ou um `cancel` depois do
    // fim) resolveria de novo, e pior: o estado e o resultado poderiam discordar.
    if (this.flow === 'idle' || isTerminalFlow(this.flow)) return;
    this.flow = nextFlowState(this.flow, { type: kind });

    // A ORDEM IMPORTA. Solta-se a inscricao e o `settle` dos campos ANTES de tocar a porta, e a
    // resolucao vem DEPOIS do try: `remove()` e codigo de terceiro (o `Linking` de verdade, um
    // adaptador de Custom Tabs, um duble), e se ele estourasse no meio a promessa de `start()` nunca
    // resolveria. A verificacao ficaria pendurada para sempre, que e o pior defeito possivel aqui:
    // silencioso, sem erro, e so aparece no aparelho do titular. Mesma politica do `createHostBridge`
    // do widget, onde falha de canal nunca custa o fluxo.
    const subscription = this.subscription;
    this.subscription = null;
    const resolve = this.settle;
    this.settle = null;
    try {
      subscription?.remove();
    } catch {
      /* porta que quebra ao soltar o ouvinte nao pendura a verificacao */
    }
    if (resolve) resolve({ state: kind, returnedUrl, outcome: null, error });
  }
}

/**
 * A volta que chegou como link INICIAL do processo (cold start): o sistema matou o aplicativo enquanto o
 * titular estava no navegador e o relancou pelo deep link.
 *
 * Devolve a URL de volta quando ela casa com o destino declarado, ou `null` em qualquer outro caso
 * (aplicativo aberto normalmente, outro deep link). Chame uma vez no boot, antes de decidir a tela.
 */
export async function consumeInitialReturn(
  linking: LinkingPort,
  declaredReturnUrl: string,
): Promise<string | null> {
  const initial = await linking.getInitialURL();
  return isReturnFor(declaredReturnUrl, initial) ? initial : null;
}

/**
 * Atalho de uma chamada: cria a `UnifokalVerification` e abre a verificacao. Aceita o link hospedado
 * (recomendado) e a `handoff_url` nas duas formas.
 */
export function openVerification<T = never>(
  options: VerificationOptions & StartOptions<T>,
): Promise<VerificationResult<T>> {
  const { linking, allowedOrigins, ...start } = options;
  return new UnifokalVerification({ linking, allowedOrigins }).start<T>(start);
}
