// MAQUINA DE ESTADOS DO FLUXO, pura. E a unica fonte da verdade sobre "em que ponto o aplicativo esta",
// e ela existe separada da casca porque o ponto dificil do caminho de navegador nao e abrir o link: e o
// que acontece quando o titular NAO volta.
//
// Tres saidas, e so tres:
//   `returned`  o deep link chegou e casou com o destino declarado. Significa "o titular terminou a
//               interacao no navegador", e NADA sobre o desfecho: quem conta e o webhook.
//   `dismissed` o titular voltou ao aplicativo por fora (botao de voltar, trocou de app e fechou a aba).
//               Nao e erro, e nao e reprovacao: a verificacao pode ate estar aprovada no servidor.
//   `failed`    nem deu para abrir o navegador (nenhum aplicativo atende o link, URL recusada).
//
// TERMINAL E GRUDADO. Depois de sair, nada mais muda o estado: um deep link atrasado que chegue depois de
// o aplicativo ja ter desistido nao pode reabrir a tela de espera. Mesmo desenho do `createHostBridge` do
// widget, e pelo mesmo motivo.

export type FlowState = 'idle' | 'opening' | 'awaiting_return' | 'returned' | 'dismissed' | 'failed';

export type FlowEvent =
  /** O aplicativo pediu para abrir a verificacao. */
  | { readonly type: 'start' }
  /** O navegador aceitou o link e o titular saiu do aplicativo. */
  | { readonly type: 'opened' }
  /** Chegou um deep link que casa com o destino declarado. */
  | { readonly type: 'returned' }
  /** O titular voltou ao aplicativo sem passar pelo destino de volta. */
  | { readonly type: 'dismissed' }
  /** Nao deu para abrir, ou o transporte quebrou. */
  | { readonly type: 'failed' }
  /** Pronto para comecar outra verificacao (sessao nova, token `ho_` novo). */
  | { readonly type: 'reset' };

const TERMINAL: readonly FlowState[] = ['returned', 'dismissed', 'failed'];

/** `true` quando o fluxo acabou e nao muda mais sem um `reset`. */
export function isTerminalFlow(state: FlowState): boolean {
  return TERMINAL.indexOf(state) !== -1;
}

/**
 * Transicao. Evento que nao faz sentido no estado atual e IGNORADO (devolve o mesmo estado), nunca lanca:
 * o sistema operacional entrega deep link fora de ordem e duplicado, e um fluxo de verificacao nao pode
 * quebrar por causa disso.
 */
export function nextFlowState(state: FlowState, event: FlowEvent): FlowState {
  if (event.type === 'reset') return 'idle';
  if (isTerminalFlow(state)) return state; // terminal grudado
  switch (event.type) {
    case 'start':
      return state === 'idle' ? 'opening' : state;
    case 'opened':
      return state === 'opening' ? 'awaiting_return' : state;
    // `returned` e `dismissed` valem tambem em `opening`, e isso NAO e frouxidao: o sistema pode
    // entregar o deep link de volta ANTES de a promessa de `openURL` resolver, e recusar a volta
    // nessa janela perderia o unico aviso de que o titular terminou. O fluxo ficaria pendurado
    // esperando um evento que ja passou.
    case 'returned':
      return state === 'idle' ? state : 'returned';
    case 'dismissed':
      return state === 'idle' ? state : 'dismissed';
    default:
      // 'failed': vale enquanto o fluxo estiver vivo (abrir pode falhar, esperar tambem).
      return state === 'idle' ? state : 'failed';
  }
}
