// Ponte nativa iOS da captura atestada. App Attest pelo `DCAppAttestService`, como a doc
// oficial (developer.apple.com/documentation/devicecheck, "Establishing your app's integrity", lida em 2026-11-05):
// a chave nasce no Secure Enclave (`generateKey`), e atestada UMA vez sobre SHA-256(nonce do servidor) (`attestKey`) e
// depois assina cada captura (`generateAssertion`) sobre o SHA-256 do `clientData` canonico. O servidor verifica tudo
// contra a raiz da Apple; nada e decidido aqui.
//
// O App ID e `<AppIdentifierPrefix><bundle id>`: o aplicativo poe no Info.plist a chave `UnifokalAppIdPrefix` com o
// valor `$(AppIdentifierPrefix)` (o prefixo da equipe, com o ponto final). Entitlement:
// `com.apple.developer.devicecheck.appattest-environment` (`development` no desenvolvimento, `production` na loja).
// Prova em aparelho real: iPhone com o ambiente de desenvolvimento do App Attest (o simulador nao tem App Attest).
import CryptoKit
import React
import DeviceCheck
import Foundation
import Security

@objc(UnifokalAttestation)
final class UnifokalAttestation: NSObject {
  private static let keychainService = "com.unifokal.attestation"
  private static let keychainAccount = "app_attest_key_id"

  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc(sha256File:resolver:rejecter:)
  func sha256File(_ uri: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard let url = URL(string: uri), let handle = try? FileHandle(forReadingFrom: url) else {
      reject("file_unreadable", "file_unreadable", nil)
      return
    }
    defer { try? handle.close() }
    var hasher = SHA256()
    while true {
      let chunk = handle.readData(ofLength: 64 * 1024)
      if chunk.isEmpty { break }
      hasher.update(data: chunk)
    }
    resolve(hasher.finalize().map { String(format: "%02x", $0) }.joined())
  }

  @objc(sha256Base64:resolver:rejecter:)
  func sha256Base64(_ text: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter _: @escaping RCTPromiseRejectBlock) {
    resolve(Data(SHA256.hash(data: Data(text.utf8))).base64EncodedString())
  }

  @objc(appId:rejecter:)
  func appId(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard let prefix = Bundle.main.object(forInfoDictionaryKey: "UnifokalAppIdPrefix") as? String,
          let bundle = Bundle.main.bundleIdentifier, !prefix.isEmpty else {
      reject("app_id_missing", "app_id_missing", nil)
      return
    }
    resolve(prefix.hasSuffix(".") ? prefix + bundle : prefix + "." + bundle)
  }

  @objc(storedKeyId:rejecter:)
  func storedKeyId(_ resolve: @escaping RCTPromiseResolveBlock, rejecter _: @escaping RCTPromiseRejectBlock) {
    resolve(Self.readKeyId())
  }

  @objc(generateAndAttestKey:resolver:rejecter:)
  func generateAndAttestKey(_ clientDataHashB64: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let service = DCAppAttestService.shared
    guard service.isSupported else {
      reject("app_attest_unsupported", "app_attest_unsupported", nil)
      return
    }
    guard let hash = Data(base64Encoded: clientDataHashB64), hash.count == 32 else {
      reject("client_data_invalid", "client_data_invalid", nil)
      return
    }
    service.generateKey { keyId, error in
      guard let keyId = keyId, error == nil else {
        reject("app_attest_unavailable", "app_attest_unavailable", error)
        return
      }
      service.attestKey(keyId, clientDataHash: hash) { attestation, error in
        guard let attestation = attestation, error == nil else {
          reject("app_attest_unavailable", "app_attest_unavailable", error)
          return
        }
        Self.writeKeyId(keyId)
        resolve(["keyId": keyId, "attestationObject": attestation.base64EncodedString()])
      }
    }
  }

  @objc(generateAssertion:clientDataHash:resolver:rejecter:)
  func generateAssertion(_ keyId: String, clientDataHash clientDataHashB64: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard let hash = Data(base64Encoded: clientDataHashB64), hash.count == 32 else {
      reject("client_data_invalid", "client_data_invalid", nil)
      return
    }
    DCAppAttestService.shared.generateAssertion(keyId, clientDataHash: hash) { assertion, error in
      if let error = error as? DCError, error.code == .invalidKey {
        Self.deleteKeyId() // chave invalidada (aparelho restaurado, app reinstalado): a proxima captura atesta outra
      }
      guard let assertion = assertion, error == nil else {
        reject("app_attest_unavailable", "app_attest_unavailable", error)
        return
      }
      resolve(assertion.base64EncodedString())
    }
  }

  @objc(forgetKey:rejecter:)
  func forgetKey(_ resolve: @escaping RCTPromiseResolveBlock, rejecter _: @escaping RCTPromiseRejectBlock) {
    Self.deleteKeyId()
    resolve(nil)
  }

  // Keychain: so este aparelho, depois do primeiro desbloqueio (a chave do Secure Enclave nao migra de aparelho).
  private static func baseQuery() -> [String: Any] {
    [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: keychainService, kSecAttrAccount as String: keychainAccount]
  }

  private static func readKeyId() -> String? {
    var q = baseQuery()
    q[kSecReturnData as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var out: AnyObject?
    guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
    return String(data: data, encoding: .utf8)
  }

  private static func writeKeyId(_ keyId: String) {
    deleteKeyId()
    var q = baseQuery()
    q[kSecValueData as String] = Data(keyId.utf8)
    q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    SecItemAdd(q as CFDictionary, nil)
  }

  private static func deleteKeyId() {
    SecItemDelete(baseQuery() as CFDictionary)
  }
}
