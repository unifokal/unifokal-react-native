// Ponte Objective-C do modulo Swift `UnifokalAttestation`. Declara os metodos para o
// React Native; a implementacao inteira mora no `UnifokalAttestation.swift`.
#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(UnifokalAttestation, NSObject)

RCT_EXTERN_METHOD(sha256File:(NSString *)uri resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(sha256Base64:(NSString *)text resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(appId:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(storedKeyId:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(generateAndAttestKey:(NSString *)clientDataHash resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(generateAssertion:(NSString *)keyId clientDataHash:(NSString *)clientDataHash resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(forgetKey:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)

@end
