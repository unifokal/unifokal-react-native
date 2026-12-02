# Historico de versoes do unifokal-react-native

Todas as mudancas que alteram o que o pacote entrega ficam registradas aqui. O pacote segue o
Versionamento Semantico 2.0.0 (https://semver.org/lang/pt-BR/): enquanto a versao maior for 0, uma versao
menor nova pode trazer mudanca incompativel, e ela fica escrita na entrada da versao.

A secao "Nao publicado" junta o que entra na proxima versao. Na hora de publicar, `sdk-version` move a secao
para a versao nova, com a data, e a tag da versao dispara a publicacao.

## Nao publicado

## 0.8.1 - 2026-12-02

- Atualizacao do pacote, sem mudanca na API publica.

## 0.8.0 - 2026-11-30

- Autolinking do modulo nativo da captura atestada: `react-native.config.cjs` e o pod
  `unifokal-react-native` ligam o `UnifokalAttestation` no `npm install` mais `pod install`, sem passo manual.
- `nativeAttestationPort(NativeModules.UnifokalAttestation, Platform.OS)` monta a porta nativa e recusa com
  `native_module_missing` quando o modulo nao foi linkado.
- Node suportado nas ferramentas de build: 22, 24 e 26 (`engines.node >=22`), cada um com a suite rodando. O Node 20
  saiu de suporte em 2026-04-30 (calendario oficial do Node.js) e deixa de ser aceito.

## 0.7.0 - 2026-11-16

- Primeira versao publicada no registro, com publicacao confiavel e atestado de proveniencia.
- Captura atestada pelo aparelho (`attestCapture`): Play Integrity no Android e App Attest no iOS.

## 0.6.0 - 2026-11-15

- Versao alinhada com os SDKs de servidor (contas de destino do pagamento por biometria).

## 0.4.0 - 2026-10-30

- Login dos seus usuarios pelo navegador do sistema, com PKCE e volta por link https reivindicado.

## 0.3.0 - 2026-10-18

- Abertura da verificacao no navegador do sistema, reconhecimento da volta pelo deep link e canal da WebView.
