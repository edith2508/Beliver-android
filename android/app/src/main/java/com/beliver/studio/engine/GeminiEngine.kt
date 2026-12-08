package com.beliver.studio.engine

import com.beliver.studio.model.ChatMessage
import com.beliver.studio.model.CheatSheetSection
import com.beliver.studio.model.ExamEvaluationResult
import com.beliver.studio.model.ExamPaperSpec
import com.beliver.studio.model.ExamQuestionEvaluation
import com.beliver.studio.model.ExamQuestionItem
import com.beliver.studio.model.FlashcardItem
import com.beliver.studio.model.McqQuestionItem
import com.beliver.studio.model.MindMapNode
import com.beliver.studio.model.QuizQuestionItem
import com.beliver.studio.model.SlideItem
import com.beliver.studio.model.StudyToolArtifactPayload
import com.beliver.studio.model.StudyToolKind
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

data class GeminiModelSpec(
    val id: String,
    val label: String,
    val tier: String,
    val supportedThinkingLevels: List<String>,
    val isGemini4: Boolean
)

enum class GeminiErrorCategory {
    INVALID_KEY, QUOTA_EXCEEDED, RATE_LIMITED, MODEL_UNAVAILABLE, NETWORK, UNKNOWN
}

data class GeminiExecutionResult(
    val text: String,
    val modelUsed: String,
    val keySlotUsed: Int
)

object GeminiEngine {

    const val DEFAULT_GEMINI_MODEL_ID = "gemini-4-hydrogen"
    const val KEY_SLOT_COUNT = 5

    val MODEL_CATALOG: List<GeminiModelSpec> = listOf(
        GeminiModelSpec(
            id = "gemini-4-hydrogen",
            label = "Gemini 4 Hydrogen (Fast Default)",
            tier = "Recommended",
            supportedThinkingLevels = listOf("MINIMAL", "LOW", "MEDIUM", "HIGH"),
            isGemini4 = true
        ),
        GeminiModelSpec(
            id = "gemini-3.1-flash-lite",
            label = "Gemini 3.1 Flash Lite (Ultra-Fast)",
            tier = "Lightweight",
            supportedThinkingLevels = listOf("LOW", "MEDIUM"),
            isGemini4 = false
        ),
        GeminiModelSpec(
            id = "gemini-4-neon",
            label = "Gemini 4 Neon (Deep Study)",
            tier = "Balanced",
            supportedThinkingLevels = listOf("MINIMAL", "LOW", "MEDIUM", "HIGH"),
            isGemini4 = true
        ),
        GeminiModelSpec(
            id = "gemini-4-carbon",
            label = "Gemini 4 Carbon (Pro Reasoning)",
            tier = "Deep Reasoner",
            supportedThinkingLevels = listOf("LOW", "MEDIUM", "HIGH", "XHIGH"),
            isGemini4 = true
        ),
        GeminiModelSpec(
            id = "gemini-4-argon",
            label = "Gemini 4 Argon (Flagship Exam)",
            tier = "Max Intelligence",
            supportedThinkingLevels = listOf("LOW", "MEDIUM", "HIGH", "XHIGH"),
            isGemini4 = true
        )
    )

    private val json = Json { ignoreUnknownKeys = true }

    private val httpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(25, TimeUnit.SECONDS)
            .readTimeout(90, TimeUnit.SECONDS)
            .writeTimeout(25, TimeUnit.SECONDS)
            .build()
    }

    private val cooldownUntilMs = ConcurrentHashMap<String, Long>()

    fun normalizeGeminiKeys(keys: List<String>): List<String> =
        List(KEY_SLOT_COUNT) { idx -> keys.getOrNull(idx)?.trim().orEmpty() }

    fun clampGeminiKeyIndex(idx: Int): Int = idx.coerceIn(0, KEY_SLOT_COUNT - 1)

    fun resolveCompatibleThinkingLevel(modelId: String, requested: String): String {
        val spec = MODEL_CATALOG.firstOrNull { it.id == modelId } ?: MODEL_CATALOG.first()
        val upper = requested.uppercase()
        if (upper in spec.supportedThinkingLevels) return upper
        if ("MEDIUM" in spec.supportedThinkingLevels) return "MEDIUM"
        return spec.supportedThinkingLevels.first()
    }

    fun resolveModelFallbackChain(primaryModelId: String): List<String> {
        val allIds = MODEL_CATALOG.map { it.id }
        val safePrimary = if (primaryModelId in allIds) primaryModelId else DEFAULT_GEMINI_MODEL_ID
        return listOf(safePrimary) + allIds.filter { it != safePrimary }
    }

    fun resolveKeyCandidateOrder(keys: List<String>, activeIndex: Int, nowMs: Long = System.currentTimeMillis()): List<Pair<Int, String>> {
        val normalized = normalizeGeminiKeys(keys)
        val start = clampGeminiKeyIndex(activeIndex)
        val orderedIndices = (0 until KEY_SLOT_COUNT).map { (start + it) % KEY_SLOT_COUNT }
        val nonEmpty = orderedIndices.mapNotNull { idx ->
            val key = normalized[idx]
            if (key.isNotBlank()) idx to key else null
        }
        val ready = nonEmpty.filter { (_, k) -> (cooldownUntilMs[k] ?: 0L) <= nowMs }
        return ready.ifEmpty { nonEmpty }
    }

    fun classifyGeminiError(statusCode: Int, message: String): GeminiErrorCategory {
        val lower = message.lowercase()
        return when {
            statusCode == 401 || statusCode == 403 || "api key not valid" in lower -> GeminiErrorCategory.INVALID_KEY
            statusCode == 429 && ("quota" in lower || "exhausted" in lower) -> GeminiErrorCategory.QUOTA_EXCEEDED
            statusCode == 429 || "rate limit" in lower -> GeminiErrorCategory.RATE_LIMITED
            statusCode == 404 || "not found" in lower || "unsupported" in lower -> GeminiErrorCategory.MODEL_UNAVAILABLE
            statusCode == 0 || "timeout" in lower || "unable to resolve host" in lower -> GeminiErrorCategory.NETWORK
            else -> GeminiErrorCategory.UNKNOWN
        }
    }

    private fun markKeyCooldown(key: String, category: GeminiErrorCategory) {
        val duration = when (category) {
            GeminiErrorCategory.QUOTA_EXCEEDED -> 180_000L
            GeminiErrorCategory.RATE_LIMITED -> 45_000L
            GeminiErrorCategory.INVALID_KEY -> 600_000L
            else -> 15_000L
        }
        cooldownUntilMs[key] = System.currentTimeMillis() + duration
    }

    /**
     * Executes a Gemini prompt across the 5-slot API key vault and model fallback chain.
     */
    suspend fun executeWithFallback(
        keys: List<String>,
        activeKeyIndex: Int,
        preferredModelId: String,
        thinkingLevel: String,
        systemInstruction: String,
        prompt: String,
        expectJson: Boolean = false
    ): GeminiExecutionResult = withContext(Dispatchers.IO) {
        val candidates = resolveKeyCandidateOrder(keys, activeKeyIndex)
        if (candidates.isEmpty()) {
            throw IllegalStateException("No Gemini API key configured. Open the 5-Slot Gemini Vault to add a key.")
        }
        val modelChain = resolveModelFallbackChain(preferredModelId)
        var lastError: Exception? = null

        for ((slotIdx, apiKey) in candidates) {
            for (modelId in modelChain) {
                try {
                    val text = invokeGenerateContent(
                        apiKey = apiKey,
                        modelId = modelId,
                        thinkingLevel = resolveCompatibleThinkingLevel(modelId, thinkingLevel),
                        systemInstruction = systemInstruction,
                        prompt = prompt,
                        expectJson = expectJson
                    )
                    return@withContext GeminiExecutionResult(
                        text = text,
                        modelUsed = modelId,
                        keySlotUsed = slotIdx
                    )
                } catch (e: GeminiHttpException) {
                    lastError = e
                    val cat = classifyGeminiError(e.statusCode, e.message.orEmpty())
                    when (cat) {
                        GeminiErrorCategory.INVALID_KEY,
                        GeminiErrorCategory.QUOTA_EXCEEDED -> {
                            markKeyCooldown(apiKey, cat)
                            break // try next key slot
                        }
                        GeminiErrorCategory.RATE_LIMITED -> {
                            markKeyCooldown(apiKey, cat)
                            delay(400)
                            break // rotate key slot
                        }
                        GeminiErrorCategory.MODEL_UNAVAILABLE -> {
                            continue // try next model in chain
                        }
                        GeminiErrorCategory.NETWORK, GeminiErrorCategory.UNKNOWN -> {
                            continue
                        }
                    }
                } catch (e: Exception) {
                    lastError = e
                    continue
                }
            }
        }
        throw lastError ?: IllegalStateException("All Gemini API keys and models failed.")
    }

    private fun invokeGenerateContent(
        apiKey: String,
        modelId: String,
        thinkingLevel: String,
        systemInstruction: String,
        prompt: String,
        expectJson: Boolean
    ): String {
        val url = "https://generativelanguage.googleapis.com/v1beta/models/$modelId:generateContent?key=$apiKey"
        val bodyJson = buildJsonObject {
            if (systemInstruction.isNotBlank()) {
                put("systemInstruction", buildJsonObject {
                    put("parts", buildJsonArray {
                        add(buildJsonObject { put("text", systemInstruction) })
                    })
                })
            }
            put("contents", buildJsonArray {
                add(buildJsonObject {
                    put("role", "user")
                    put("parts", buildJsonArray {
                        add(buildJsonObject { put("text", prompt) })
                    })
                })
            })
            put("generationConfig", buildJsonObject {
                if (expectJson) {
                    put("responseMimeType", "application/json")
                }
                put("thinkingConfig", buildJsonObject {
                    put("thinkingLevel", thinkingLevel)
                })
            })
        }

        val req = Request.Builder()
            .url(url)
            .post(bodyJson.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()

        httpClient.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                throw GeminiHttpException(resp.code, "Gemini HTTP ${resp.code}: ${raw.take(280)}")
            }
            val parsed = json.parseToJsonElement(raw).jsonObject
            val candidates = parsed["candidates"]?.jsonArray
            val first = candidates?.firstOrNull()?.jsonObject
            val parts = first?.get("content")?.jsonObject?.get("parts")?.jsonArray
            val text = parts?.mapNotNull { it.jsonObject["text"]?.jsonPrimitive?.contentOrNull }
                ?.joinToString("\n")
                ?.trim()
                .orEmpty()
            if (text.isBlank()) {
                throw GeminiHttpException(500, "Gemini returned an empty response.")
            }
            return text
        }
    }

    private fun stripMarkdownCodeFence(raw: String): String {
        val trimmed = raw.trim()
        return if (trimmed.startsWith("```")) {
            trimmed.removePrefix("```json").removePrefix("```").removeSuffix("```").trim()
        } else {
            trimmed
        }
    }

    suspend fun chat(
        keys: List<String>,
        activeKeyIndex: Int,
        modelId: String,
        thinkingLevel: String,
        contextSummary: String,
        history: List<ChatMessage>,
        userMessage: String
    ): GeminiExecutionResult {
        val transcript = history.takeLast(8).joinToString("\n") { "${it.role.uppercase()}: ${it.content}" }
        val prompt = buildString {
            if (contextSummary.isNotBlank()) {
                appendLine("WORKSPACE CONTEXT:")
                appendLine(contextSummary)
                appendLine()
            }
            if (transcript.isNotBlank()) {
                appendLine("RECENT CONVERSATION:")
                appendLine(transcript)
                appendLine()
            }
            appendLine("USER REQUEST:")
            appendLine(userMessage)
        }
        return executeWithFallback(
            keys = keys,
            activeKeyIndex = activeKeyIndex,
            preferredModelId = modelId,
            thinkingLevel = thinkingLevel,
            systemInstruction = "You are BELIVER Strategic Ranker Coach. Give crisp, high-yield, exam-focused answers with clear headings, section references, and actionable recall checkpoints.",
            prompt = prompt,
            expectJson = false
        )
    }

    suspend fun generateMasterNote(
        keys: List<String>,
        activeKeyIndex: Int,
        modelId: String,
        thinkingLevel: String,
        topicTitle: String,
        subjectName: String,
        sourceContext: String
    ): GeminiExecutionResult {
        val prompt = """
            Create comprehensive, ranker-grade master study notes for:
            Subject: $subjectName
            Topic: $topicTitle
            ${if (sourceContext.isNotBlank()) "Additional Context:\n$sourceContext" else ""}

            Structure with:
            1. Core Concept & Exam Weightage Summary
            2. Key Rules, Formulas, or Legal Sections
            3. Step-by-Step Worked Logic / Exceptions
            4. Common Examiner Traps & Memory Mnemonic
            5. 3 Rapid Self-Test Questions
        """.trimIndent()
        return executeWithFallback(
            keys = keys,
            activeKeyIndex = activeKeyIndex,
            preferredModelId = modelId,
            thinkingLevel = thinkingLevel,
            systemInstruction = "You are an elite exam notes architect. Output clean, structured plain-text study notes ready for active revision.",
            prompt = prompt,
            expectJson = false
        )
    }

    suspend fun generateFlashcards(
        keys: List<String>,
        activeKeyIndex: Int,
        modelId: String,
        thinkingLevel: String,
        persona: String,
        topicTitle: String,
        sourceText: String,
        count: Int = 8
    ): Pair<List<FlashcardItem>, GeminiExecutionResult> {
        val prompt = """
            Generate $count high-yield active recall flashcards on "$topicTitle".
            ${if (sourceText.isNotBlank()) "Ground strictly in this source material:\n$sourceText" else ""}
            Return a JSON array of objects with exact fields:
            [{"question": "...", "answer": "...", "keyConceptTag": "...", "examTip": "..."}]
        """.trimIndent()
        val res = executeWithFallback(
            keys = keys,
            activeKeyIndex = activeKeyIndex,
            preferredModelId = modelId,
            thinkingLevel = thinkingLevel,
            systemInstruction = persona,
            prompt = prompt,
            expectJson = true
        )
        val today = SchedulerEngine.formatLocalDateISO()
        val arr = json.parseToJsonElement(stripMarkdownCodeFence(res.text)).jsonArray
        val cards = arr.mapIndexed { idx, el ->
            val obj = el.jsonObject
            FlashcardItem(
                id = "fc-${UUID.randomUUID().toString().take(8)}-$idx",
                question = obj["question"]?.jsonPrimitive?.contentOrNull ?: "Question ${idx + 1}",
                answer = obj["answer"]?.jsonPrimitive?.contentOrNull ?: "",
                keyConceptTag = obj["keyConceptTag"]?.jsonPrimitive?.contentOrNull,
                examTip = obj["examTip"]?.jsonPrimitive?.contentOrNull,
                nextDueDate = today
            )
        }
        return cards to res
    }

    suspend fun generateMcqs(
        keys: List<String>,
        activeKeyIndex: Int,
        modelId: String,
        thinkingLevel: String,
        persona: String,
        topicTitle: String,
        sourceText: String,
        count: Int = 6
    ): Pair<List<McqQuestionItem>, GeminiExecutionResult> {
        val prompt = """
            Generate $count exam-level caselet MCQs on "$topicTitle".
            ${if (sourceText.isNotBlank()) "Ground strictly in this source:\n$sourceText" else ""}
            Return a JSON array of objects with exact fields:
            [{"caseScenario": "...", "question": "...", "options": ["A", "B", "C", "D"], "correctAnswer": "exact matching option text", "explanation": "..."}]
        """.trimIndent()
        val res = executeWithFallback(
            keys = keys,
            activeKeyIndex = activeKeyIndex,
            preferredModelId = modelId,
            thinkingLevel = thinkingLevel,
            systemInstruction = persona,
            prompt = prompt,
            expectJson = true
        )
        val arr = json.parseToJsonElement(stripMarkdownCodeFence(res.text)).jsonArray
        val items = arr.mapIndexed { idx, el ->
            val obj = el.jsonObject
            val opts = obj["options"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull }.orEmpty()
            McqQuestionItem(
                id = "mcq-${UUID.randomUUID().toString().take(8)}-$idx",
                caseScenario = obj["caseScenario"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                question = obj["question"]?.jsonPrimitive?.contentOrNull ?: "Question ${idx + 1}",
                options = opts.ifEmpty { listOf("Option A", "Option B", "Option C", "Option D") },
                correctAnswer = obj["correctAnswer"]?.jsonPrimitive?.contentOrNull ?: opts.firstOrNull().orEmpty(),
                explanation = obj["explanation"]?.jsonPrimitive?.contentOrNull.orEmpty()
            )
        }
        return items to res
    }

    suspend fun generateStudyTool(
        keys: List<String>,
        activeKeyIndex: Int,
        modelId: String,
        thinkingLevel: String,
        toolKind: StudyToolKind,
        topicTitle: String,
        sourceText: String
    ): Pair<StudyToolArtifactPayload, GeminiExecutionResult> {
        val schemaHint = when (toolKind) {
            StudyToolKind.QUIZ -> """{"summary":"...","quizItems":[{"prompt":"...","options":["...","...","...","..."],"correctIndex":0,"explanation":"..."}]}"""
            StudyToolKind.MINDMAP -> """{"summary":"...","mindMapRoot":{"label":"$topicTitle","summary":"...","children":[{"label":"Branch 1","summary":"...","children":[{"label":"Leaf","summary":"..."}]}]}}"""
            StudyToolKind.SLIDES -> """{"summary":"...","slides":[{"title":"...","bullets":["...","..."],"takeaway":"..."}]}"""
            StudyToolKind.CHEATSHEET -> """{"summary":"...","cheatSheetSections":[{"heading":"...","formulaOrRule":"...","points":["..."],"trapAlert":"..."}]}"""
        }
        val prompt = """
            Generate a ${toolKind.label} for "$topicTitle".
            ${if (sourceText.isNotBlank()) "Source material:\n$sourceText" else ""}
            Return strictly valid JSON matching this schema:
            $schemaHint
        """.trimIndent()
        val res = executeWithFallback(
            keys = keys,
            activeKeyIndex = activeKeyIndex,
            preferredModelId = modelId,
            thinkingLevel = thinkingLevel,
            systemInstruction = "You are BELIVER Study Studio AI. Output crisp, accurate JSON matching the requested schema.",
            prompt = prompt,
            expectJson = true
        )
        val obj = json.parseToJsonElement(stripMarkdownCodeFence(res.text)).jsonObject
        val summary = obj["summary"]?.jsonPrimitive?.contentOrNull.orEmpty()

        val payload = when (toolKind) {
            StudyToolKind.QUIZ -> {
                val qItems = obj["quizItems"]?.jsonArray.orEmpty().mapIndexed { i, el ->
                    val q = el.jsonObject
                    val opts = q["options"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull }.orEmpty()
                    QuizQuestionItem(
                        id = "qz-$i",
                        prompt = q["prompt"]?.jsonPrimitive?.contentOrNull ?: "Question ${i + 1}",
                        options = opts,
                        correctIndex = (q["correctIndex"]?.jsonPrimitive?.intOrNull ?: 0).coerceIn(0, (opts.size - 1).coerceAtLeast(0)),
                        explanation = q["explanation"]?.jsonPrimitive?.contentOrNull.orEmpty()
                    )
                }
                StudyToolArtifactPayload(toolKind = toolKind, summary = summary, quizItems = qItems)
            }
            StudyToolKind.MINDMAP -> {
                fun parseNode(o: JsonObject, idx: Int): MindMapNode = MindMapNode(
                    id = "mm-${UUID.randomUUID().toString().take(6)}-$idx",
                    label = o["label"]?.jsonPrimitive?.contentOrNull ?: "Concept",
                    summary = o["summary"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                    children = o["children"]?.jsonArray.orEmpty().mapIndexed { cIdx, c -> parseNode(c.jsonObject, cIdx) }
                )
                val root = obj["mindMapRoot"]?.jsonObject?.let { parseNode(it, 0) }
                StudyToolArtifactPayload(toolKind = toolKind, summary = summary, mindMapRoot = root)
            }
            StudyToolKind.SLIDES -> {
                val slides = obj["slides"]?.jsonArray.orEmpty().mapIndexed { i, el ->
                    val s = el.jsonObject
                    SlideItem(
                        id = "sl-$i",
                        title = s["title"]?.jsonPrimitive?.contentOrNull ?: "Slide ${i + 1}",
                        bullets = s["bullets"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull }.orEmpty(),
                        takeaway = s["takeaway"]?.jsonPrimitive?.contentOrNull.orEmpty()
                    )
                }
                StudyToolArtifactPayload(toolKind = toolKind, summary = summary, slides = slides)
            }
            StudyToolKind.CHEATSHEET -> {
                val secs = obj["cheatSheetSections"]?.jsonArray.orEmpty().mapIndexed { i, el ->
                    val s = el.jsonObject
                    CheatSheetSection(
                        id = "cs-$i",
                        heading = s["heading"]?.jsonPrimitive?.contentOrNull ?: "Section ${i + 1}",
                        formulaOrRule = s["formulaOrRule"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                        points = s["points"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull }.orEmpty(),
                        trapAlert = s["trapAlert"]?.jsonPrimitive?.contentOrNull.orEmpty()
                    )
                }
                StudyToolArtifactPayload(toolKind = toolKind, summary = summary, cheatSheetSections = secs)
            }
        }
        return payload to res
    }

    suspend fun synthesizeExamPaper(
        keys: List<String>,
        activeKeyIndex: Int,
        modelId: String,
        thinkingLevel: String,
        subjectName: String,
        topicsSummary: String,
        totalMarks: Int = 40,
        durationMinutes: Int = 60
    ): Pair<ExamPaperSpec, GeminiExecutionResult> {
        val prompt = """
            Synthesize a realistic mock exam paper for "$subjectName" ($totalMarks marks, $durationMinutes minutes).
            Topics to cover: $topicsSummary
            Return strictly valid JSON:
            {"title":"...","instructions":["..."],"questions":[{"number":"Q1","prompt":"...","marks":10,"hint":"..."}]}
        """.trimIndent()
        val res = executeWithFallback(
            keys = keys,
            activeKeyIndex = activeKeyIndex,
            preferredModelId = modelId,
            thinkingLevel = thinkingLevel,
            systemInstruction = "You are Exam Studio Pro Paper Setter. Craft rigorous, exam-accurate subjective questions with step-marking potential.",
            prompt = prompt,
            expectJson = true
        )
        val obj = json.parseToJsonElement(stripMarkdownCodeFence(res.text)).jsonObject
        val qs = obj["questions"]?.jsonArray.orEmpty().mapIndexed { i, el ->
            val q = el.jsonObject
            ExamQuestionItem(
                id = "exq-$i",
                number = q["number"]?.jsonPrimitive?.contentOrNull ?: "Q${i + 1}",
                prompt = q["prompt"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                marks = q["marks"]?.jsonPrimitive?.intOrNull ?: 10,
                hint = q["hint"]?.jsonPrimitive?.contentOrNull.orEmpty()
            )
        }
        val paper = ExamPaperSpec(
            id = "paper-${UUID.randomUUID().toString().take(8)}",
            title = obj["title"]?.jsonPrimitive?.contentOrNull ?: "$subjectName Mock Paper",
            subjectName = subjectName,
            durationMinutes = durationMinutes,
            totalMarks = qs.sumOf { it.marks }.takeIf { it > 0 } ?: totalMarks,
            instructions = obj["instructions"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull }.orEmpty(),
            questions = qs
        )
        return paper to res
    }

    suspend fun evaluateExamAnswers(
        keys: List<String>,
        activeKeyIndex: Int,
        modelId: String,
        thinkingLevel: String,
        paper: ExamPaperSpec,
        answersByQuestionId: Map<String, String>
    ): Pair<ExamEvaluationResult, GeminiExecutionResult> {
        val qaText = paper.questions.joinToString("\n\n") { q ->
            "QUESTION ${q.number} (${q.marks} marks) [id=${q.id}]: ${q.prompt}\nSTUDENT ANSWER: ${answersByQuestionId[q.id]?.ifBlank { "(No answer submitted)" } ?: "(No answer submitted)"}"
        }
        val prompt = """
            Evaluate this mock exam submission strictly with step-wise marking.
            Paper: ${paper.title} (${paper.totalMarks} marks)
            $qaText

            Return strictly valid JSON:
            {"rankerVerdict":"...","strengths":["..."],"gaps":["..."],"questionFeedback":[{"questionId":"exq-0","score":7.5,"maxMarks":10,"feedback":"...","modelKeyPoints":["..."]}]}
        """.trimIndent()
        val res = executeWithFallback(
            keys = keys,
            activeKeyIndex = activeKeyIndex,
            preferredModelId = modelId,
            thinkingLevel = thinkingLevel,
            systemInstruction = "You are a strict Chief Examiner. Grade accurately using step-wise rubrics and point out missing section citations or working notes.",
            prompt = prompt,
            expectJson = true
        )
        val obj = json.parseToJsonElement(stripMarkdownCodeFence(res.text)).jsonObject
        val feedback = obj["questionFeedback"]?.jsonArray.orEmpty().map { el ->
            val f = el.jsonObject
            ExamQuestionEvaluation(
                questionId = f["questionId"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                score = f["score"]?.jsonPrimitive?.doubleOrNull ?: 0.0,
                maxMarks = f["maxMarks"]?.jsonPrimitive?.intOrNull ?: 10,
                feedback = f["feedback"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                modelKeyPoints = f["modelKeyPoints"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull }.orEmpty()
            )
        }
        val totalScore = feedback.sumOf { it.score }
        val totalMarks = paper.totalMarks.coerceAtLeast(1)
        val pct = ((totalScore / totalMarks) * 100.0).toInt().coerceIn(0, 100)
        val eval = ExamEvaluationResult(
            paperTitle = paper.title,
            totalScore = totalScore,
            totalMarks = totalMarks,
            percentage = pct,
            rankerVerdict = obj["rankerVerdict"]?.jsonPrimitive?.contentOrNull ?: "Evaluation Complete",
            strengths = obj["strengths"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull }.orEmpty(),
            gaps = obj["gaps"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull }.orEmpty(),
            questionFeedback = feedback
        )
        return eval to res
    }
}

class GeminiHttpException(val statusCode: Int, message: String) : Exception(message)
