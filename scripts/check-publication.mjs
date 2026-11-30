#!/usr/bin/env node
// Conferencias de publicacao dos pacotes npm, usadas pelo workflow de publicacao e pelo ensaio local.
//
//   node check-publication.mjs version <versao-esperada> <package.json>
//     a versao da tag e a do manifesto sao a mesma.
//   node check-publication.mjs pack <saida-de-npm-pack--dry-run--json>
//     le o formato do npm 12 (o npm da casa); o tarball leva SO dist/, README.md, LICENSE, CHANGELOG.md e package.json, e leva os pontos de entrada. O pacote
//     React Native leva tambem o modulo nativo (Kotlin, Swift, Objective-C e o build.gradle), o podspec e o
//     react-native.config.cjs do autolinking, e reprova se faltar algum deles ou se entrar lixo de build nativo.
//   node check-publication.mjs changelog <versao> <CHANGELOG.md>
//     o historico tem a entrada `## <versao> - AAAA-MM-DD` da versao publicada.
//
// Sai 0 quando confere e 1 com o motivo quando nao confere. Sem dependencia.
import { readFileSync } from 'node:fs';

function failure(msg) {
  console.error(`conferir-publicacao: ${msg}`);
  process.exit(1);
}

const [mode, a, b] = process.argv.slice(2);

if (mode === 'version') {
  if (!a || !b) failure('uso: version <versao-esperada> <package.json>');
  const version = JSON.parse(readFileSync(b, 'utf8')).version;
  if (version !== a) failure(`a tag pede ${a} e o manifesto diz ${version}`);
  console.log(`versao ${version} confere`);
} else if (mode === 'pack') {
  if (!a) failure('uso: pack <arquivo-json-do-npm-pack>');
  const output = JSON.parse(readFileSync(a, 'utf8'));
  // O npm da casa e um so (o `node_modules/npm` do lock de
  // .github/tools/sdk-publish), entao o formato lido e um so: o do npm 12, um objeto com UMA chave, o nome do
  // pacote, e o resumo dele como valor (fixture real em sdk/scripts/fixtures/npm12-pack-*.json). O array do npm
  // 11 e recusado com o motivo: ele so aparece se o pack rodou com outro npm que nao o da casa.
  if (Array.isArray(output)) failure('saida no formato do npm 11 (array): o pack tem de rodar com o npm 12 da casa (lock de .github/tools/sdk-publish)');
  if (output === null || typeof output !== 'object') failure('saida do npm pack nao e um objeto JSON');
  const names = Object.keys(output);
  if (names.length !== 1) failure(`a saida do npm pack tem de descrever um pacote, descreve ${names.length}`);
  const packed = output[names[0]];
  if (!packed || packed.name !== names[0]) failure(`a chave ${names[0]} nao bate com o nome do pacote (${packed && packed.name})`);
  if (!Array.isArray(packed.files) || packed.files.some((f) => !f || typeof f.path !== 'string')) failure('a saida do npm pack nao lista os arquivos');
  const files = packed.files.map((f) => f.path).sort();
  const reactNative = packed.name === 'unifokal-react-native';
  const NATIVE_REQUIRED = [
    'native/android/build.gradle',
    'native/android/src/main/java/com/unifokal/attestation/UnifokalAttestationModule.kt',
    'native/android/src/main/java/com/unifokal/attestation/UnifokalAttestationPackage.kt',
    'native/ios/UnifokalAttestation.m',
    'native/ios/UnifokalAttestation.swift',
    'react-native.config.cjs',
    'unifokal-react-native.podspec',
  ];
  const nativeSource = (p) =>
    p === 'native/android/build.gradle' ||
    /^native\/android\/src\/main\/java\/[\w/]+\.(kt|java)$/.test(p) ||
    /^native\/ios\/\w+\.(swift|m|mm|h)$/.test(p) ||
    p === 'react-native.config.cjs' ||
    p === 'unifokal-react-native.podspec';
  const allowed = (p) =>
    p === 'package.json' || p === 'README.md' || p === 'LICENSE' || p === 'CHANGELOG.md' || p.startsWith('dist/') || (reactNative && nativeSource(p));
  const outside = files.filter((p) => !allowed(p));
  if (outside.length > 0) failure(`arquivo fora do que o pacote publica no tarball: ${outside.join(', ')}`);
  const testFiles = files.filter((p) => /\.test\./.test(p));
  if (testFiles.length > 0) failure(`teste dentro do tarball: ${testFiles.join(', ')}`);
  const required = ['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md', 'dist/index.js', 'dist/index.d.ts', 'dist/cjs/index.cjs'];
  if (reactNative) required.push(...NATIVE_REQUIRED);
  for (const requiredEntry of required) {
    if (!files.includes(requiredEntry)) failure(`falta ${requiredEntry} no tarball`);
  }
  console.log(`${packed.name}@${packed.version}: ${files.length} arquivos, ${packed.size} bytes empacotado, so o que o pacote publica`);
} else if (mode === 'changelog') {
  if (!a || !b) failure('uso: changelog <versao> <CHANGELOG.md>');
  const escaped = a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const entry = new RegExp(`^## ${escaped} - \\d{4}-\\d{2}-\\d{2}$`, 'm');
  if (!entry.test(readFileSync(b, 'utf8'))) failure(`${b} nao tem a entrada "## ${a} - AAAA-MM-DD"`);
  console.log(`historico com a entrada da versao ${a}`);
} else {
  failure('modo desconhecido (use version, pack ou changelog)');
}
