// Familia de erros. Mesmo desenho do SDK TypeScript: uma base, subclasses com `name` explicito, e o
// integrador ramifica pela CLASSE (ou por `err.name`), nunca pelo texto da mensagem.
//
// Os tres primeiros sao erros de PROGRAMACAO do integrador e aparecem no primeiro teste dele, nao no
// aparelho do titular: URL que o widget recusaria, destino de volta que o widget nunca navegaria, e
// verificacao aberta duas vezes. O quarto e a unica falha de ambiente possivel neste fluxo.

export class UnifokalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnifokalError';
  }
}

/** A `handoff_url` nao boota o widget: sem `t=ho_`, sem `b=`, ou `b` de outra origem. */
export class InvalidHandoffUrlError extends UnifokalError {
  constructor(message = 'handoff_url invalida: o widget recusaria este link') {
    super(message);
    this.name = 'InvalidHandoffUrlError';
  }
}

/**
 * A URL de ida nao abriria a verificacao: nem link hospedado de uma origem permitida, nem `handoff_url`
 * valida. Subclasse de `InvalidHandoffUrlError` para quem ja trata aquela classe continuar funcionando.
 */
export class InvalidVerificationUrlError extends InvalidHandoffUrlError {
  constructor(
    message = 'URL de verificacao invalida: use o link hospedado de uma origem permitida ou a handoff_url',
  ) {
    super(message);
    this.name = 'InvalidVerificationUrlError';
  }
}

/** O `return_url` nao passa na regra de destino de volta, entao o titular nunca voltaria ao aplicativo. */
export class InvalidReturnUrlError extends UnifokalError {
  constructor(message = 'return_url invalida: use https ou o esquema proprio do seu aplicativo') {
    super(message);
    this.name = 'InvalidReturnUrlError';
  }
}

/** Ja existe uma verificacao aberta. Uma sessao por vez: o token `ho_` e de uso unico. */
export class VerificationInProgressError extends UnifokalError {
  constructor(message = 'ja existe uma verificacao aberta: chame cancel() antes de abrir outra') {
    super(message);
    this.name = 'VerificationInProgressError';
  }
}

/**
 * Sem fonte de aleatoriedade criptografica (`crypto.getRandomValues`): no Hermes, instale um polyfill (por exemplo
 * `react-native-get-random-values`) ou passe `random`. O SDK nunca cai para `Math.random`.
 */
export class SecureRandomUnavailableError extends UnifokalError {
  constructor(message = 'crypto.getRandomValues indisponivel: instale um polyfill ou passe random') {
    super(message);
    this.name = 'SecureRandomUnavailableError';
  }
}

/** Por que a volta do login foi recusada. */
export type AuthReturnFailure = 'state_mismatch' | 'missing_code';

/**
 * A volta do login chegou no destino declarado mas nao serve: sem `code`, `code` repetido, ou `state` diferente do
 * que o aplicativo gerou (RFC 6749 10.12). O codigo nunca deve ir para o seu backend nesse caso.
 */
export class AuthReturnError extends UnifokalError {
  readonly reason: AuthReturnFailure;
  constructor(reason: AuthReturnFailure) {
    super(`volta do login recusada (${reason})`);
    this.name = 'AuthReturnError';
    this.reason = reason;
  }
}

/** Nenhum aplicativo do sistema atendeu o link (sem navegador, ou o `openURL` rejeitou). */
export class BrowserUnavailableError extends UnifokalError {
  readonly cause?: unknown;
  constructor(message = 'nao foi possivel abrir o navegador do sistema', cause?: unknown) {
    super(message);
    this.name = 'BrowserUnavailableError';
    this.cause = cause;
  }
}
