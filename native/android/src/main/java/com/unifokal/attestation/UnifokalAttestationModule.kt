// Ponte nativa Android da captura atestada. Play Integrity, REQUISICAO PADRAO, como a
// doc oficial (developer.android.com/google/play/integrity/standard, lida em 2026-11-05): o provedor e preparado com o
// numero do projeto Cloud (o da UNIFOKAL, provedor de SDK no Play SDK Console, que o servidor devolve no desafio) e cada
// token sai sobre o `requestHash` (o SHA-256 do `clientData` canonico em base64url, 43 caracteres, abaixo do teto de
// 500 bytes). O token vai cru ao servidor, que o decodifica no Google; nada e decidido aqui.
//
// Dependencia: `implementation 'com.google.android.play:integrity:1.6.0'` (Maven do Google, doc oficial `setup`).
// Prova em aparelho real: Play Console, "Play Integrity API tests" (respostas de teste por conta de licenca).
package com.unifokal.attestation

import android.net.Uri
import android.util.Base64
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.StandardIntegrityException
import com.google.android.play.core.integrity.StandardIntegrityManager
import com.google.android.play.core.integrity.StandardIntegrityManager.PrepareIntegrityTokenRequest
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenProvider
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenRequest
import com.google.android.play.core.integrity.model.StandardIntegrityErrorCode
import java.security.MessageDigest

class UnifokalAttestationModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    private val manager: StandardIntegrityManager by lazy { IntegrityManagerFactory.createStandard(ctx.applicationContext) }

    @Volatile private var provider: StandardIntegrityTokenProvider? = null
    @Volatile private var providerProject: Long = 0L

    override fun getName(): String = "UnifokalAttestation"

    /** SHA-256 (hex minusculo) do arquivo, lido em blocos de 64 KB: os bytes nunca atravessam a ponte. */
    @ReactMethod
    fun sha256File(uri: String, promise: Promise) {
        try {
            val digest = MessageDigest.getInstance("SHA-256")
            val input = ctx.contentResolver.openInputStream(Uri.parse(uri))
                ?: return promise.reject("file_unreadable", "file_unreadable")
            input.use { stream ->
                val buf = ByteArray(64 * 1024)
                while (true) {
                    val n = stream.read(buf)
                    if (n < 0) break
                    digest.update(buf, 0, n)
                }
            }
            promise.resolve(digest.digest().joinToString("") { "%02x".format(it) })
        } catch (e: Exception) {
            promise.reject("file_unreadable", "file_unreadable", e)
        }
    }

    /** SHA-256 (base64 padrao, sem quebra de linha) dos bytes UTF-8 do texto. */
    @ReactMethod
    fun sha256Base64(text: String, promise: Promise) {
        val d = MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
        promise.resolve(Base64.encodeToString(d, Base64.NO_WRAP))
    }

    @ReactMethod
    fun packageName(promise: Promise) {
        promise.resolve(ctx.packageName)
    }

    /**
     * Token da requisicao padrao sobre o `requestHash`. Prepara o provedor na primeira vez (ou quando o projeto muda) e,
     * se o provedor expirou (`INTEGRITY_TOKEN_PROVIDER_INVALID`, como a doc manda tratar), prepara de novo UMA vez.
     */
    @ReactMethod
    fun requestIntegrityToken(cloudProjectNumber: String, requestHash: String, promise: Promise) {
        val project = cloudProjectNumber.toLongOrNull() ?: return promise.reject("project_invalid", "project_invalid")
        withProvider(project, retry = true, promise) { p ->
            p.request(StandardIntegrityTokenRequest.builder().setRequestHash(requestHash).build())
                .addOnSuccessListener { promise.resolve(it.token()) }
                .addOnFailureListener { e ->
                    val invalid = e is StandardIntegrityException &&
                        e.errorCode == StandardIntegrityErrorCode.INTEGRITY_TOKEN_PROVIDER_INVALID
                    if (invalid) {
                        provider = null
                        requestIntegrityTokenOnce(project, requestHash, promise)
                    } else {
                        promise.reject("integrity_unavailable", "integrity_unavailable", e)
                    }
                }
        }
    }

    private fun requestIntegrityTokenOnce(project: Long, requestHash: String, promise: Promise) {
        withProvider(project, retry = false, promise) { p ->
            p.request(StandardIntegrityTokenRequest.builder().setRequestHash(requestHash).build())
                .addOnSuccessListener { promise.resolve(it.token()) }
                .addOnFailureListener { e -> promise.reject("integrity_unavailable", "integrity_unavailable", e) }
        }
    }

    private fun withProvider(project: Long, retry: Boolean, promise: Promise, use: (StandardIntegrityTokenProvider) -> Unit) {
        val current = provider
        if (current != null && providerProject == project) return use(current)
        manager.prepareIntegrityToken(PrepareIntegrityTokenRequest.builder().setCloudProjectNumber(project).build())
            .addOnSuccessListener { p ->
                provider = p
                providerProject = project
                use(p)
            }
            .addOnFailureListener { e ->
                promise.reject(if (retry) "integrity_prepare_failed" else "integrity_unavailable", "integrity_prepare_failed", e)
            }
    }
}
