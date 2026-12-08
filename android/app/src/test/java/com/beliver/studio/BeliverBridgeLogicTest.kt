package com.beliver.studio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BeliverBridgeLogicTest {

    @Test
    fun sanitizeExportFilenameRemovesUnsafePathChars() {
        assertEquals("my_notes_2026.pdf", BeliverBridgeUtils.sanitizeExportFilename("../../my notes 2026.pdf"))
        assertEquals("beliver-export.txt", BeliverBridgeUtils.sanitizeExportFilename("   "))
        assertEquals("backup.beliver.json", BeliverBridgeUtils.sanitizeExportFilename("backup.beliver.json"))
    }

    @Test
    fun resolveAssetRelativePathBlocksDirectoryTraversal() {
        assertEquals("index.html", BeliverBridgeUtils.resolveAssetRelativePath(""))
        assertEquals("index.html", BeliverBridgeUtils.resolveAssetRelativePath("/"))
        assertEquals("assets/app.js", BeliverBridgeUtils.resolveAssetRelativePath("/assets/app.js"))
        assertNull(BeliverBridgeUtils.resolveAssetRelativePath("../secret.txt"))
    }

    @Test
    fun spaFallbackOnlyAppliesToExtensionlessRoutes() {
        assertTrue(BeliverBridgeUtils.shouldFallbackToSpaIndex("canvas"))
        assertTrue(BeliverBridgeUtils.shouldFallbackToSpaIndex("study/practice"))
        assertFalse(BeliverBridgeUtils.shouldFallbackToSpaIndex("assets/index.js"))
        assertFalse(BeliverBridgeUtils.shouldFallbackToSpaIndex("beliver-logo.png"))
    }

    @Test
    fun guessMimeTypeHandlesCoreWebAssets() {
        assertEquals("text/html", BeliverBridgeUtils.guessMimeType("index.html"))
        assertEquals("application/javascript", BeliverBridgeUtils.guessMimeType("assets/app.mjs"))
        assertEquals("text/css", BeliverBridgeUtils.guessMimeType("assets/style.css"))
        assertEquals("image/svg+xml", BeliverBridgeUtils.guessMimeType("icon.svg"))
        assertEquals("application/wasm", BeliverBridgeUtils.guessMimeType("pdf.wasm"))
    }

    @Test
    fun normalizeDeepLinkAcceptsBeliverSchemeOnly() {
        assertEquals("beliver://canvas", BeliverBridgeUtils.normalizeDeepLink("beliver://canvas"))
        assertNull(BeliverBridgeUtils.normalizeDeepLink("https://example.com"))
        assertNull(BeliverBridgeUtils.normalizeDeepLink(null))
    }
}
