# unifokal-react-native (SDK React Native)

SDK fino oficial da UNIFOKAL para React Native. Ele NAO reimplementa a verificacao: a captura continua no
widget web, que e o produto testado, com o detector de rosto rodando no aparelho. O que este pacote
entrega e o ciclo do aplicativo nativo, que era a peca que faltava.

| Chamada | O que faz |
| --- | --- |
| `new UnifokalVerification({ linking })` | Liga o SDK ao `Linking` do react-native (uma linha, sem dependencia) |
| `verification.start({ url, returnUrl, resolveOutcome? })` | Abre a verificacao (link hospedado ou `handoff_url`) e resolve quando o fluxo terminar |
| `openVerification({ linking, url, returnUrl, allowedOrigins? })` | O mesmo, numa chamada so |
| `verification.cancel()` | Encerra a espera quando o titular voltou sem terminar |
| `consumeInitialReturn(linking, returnUrl)` | Recolhe a volta do cold start (o sistema matou o aplicativo) |
| `parseWebViewMessage(event, { allowedOrigins })` | Le `unifokal:state` / `unifokal:done` no `onMessage` de uma WebView, conferindo a origem da pagina antes do conteudo |
| `parseHostEvent(data)` | So a sintaxe da mensagem, sem a origem. Prefira `parseWebViewMessage` |
| `isSafeReturnUrl(url)` / `returnUrlScheme(url)` | Confere o destino de volta e o esquema a registrar, antes de subir para a loja |
| `parseVerificationUrl(url, { allowedOrigins? })` | Confere a URL de ida (as tres formas) antes de tirar o titular do aplicativo |
| `parseHostedLink(url)` / `parseHandoffUrl(url)` | O mesmo, para uma forma so |
| `isReturnFor(declarado, recebido)` / `returnParam(url, nome)` | Reconhece a volta e le o SEU identificador de correlacao |

Nao existe metodo de criar sessao aqui, e a ausencia e o desenho: a sessao nasce no SEU backend, com a
sua chave secreta. O aplicativo so recebe a URL de ida. **Este SDK nunca ve a chave secreta.**

## Instalacao

```sh
npm install unifokal-react-native
cd ios && pod install   # so se for usar a captura atestada no iOS
```

Documentação da API: https://docs.unifokal.com

O modulo nativo da captura atestada (`UnifokalAttestation`) entra pelo autolinking do React Native: o
`react-native.config.cjs` do pacote aponta o Android para `native/android` e o iOS para o pod
`unifokal-react-native` (iOS 14.0 ou mais, o piso do App Attest). Nao ha passo manual no `MainApplication`
nem no `Podfile`. No Expo, use um development build (`npx expo prebuild`); o Expo Go nao carrega modulo
nativo de terceiro, e sem o modulo o SDK segue funcionando, so sem o selo de captura atestada.

Cada versao sai de um workflow do GitHub Actions com publicacao confiavel (OIDC), sem token de
longa vida, e o npm anexa o atestado de proveniencia que liga o pacote ao commit e ao workflow de
origem. Para conferir no seu projeto: `npm audit signatures`.

## As tres formas de URL de ida

| Forma | De onde vem | Observacao |
| --- | --- | --- |
| `https://unifokal.com/v#vlt_...` | `POST /verification-links` | **Recomendada.** Validade em horas, o token viaja no fragmento |
| `https://{widget}/h.html?t=ho_...&b=...` | `POST /v1/verification-sessions/self/handoff` | Uso unico, cinco minutos |
| `https://{widget}/h.html#t=ho_...&b=...` | a mesma rota, com os parametros no fragmento | Aceita desde a primeira versao publica |

O link hospedado so abre se a origem dele estiver em `allowedOrigins` (padrao `https://unifokal.com`).
No sandbox local, passe a origem do seu ambiente:

```ts
const verificacao = new UnifokalVerification({ linking: Linking, allowedOrigins: ['http://localhost:3000'] });
```

A `handoff_url` confere o `b` contra a propria origem, como a pagina do widget; se voce passar
`allowedOrigins`, ela tambem e conferida contra a lista. URL recusada rejeita `start()` com
`InvalidVerificationUrlError` (subclasse de `InvalidHandoffUrlError`) antes de o titular sair do
aplicativo.

## Como o ciclo funciona

1. **Seu backend** cria o link hospedado (`POST /verification-links`, com a chave secreta) mandando `return_url`.
   Quem preferir a sessao direta cria a sessao e cunha a `handoff_url`
   (`POST /v1/verification-sessions/self/handoff`, com o `client_secret` da sessao no
   `Authorization`; o id da sessao nunca vai no caminho).
2. **Seu aplicativo** abre a URL no navegador do sistema.
3. **O titular** faz a verificacao la (camera, documento, selfie) e o widget o traz de volta pelo
   `return_url` ao terminar, em QUALQUER desfecho, inclusive erro e expiracao.
4. **Seu aplicativo** pergunta ao SEU backend qual foi o desfecho.

O passo 4 nao e burocracia. **A volta nao carrega desfecho, score, `sessionId` nem nada da verificacao,
nem em query nem em fragmento.** Um redirecionamento no navegador do titular e forjavel por quem controla
o aparelho, entao quem conta o que aconteceu e o webhook assinado, no seu servidor. `state: 'returned'`
significa "ele terminou a interacao", e nunca "foi aprovado".

## Quickstart

```ts
import { Linking } from 'react-native';
import { UnifokalVerification } from 'unifokal-react-native';

const RETURN_URL = 'meubanco://kyc/pronto';                 // registre este esquema no aplicativo
const verificacao = new UnifokalVerification({ linking: Linking });

// o seu backend cria o link hospedado com a chave secreta e devolve so a URL
const url = await pedirLinkAoMeuBackend('pedido-42');

const r = await verificacao.start({
  url,
  returnUrl: RETURN_URL,                                    // o MESMO que o backend declarou
  resolveOutcome: () => perguntarDesfechoAoMeuBackend('pedido-42'),
});

if (r.state === 'returned') console.log(r.outcome);         // veio do SEU backend
if (r.state === 'dismissed') console.log('voltou sem terminar');
if (r.state === 'failed') console.log(r.error);
```

Num componente sao mais cinco linhas:

```tsx
const [ocupado, setOcupado] = useState(false);
const verificar = async () => {
  setOcupado(true);
  await iniciarVerificacao('pedido-42');
  setOcupado(false);
};
return <Button title="Verificar identidade" onPress={verificar} disabled={ocupado} />;
```

O exemplo completo, que compila por `tsc` (`npm run typecheck:example`), esta em `example/App.ts`.

## Registro do deep link (o unico trabalho nativo)

O esquema que voce declarar em `return_url` precisa estar registrado, ou o titular termina e nao volta.
Confira com `returnUrlScheme(RETURN_URL)` e compare com os dois arquivos:

**iOS**, `Info.plist`:

```xml
<key>CFBundleURLTypes</key>
<array><dict>
  <key>CFBundleURLName</key><string>br.com.meubanco</string>
  <key>CFBundleURLSchemes</key><array><string>meubanco</string></array>
</dict></array>
```

**Android**, `AndroidManifest.xml` (a `MainActivity` precisa de `android:launchMode="singleTask"`):

```xml
<intent-filter>
  <action android:name="android.intent.action.VIEW" />
  <category android:name="android.intent.category.DEFAULT" />
  <category android:name="android.intent.category.BROWSABLE" />
  <data android:scheme="meubanco" />
</intent-filter>
```

**Prefira Universal Link / App Link a esquema proprio quando puder.** A Apple diz que "if multiple apps
register the same scheme, the app the system targets is undefined", e no Android o esquema proprio fica
sujeito ao dialogo de desambiguacao: outro aplicativo pode reivindicar `meubanco://` e receber a sua
volta. O `return_url` aceita `https:` justamente para isso, e ai o vinculo com o seu dominio e provado por
`apple-app-site-association` e `assetlinks.json`. O que um sequestro de esquema consegue roubar aqui e
pouco (a volta nao carrega nada), mas ele consegue fazer o seu aplicativo achar que o titular desistiu.

## Por que o navegador do sistema, e nao um browser dentro do aplicativo

Porque o browser in-app do iOS **nao serve para camera**, e sem camera nao ha verificacao.

- `SFSafariViewController` tem falha de `getUserMedia` reconhecida e ABERTA no WebKit
  ([bug 255770](https://bugs.webkit.org/show_bug.cgi?id=255770), marcado P1, reproduzido em iOS 15 e 16).
  E a falha e intermitente, que e o pior modo possivel num fluxo de KYC.
- Pior ainda, a propria Apple documenta que "interactions with the web interface aren't visible to your
  app" ([SFSafariViewController](https://developer.apple.com/documentation/safariservices/sfsafariviewcontroller)):
  quando a camera falha la, o seu aplicativo nao fica sabendo. Abandono silencioso, sem log.
- `ASWebAuthenticationSession` (o que o `expo-web-browser` usa em `openAuthSessionAsync`) e construido
  para autenticacao, e nao ha fonte, nem a favor nem contra, sobre camera dentro dele. Nao apostamos
  fluxo de verificacao em suposicao.
- `Linking.openURL` entrega ao navegador do sistema, que a
  [doc do RN](https://reactnative.dev/docs/linking) descreve como "open the given url with any of the
  installed apps". Safari e Chrome completos, camera garantida, **zero permissao no seu manifesto** (quem
  pede camera ao titular e o navegador, nao voce). Isso tambem encolhe a sua Data safety do Google Play e
  a purpose string da App Store.

O preco do navegador externo e nao ter sinal de cancelamento: se o titular fechar a aba, nenhum evento
chega. Por isso existe o `cancel()`, que voce chama do `AppState` ao voltar ao primeiro plano.

No Android, Custom Tabs seria melhor que o navegador externo (mesmo motor, mesma permissao, sem trocar de
aplicativo). Como `linking` e uma PORTA injetada, quem quiser pode passar um adaptador de Custom Tabs
(por exemplo sobre `expo-web-browser`, MIT, ativo) sem que este pacote ganhe dependencia. A porta pede
tres metodos: `openURL`, `addEventListener('url', ...)` e `getInitialURL`.

## Alternativa: a verificacao dentro de uma WebView

Se o requisito for o titular nao sair do aplicativo, use `react-native-webview` apontando para a
`handoff_url`. **Nenhum JavaScript injetado e necessario:** o widget procura
`window.ReactNativeWebView.postMessage` sozinho e publica cada transicao. Do seu lado:

```tsx
<WebView
  source={{ uri: handoffUrl }}
  allowsInlineMediaPlayback                       // iOS: sem isto o video abre em tela cheia
  mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"  // iOS 15+
  onMessage={(e) => {
    const evento = parseWebViewMessage(e, { allowedOrigins: handoffUrl });
    if (evento?.event === 'unifokal:done') fecharWebView();
  }}
/>
```

O `onMessage` recebe o `postMessage` de QUALQUER pagina carregada na WebView, inclusive uma de terceiro
para onde o titular navegou, e a sintaxe certa nao prova quem mandou. Por isso `parseWebViewMessage`
confere primeiro a origem da pagina que estava carregada (`e.nativeEvent.url`) contra `allowedOrigins`
e so depois le o conteudo. Passe a propria URL que voce carregou (dela so a origem e usada); sem a opcao,
vale `https://unifokal.com`, a origem do link hospedado. URL ausente, sem `https` ou de outra origem
devolve `null`.

O custo e configuracao NATIVA de camera, e ela falha em silencio quando esquecida:

| Sistema | O que ligar | Se esquecer |
| --- | --- | --- |
| iOS | `NSCameraUsageDescription` no Info.plist | o sistema ENCERRA o aplicativo ao tocar a camera |
| iOS | `allowsInlineMediaPlayback` | o video abre em tela cheia e a moldura do widget some |
| iOS | `mediaCapturePermissionGrantType` (iOS 15+) | o titular e perguntado a cada frame |
| Android | `android.permission.CAMERA` no manifesto MAIS pedido em runtime | negada |
| Android | `WebChromeClient.onPermissionRequest` com `RESOURCE_VIDEO_CAPTURE` | a implementacao base NEGA, e o `getUserMedia` rejeita com `NotAllowedError` |
| Android | `setDomStorageEnabled(true)` | sem `sessionStorage`, o reload perde o claim do handoff |

Duas travas que nao dependem de configuracao: `getUserMedia` so existe no WKWebView a partir do
**iOS 14.3**, e a pagina precisa ser servida de origem `https` de verdade (esquema proprio e
`file://` nao conseguem camera, e a nossa allowlist de origem tambem os recusa).

Uma nota de politica de loja: se voce conceder camera automaticamente com
`mediaCapturePermissionGrantType="grant"`, isso e "share privacy permissions to software offered in your
app" sem consentimento por instancia, que a
[regra 4.7.3 da App Store](https://developer.apple.com/app-store/review/guidelines/) trata. Prefira
`grantIfSameHostElsePrompt` com um consentimento explicito na tela nativa antes de abrir a WebView.

## Correlacao: como saber de QUAL verificacao e a volta

A volta nao carrega `sessionId`. Ponha o SEU identificador no destino que voce declara, e leia de volta:

```ts
const RETURN_URL = `meubanco://kyc/pronto?tx=${pedido}`;
// ...
const pedidoDeVolta = returnParam(r.returnedUrl, 'tx');
```

Continua nao sendo prova de nada sobre o desfecho: e um dado que voce mesmo escreveu.

## Erros

`UnifokalError` e a base. `InvalidVerificationUrlError` (a URL de ida nao abriria a verificacao, ou o host
nao esta em `allowedOrigins`; e subclasse de `InvalidHandoffUrlError`),
`InvalidReturnUrlError` (o destino nao passa na regra) e `VerificationInProgressError` sao defeitos de
INTEGRACAO: `start()` rejeita antes de tirar o titular do aplicativo, entao eles aparecem no seu teste.
`BrowserUnavailableError` (com `cause`) e a unica falha de ambiente, e ela nao rejeita a promessa: volta
como `state: 'failed'`. Desistencia do titular NUNCA e erro, e sim `state: 'dismissed'`.

## O que exige aparelho fisico (nao provado aqui)

O que da para provar sem aparelho esta provado: montagem e leitura de URL, reconhecimento da volta,
maquina de estados, e o contrato contra o codigo real do widget. O que segue depende de iPhone e Android
de verdade, com o stack de pe, e fica declarado em vez de presumido:

1. A camera abrindo no Safari e no Chrome pelo link hospedado e pela `handoff_url`, com selfie auto-capturada.
2. A volta pelo deep link chegando no aplicativo nos dois sistemas, com aplicativo vivo e com cold start.
3. O caminho da WebView com a configuracao nativa da tabela acima.
4. `getUserMedia` dentro de Chrome Custom Tabs (a doc do Chrome sustenta que sim, mas nao cita camera).
5. A captura atestada (secao abaixo) com o Play Integrity num Android certificado (respostas de teste do Play Console)
   e com o App Attest num iPhone (o simulador nao tem App Attest).

## Captura atestada pelo aparelho

Quando o seu aplicativo captura a selfie e os quadros com a camera dele, `attestCapture` prova ao servidor que as
midias sairam de um aplicativo genuino num aparelho integro, depois de um nonce do servidor: Play Integrity no
Android, App Attest no iOS. O servidor confere o token no Google ou a cadeia da Apple e amarra a prova ao SHA-256 de
cada arquivo. A resposta e so `verified` ou `rejected`, e nao aprova nada: o desfecho continua vindo do webhook.

Antes, cadastre o aplicativo no painel (`PUT /v1/dashboard/capture-attestation/apps`): no Android, o pacote e o
SHA-256 do certificado de assinatura do Play; no iOS, o App ID `TEAMID.bundle`.

```ts
import { NativeModules, Platform } from 'react-native';
import { attestCapture, nativeAttestationPort, NATIVE_ATTESTATION_MODULE, CaptureAttestationError } from 'unifokal-react-native';

// Recusa com `native_module_missing` se o modulo nao foi linkado (Expo Go, pod nao instalado).
const native = nativeAttestationPort(NativeModules[NATIVE_ATTESTATION_MODULE], Platform.OS);

// depois de subir cada arquivo pela sessao (POST /v1/uploads com o cs_)
const r = await attestCapture({ apiBaseUrl, sessionId, clientSecret, mediaUris: [selfieUri, ...quadros], native });
```

O codigo nativo esta em `native/android` (Kotlin, `com.google.android.play:integrity:1.6.0`) e `native/ios` (Swift,
DeviceCheck). No iOS, ponha no Info.plist a chave `UnifokalAppIdPrefix` com `$(AppIdentifierPrefix)` e ligue o
entitlement do App Attest (`com.apple.developer.devicecheck.appattest-environment`: `development` no desenvolvimento,
`production` na loja). No Android, o aplicativo precisa estar no Google Play (a Play Integrity API confere a
instalacao pela loja); o servidor recebe o numero do projeto Cloud e o devolve no desafio, o aplicativo nao configura
nada.

| Erro (`CaptureAttestationError.code`) | O que significa |
| --- | --- |
| `native_module_missing` | o modulo nativo nao esta linkado; a verificacao segue sem o selo |
| `platform_unsupported` | fora de Android e iOS |
| `android_not_configured` | a conta ainda nao tem o Play Integrity ligado no servidor |
| `key_rejected` | o servidor recusou a chave do App Attest (a proxima captura gera outra) |
| `http_<status>` | a API respondeu fora de 2xx |


## Login dos seus usuarios (0.4.0)

O login abre o link hospedado no NAVEGADOR DO SISTEMA (RFC 8252, BCP 212, 8.12: nada de WebView para autenticar) e
volta por um endereco https reivindicado, Universal Link no iOS ou App Link no Android (RFC 8252 7.2). O PKCE nasce no
aplicativo; a chave secreta continua so no seu backend.

| Chamada | O que faz |
| --- | --- |
| `createPkce({ random? })` / `createState({ random? })` | Verificador de 32 bytes e desafio S256; `state` de 32 bytes. Usa `crypto.getRandomValues` (no Hermes, instale um polyfill) e NUNCA cai para `Math.random` |
| `new UnifokalSignIn({ linking }).start({ url, returnUrl, state })` | Abre o link e resolve com o `code` da volta que casa com o destino e com o `state` |
| `openSignIn({ linking, url, returnUrl, state })` | O mesmo, numa chamada so |
| `consumeInitialSignInReturn(linking, returnUrl, state)` | A volta do cold start |
| `isSafeAuthReturnUrl(url)` / `isAuthReturnFor(declarado, recebido)` / `parseAuthReturn(url, state)` | As regras soltas |

```ts
const pkce = createPkce();
const state = createState();
// 1. mande pkce.codeChallenge e state ao SEU backend; ele cria a sessao com o bloco auth e devolve o link hospedado
const result = await openSignIn({ linking: Linking, url, returnUrl: 'https://app.suaempresa.com/auth/callback', state });
if (result.state === 'returned' && result.code) {
  // 2. mande result.code e pkce.codeVerifier ao SEU backend, que chama auth.exchangeCode com a chave secreta
}
```

A volta so vale em https sem fragmento, igual ao endereco registrado no painel; o `code` vem com o `state` e um `state`
diferente do gerado e recusado com `AuthReturnError` (RFC 6749 10.12), sem entregar o codigo.
