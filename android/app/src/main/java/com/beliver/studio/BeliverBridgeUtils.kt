package com.beliver.studio

import java.net.URLConnection
import java.util.Locale

object BeliverBridgeUtils {

    private val invalidFilenameRegex = Regex("[^a-zA-Z0-9._-]")

    fun sanitizeExportFilename(rawName: String?, fallback: String = "beliver-export.txt"): String {
        val cleaned = (rawName ?: "")
            .trim()
            .substringAfterLast('/')
            .substringAfterLast('\\')
            .replace(invalidFilenameRegex, "_")
            .trim('.')
        return if (cleaned.isBlank()) fallback else cleaned.take(120)
    }

    fun resolveAssetRelativePath(rawPath: String?): String? {
        val normalized = (rawPath ?: "").trim().removePrefix("/")
        if (normalized.contains("..")) return null
        return normalized.ifBlank { "index.html" }
    }

    fun shouldFallbackToSpaIndex(relativePath: String): Boolean {
        val lastSegment = relativePath.substringAfterLast('/')
        return !lastSegment.contains('.')
    }

    fun guessMimeType(path: String): String {
        val lower = path.lowercase(Locale.ROOT)
        return when {
            lower.endsWith(".html") || lower.endsWith(".htm") -> "text/html"
            lower.endsWith(".js") || lower.endsWith(".mjs") -> "application/javascript"
            lower.endsWith(".css") -> "text/css"
            lower.endsWith(".json") || lower.endsWith(".webmanifest") -> "application/json"
            lower.endsWith(".svg") -> "image/svg+xml"
            lower.endsWith(".png") -> "image/png"
            lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
            lower.endsWith(".webp") -> "image/webp"
            lower.endsWith(".gif") -> "image/gif"
            lower.endsWith(".ico") -> "image/x-icon"
            lower.endsWith(".woff2") -> "font/woff2"
            lower.endsWith(".woff") -> "font/woff"
            lower.endsWith(".ttf") -> "font/ttf"
            lower.endsWith(".wasm") -> "application/wasm"
            lower.endsWith(".pdf") -> "application/pdf"
            lower.endsWith(".mp4") -> "video/mp4"
            else -> URLConnection.guessContentTypeFromName(lower) ?: "application/octet-stream"
        }
    }

    fun normalizeDeepLink(rawUrl: String?): String? {
        val trimmed = (rawUrl ?: "").trim()
        if (trimmed.isEmpty()) return null
        if (trimmed.startsWith("beliver://", ignoreCase = true)) {
            return trimmed
        }
        return null
    }
}
