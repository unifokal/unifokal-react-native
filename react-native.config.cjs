// Autolinking do React Native (doc oficial do @react-native-community/cli, "dependencies"): o codigo nativo da captura
// atestada mora em `native/`, fora das pastas padrao `android/` e `ios/`, entao este arquivo diz onde ele esta. Com
// isso `npm install unifokal-react-native` mais `pod install` liga o modulo `UnifokalAttestation` sem passo manual.
// Extensao `.cjs` porque o pacote e `"type": "module"`: o CLI procura `react-native.config.{js,cjs,ts,mjs}`, e o
// carregador sincrono dele so le CommonJS (packages/cli-config/src/readConfigFromDisk.ts, `searchPlacesForCJS`).
module.exports = {
  dependency: {
    platforms: {
      android: {
        sourceDir: './native/android',
        packageImportPath: 'import com.unifokal.attestation.UnifokalAttestationPackage;',
        packageInstance: 'new UnifokalAttestationPackage()',
      },
      ios: {
        podspecPath: './unifokal-react-native.podspec',
      },
    },
  },
};
