# Pod do modulo nativo da captura atestada (App Attest). O CocoaPods do aplicativo o acha pelo autolinking do React
# Native (react-native.config.cjs aponta para este arquivo). Versao, licenca e pagina vem do package.json, entao a tag
# rn-v publica o pod e o pacote npm com a mesma versao.
#
# iOS 14.0 e o piso do DCAppAttestService (developer.apple.com/documentation/devicecheck/dcappattestservice).
# `install_modules_dependencies` e o ajudante oficial do React Native para modulo de biblioteca (react_native_pods.rb,
# RN 0.71 ou mais); em versao anterior o pod depende so do React-Core.
require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

Pod::Spec.new do |s|
  s.name         = "unifokal-react-native"
  s.version      = package["version"]
  s.summary      = "Captura atestada da UNIFOKAL no iOS (App Attest)."
  s.homepage     = package["homepage"]
  s.license      = { :type => package["license"], :file => "LICENSE" }
  s.author       = "UNIFOKAL"
  s.platforms    = { :ios => "14.0" }
  s.source       = { :git => "https://github.com/idsaas-com-br/unifokal-react-native.git", :tag => "v#{s.version}" }
  s.source_files = "native/ios/**/*.{h,m,mm,swift}"
  s.frameworks   = "DeviceCheck", "CryptoKit", "Security"
  s.swift_version = "5.9"

  if respond_to?(:install_modules_dependencies, true)
    install_modules_dependencies(s)
  else
    s.dependency "React-Core"
  end
end
