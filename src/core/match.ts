// RECONHECER A VOLTA. O aplicativo recebe deep link de muita coisa (push, campanha, link de e-mail), e
// precisa dizer, sem ambiguidade, se ESTE link e a volta da verificacao.
//
// A volta chega EXATAMENTE como o integrador a declarou: o widget navega byte a byte para o destino
// guardado e nao acrescenta parametro nenhum. Entao reconhecer a volta e comparar com o que voce mesmo
// declarou, e nao "ler o desfecho da URL", que nao existe.
//
// A COMPARACAO E ESTRUTURAL. Prefixo de texto e a armadilha que a casa ja pagou uma vez: "comeca com
// `meuapp://kyc`" tambem casa com `meuapp://kyc.evil` em quem monta a string na mao. Aqui a normalizacao
// e a MESMA do backend (`_shared/returnUrl.ts`: minusculas SO no esquema, o resto intacto), e o
// veredito e igualdade, nunca continencia.
//
// CORRELACAO DE SESSAO E SUA. Como a volta nao carrega `sessionId` nem desfecho, quem precisa saber a QUAL
// verificacao a volta pertence poe o proprio identificador no destino que declarou
// (`meuapp://kyc/pronto?tx=pedido-42`) e le esse valor de volta com `returnParam`. E um dado seu, escrito
// por voce, e continua nao sendo prova de nada sobre o desfecho: quem conta e o webhook.
import { isSafeReturnUrl } from './returnUrl';

/**
 * Forma canonica de um destino de volta, ou `null` se ele nao serve como destino.
 *
 * Normaliza igual ao backend: minusculas SO no esquema, o resto byte a byte (num deep link o "host"
 * costuma ser a rota do aplicativo, e mexer na caixa dele mudaria o destino).
 */
export function canonicalReturnUrl(raw: unknown): string | null {
  if (!isSafeReturnUrl(raw)) return null;
  const value = String(raw).trim();
  const scheme = new URL(value).protocol.replace(/:$/, '').toLowerCase();
  return scheme + value.slice(scheme.length);
}

/**
 * `true` quando `incoming` (o deep link que o sistema entregou) e a volta do destino `declared` (o que
 * voce mandou em `return_url` na criacao da sessao).
 *
 * Falha fechado nos dois lados: destino que o widget nunca aceitaria nunca casa.
 */
export function isReturnFor(declared: unknown, incoming: unknown): boolean {
  const target = canonicalReturnUrl(declared);
  if (target === null) return false;
  return canonicalReturnUrl(incoming) === target;
}

/**
 * Le um parametro de query do destino de volta. Serve para o identificador de correlacao que VOCE pos la
 * (`?tx=pedido-42`), e para nada mais: a URL de volta nao carrega desfecho, score nem sessionId.
 *
 * Devolve `null` quando a URL nao serve como destino, quando o parametro nao existe, ou quando ele
 * aparece mais de uma vez (query duplicada e ambiguidade, e ambiguidade em correlacao vira o bug de
 * "creditei o pedido errado").
 */
export function returnParam(raw: unknown, name: string): string | null {
  if (canonicalReturnUrl(raw) === null || !name) return null;
  const params = new URL(String(raw).trim()).searchParams;
  const all = params.getAll(name);
  return all.length === 1 ? all[0] : null;
}
