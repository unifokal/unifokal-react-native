// Destino de VOLTA do titular (`return_url`), a metade do APLICATIVO.
//
// O integrador declara o destino na criacao da sessao (rota da chave secreta, no backend DELE) e o backend ja o
// validou la. O widget revalida antes de navegar. Esta e a TERCEIRA leitura da mesma regra, e existe
// por um motivo proprio:
// o aplicativo precisa saber, ANTES de abrir o navegador, se o destino que ele mandou registrar no
// esquema do app e um destino que o widget vai de fato aceitar. Sem isso o titular sai do app, termina a
// verificacao e fica preso no navegador, que e exatamente o defeito que o `return_url` existe para matar.
//
// A REGRA E ESTRUTURAL, NUNCA POR PREFIXO DE TEXTO. `encodeURIComponent` nao escapa "." nem "..", entao
// "comeca com https://meu.app" tambem casa com `https://meu.app.evil.tld`. Tudo passa por `new URL` e o
// veredito sai de `protocol` e `host`.
//
// O QUE ESTA URL NAO CARREGA: nada da verificacao. Sem desfecho, sem score, sem sessionId, nem em query
// nem em fragmento. O widget navega para o destino DECLARADO, byte a byte, e nao acrescenta parametro
// nenhum. Quem conta o que aconteceu e o WEBHOOK, no backend do integrador: uma volta de browser e
// forjavel por quem controla o aparelho.
//
// PORTAO DE PARIDADE: o teste de contrato carrega a regra REAL do widget e compara os dois vereditos
// sobre um corpus hostil, e confere a lista de esquemas contra o fonte do widget. Duas copias de uma
// regra so sao seguras com um portao que falhe quando elas divergirem.

/** Teto de tamanho (o mesmo da API e do widget; conferido contra o openapi.json). */
export const RETURN_URL_MAX = 2048;

/**
 * Esquemas que o NAVEGADOR interpreta sozinho, em vez de entregar ao sistema operacional. E o conjunto
 * oposto do que se quer permitir, e e ele que da para enumerar: um deep link e uma string que o
 * aplicativo do cliente inventa (`meubanco://kyc/pronto`) e nao existe lista de valores possiveis.
 * `javascript:` executa na origem da pagina do widget, `data:` e `blob:` carregam conteudo forjado com a
 * nossa aparencia, `file:` le o disco. `http` esta na lista por politica: a volta depois de uma
 * verificacao de identidade nao desce para texto claro.
 */
export const BROWSER_SCHEMES: readonly string[] = [
  'javascript',
  'data',
  'vbscript',
  'blob',
  'file',
  'filesystem',
  'about',
  'view-source',
  'http',
  'ftp',
  'ws',
  'wss',
  'mailto',
  'tel',
  'sms',
  'jar',
  // `intent:` e `android-app:` nao abrem UM aplicativo: abrem QUALQUER componente que o link descrever,
  // com extras. Deep link de app e o esquema PROPRIO do app; o coringa fica de fora.
  'intent',
  'android-app',
  'chrome',
  'chrome-extension',
  'moz-extension',
  'ms-browser-extension',
  'resource',
  'content',
];

/** Grammar de esquema do RFC 3986, com piso de 2 caracteres (um `x:` nao e deep link de nada). */
export const SCHEME_GRAMMAR = /^[a-z][a-z0-9+.-]{1,31}$/;

/**
 * `true` so quando o widget vai aceitar navegar o titular para `raw`.
 *
 * Falha FECHADO em tudo que nao entender. Um `false` aqui significa "o titular termina a verificacao e
 * fica na tela de desfecho do navegador, sem voltar para o app": use antes de criar a sessao, para o
 * defeito aparecer no seu teste e nao no aparelho do titular.
 */
export function isSafeReturnUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const value = raw.trim();
  if (!value || value.length > RETURN_URL_MAX) return false;
  // Caractere de controle ou espaco: o parser do WHATWG remove tab/CR/LF do MEIO da URL em silencio,
  // entao `java<LF>script:alert(1)` viraria `javascript:alert(1)` DEPOIS de uma checagem feita sobre o
  // resultado do parse. Recusar o byte e mais barato que raciocinar sobre quem normaliza o que.
  // eslint-disable-next-line no-control-regex -- a classe de controle E o assunto
  if (/[\u0000-\u0020\u007f]/.test(value)) return false;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false; // relativa, sem esquema, lixo, nao da para provar o destino
  }
  const scheme = url.protocol.replace(/:$/, '').toLowerCase();
  if (!SCHEME_GRAMMAR.test(scheme)) return false;
  if (BROWSER_SCHEMES.indexOf(scheme) !== -1) return false;
  // Credencial embutida mascara o host real para o olho humano (`https://banco.com@evil.tld`).
  if (url.username !== '' || url.password !== '') return false;
  // Forma com AUTORIDADE obrigatoria: e o que separa um DESTINO de um payload (`javascript:...`,
  // `data:text/html,...` sao esquemas sem autoridade). Segunda tranca da familia inteira deles.
  if (value.slice(scheme.length + 1).indexOf('//') !== 0) return false;
  return url.host !== '';
}

/**
 * O esquema que o aplicativo precisa REGISTRAR para receber a volta (`meubanco` em
 * `meubanco://kyc/pronto`), ou `null` se a URL nao serve como destino de volta.
 *
 * Serve para o integrador conferir de uma vez que o `CFBundleURLSchemes` do Info.plist (iOS) e o
 * `<data android:scheme>` do intent-filter (Android) falam do mesmo esquema que ele mandou para a API.
 * Um destino `https:` devolve `https`, e ai o registro nao e esquema proprio e sim Universal Link ou
 * App Link, que exige arquivo publicado no dominio.
 */
export function returnUrlScheme(raw: unknown): string | null {
  if (!isSafeReturnUrl(raw)) return null;
  return new URL(String(raw).trim()).protocol.replace(/:$/, '').toLowerCase();
}
