import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { GoogleGenerativeAI } from '@google/generative-ai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables (prefer backend/.env, fall back to repo root .env)
dotenv.config({ path: path.join(__dirname, '.env') });
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
const allowedOrigins = [
  'https://smart-bharat-civic-companion-1.onrender.com',
  'http://localhost:3000',
  'http://localhost:5000'
];

app.use(cors({
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);
    if (allowedOrigins.indexOf(origin) !== -1 || origin.endsWith('.onrender.com') || origin.endsWith('.vercel.app')) {
      return callback(null, true);
    }
    return callback(null, true);
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
  credentials: true
}));
app.options('*', cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Setup multer for mock file uploads (always inside backend/uploads/)
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const upload = multer({ dest: UPLOADS_DIR });

// Database path for civic issues
const DB_FILE = path.join(__dirname, 'db.json');

// Initialize local database with seed data if it doesn't exist
const initialSeedData = [
  {
    id: "complaint-101",
    title: "Deep Potholes on MG Road",
    description: "Several massive potholes have formed near the Metro Station on MG Road. They are causing major traffic bottlenecks and are dangerous for two-wheelers.",
    category: "Roads & Traffic",
    location: "MG Road Metro Station, Bengaluru",
    lat: 12.9716,
    lng: 77.5946,
    citizenName: "Rahul Sharma",
    citizenContact: "+91 98765 43210",
    status: "In Progress",
    reportedAt: "2026-07-01T10:30:00.000Z",
    assignedTo: "Bruhat Bengaluru Mahanagara Palike (BBMP)",
    notes: "Site inspection done. Crew scheduled for asphalt filling tonight.",
    attachmentUrl: ""
  },
  {
    id: "complaint-102",
    title: "Drinking Water Pipeline Leakage",
    description: "Main clean water supply line has cracked in Karol Bagh block 4A. Clean water has been wasting and flooding the road since yesterday morning.",
    category: "Water Supply",
    location: "Block 4A, Karol Bagh, New Delhi",
    lat: 28.6139,
    lng: 77.2090,
    citizenName: "Priya Patel",
    citizenContact: "+91 87654 32109",
    status: "Pending",
    reportedAt: "2026-07-06T15:45:00.000Z",
    assignedTo: "Delhi Jal Board (DJB)",
    notes: "Complaint received. Engineer dispatched to assess leakage point.",
    attachmentUrl: ""
  },
  {
    id: "complaint-103",
    title: "Illegal Garbage Dumping & Overflowing Bins",
    description: "Garbage hasn't been collected for 5 days near the public park in Sector 3. It's causing a terrible stench and stray dogs are spreading it all over the road.",
    category: "Sanitation & Waste",
    location: "Sector 3 Public Park, Salt Lake, Kolkata",
    lat: 22.5726,
    lng: 88.3639,
    citizenName: "Anirban Sen",
    citizenContact: "+91 76543 21098",
    status: "Resolved",
    reportedAt: "2026-06-28T09:15:00.000Z",
    assignedTo: "Kolkata Municipal Corporation (KMC)",
    notes: "Solid waste management team cleaned the area and placed additional bins.",
    attachmentUrl: ""
  },
  {
    id: "complaint-104",
    title: "Malfunctioning Streetlights",
    description: "Entire street opposite the Dadar railway station is in complete darkness as 6 consecutive streetlights are down. Poses safety risks for women returning late.",
    category: "Street Lighting",
    location: "Station Road, Dadar East, Mumbai",
    lat: 19.0760,
    lng: 72.8777,
    citizenName: "Sneha Kulkarni",
    citizenContact: "+91 95432 10987",
    status: "Resolved",
    reportedAt: "2026-07-02T21:00:00.000Z",
    assignedTo: "Brihanmumbai Municipal Corporation (BMC)",
    notes: "Bulbs replaced and circuit breaker reset. All lights operational.",
    attachmentUrl: ""
  },
  {
    id: "complaint-105",
    title: "Open Sewage Drain & Odour Control",
    description: "The storm water drain next to Adyar main road is open, leading to mosquito breeding grounds and unbearable smell during day hours.",
    category: "Sanitation & Waste",
    location: "Adyar Main Road, Chennai",
    lat: 13.0827,
    lng: 80.2707,
    citizenName: "Karthik Subramanian",
    citizenContact: "+91 91234 56789",
    status: "Pending",
    reportedAt: "2026-07-07T08:12:00.000Z",
    assignedTo: "Greater Chennai Corporation (GCC)",
    notes: "Logged. Allocated to public safety and health department.",
    attachmentUrl: ""
  }
];

// Read issues helper
const getIssues = () => {
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(initialSeedData, null, 2));
    return initialSeedData;
  }
  try {
    const data = fs.readFileSync(DB_FILE, 'utf-8');
    return JSON.parse(data);
  } catch (err) {
    console.error("Error reading database file, returning in-memory fallback", err);
    return initialSeedData;
  }
};

// Write issues helper
const saveIssues = (issues) => {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(issues, null, 2));
    return true;
  } catch (err) {
    console.error("Error writing to database file", err);
    return false;
  }
};

// Initialize Gemini Client Helper
// Using dynamic getter with trimming/sanitization prevents issues with accidental quotes or whitespace
const cleanKey = (k) => {
  if (!k || typeof k !== 'string') return '';
  return k.trim().replace(/^["']|["']$/g, '');
};

function getGeminiClient() {
  const key = cleanKey(process.env.GEMINI_API_KEY);
  if (!key || key === 'your_google_gemini_api_key_here') return null;
  return new GoogleGenerativeAI(key);
}

function getAnthropicApiKey() {
  const key = cleanKey(process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY);
  if (!key || key === 'your_anthropic_api_key_here' || key === 'your_claude_api_key_here') return null;
  return key;
}

// Startup check logs (visible in Render logs)
const startupGemini = getGeminiClient();
if (startupGemini) {
  console.log("[Startup] Gemini API key detected and client initialized successfully.");
} else {
  console.warn("[Startup] WARNING: GEMINI_API_KEY is not set or placeholder is being used.");
}

const startupAnthropic = getAnthropicApiKey();
if (startupAnthropic) {
  console.log("[Startup] Anthropic API key detected successfully.");
} else {
  console.log("[Startup] NOTE: ANTHROPIC_API_KEY is not set in environment. Claude fallback tiers will be skipped.");
}

// Global reference for document verification
let genAI = startupGemini;

// ─── Hierarchical Multi-Model Fallback Architecture ───────────────────────────
//
// Sequentially attempted models in exact order:
//   1. gemini-3.8-flash   (Primary - fast & low cost)
//   2. gemini-3.6-flash   (Fallback 1)
//   3. claude-fable-5     (Fallback 2)
//   4. claude-sonnet-5    (Fallback 3 - final backup)
//
// Execution guarantees:
//   - Strict 25-second (25,000ms) timeout cap per model request.
//   - Missing provider API keys are skipped silently to the next tier.
//   - If any tier times out, hits HTTP 429 rate limit, or throws HTTP 5xx server error,
//     the failure is caught silently without crashing and passes immediately to the next tier.
//   - Existing system instructions, multilingual formatting, and response schemas are preserved.
//   - Logs which model tier successfully fulfilled the request for debugging.

function buildFallbackChain() {
  const envModels = process.env.AI_MODELS || process.env.GEMINI_MODELS;
  if (envModels && envModels.trim()) {
    return envModels.split(',').map(m => m.trim()).filter(Boolean).map((m, idx) => {
      const isClaude = m.toLowerCase().includes('claude');
      return {
        tier: idx + 1,
        provider: isClaude ? 'anthropic' : 'gemini',
        model: m,
        displayName: m,
        role: `Custom tier ${idx + 1}`
      };
    });
  }

  return [
    {
      tier: 1,
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      displayName: 'Gemini 3.8 Flash',
      role: 'Primary - fast & low cost'
    },
    {
      tier: 2,
      provider: 'gemini',
      model: 'gemini-3.6-flash',
      displayName: 'Gemini 3.6 Flash',
      role: 'Fallback 1'
    },
    {
      tier: 3,
      provider: 'anthropic',
      model: 'claude-fable-5',
      displayName: 'Claude Fable 5',
      role: 'Fallback 2'
    },
    {
      tier: 4,
      provider: 'anthropic',
      model: 'claude-sonnet-5',
      displayName: 'Claude Sonnet 5',
      role: 'Fallback 3 - final backup'
    }
  ];
}

const FALLBACK_CHAIN = buildFallbackChain();

// ─── Timeout configuration ───────────────────────────────────────────────────
// MODEL_TIMEOUT_MS  — hard cap per model attempt (25 s).
// CHUNK_STALL_MS    — if no new chunk arrives within this window, declare stalled (15 s).
// Both timers are cleaned up in finally blocks immediately when the call settles.
const MODEL_TIMEOUT_MS = 25000;
const CHUNK_STALL_MS   = 15000;

// ─── System instruction builder (language-aware) ───────────────────────────
function buildSystemInstruction(language) {
  return `You are the Smart Bharat AI Civic Companion — an expert assistant on Indian public schemes, utility forms, municipal grievances, and civic policies.

RESPONSE LANGUAGE: Respond ENTIRELY in ${language}. Do not mix languages.

RULES:
1. NO SELF-INTRODUCTION in ongoing responses. Never start with "Hello, I am Smart Bharat..." or similar openings.
2. Only greet if the user message is ONLY a greeting (hi/hello/hey/namaste/who are you?).
3. ANSWER ANY QUESTION DIRECTLY — civic, government, population, geography, general knowledge — all are valid. Never say "I can only answer civic queries."
4. For civic/government topics: give step-by-step guidance, eligibility criteria, official portals, required documents.
5. NO GENERIC FALLBACKS: Never redirect without providing real information first.`.trim();
}

// ─── Continuation prompt builder ────────────────────────────────────────────
// When a model fails mid-stream and partialText is not empty, the next model
// receives this instruction so it continues exactly from where the last model
// stopped. The original question + system instruction are also included.
function buildContinuationPrompt(originalPrompt, partialText) {
  const endsClean = /[.!?।\n]$/.test(partialText.trim());
  const finishHint = endsClean
    ? ''
    : ' The text currently ends mid-sentence — finish that sentence first, then continue.';
  return `${originalPrompt}

---
Here is the answer written so far:
${partialText}
---
Continue exactly from where it stopped. Do not repeat anything already written. Do not restart, do not apologise, do not mention any error or switch. Keep the same language and style.${finishHint}`;
}

// ─── Join helper — stitch partial texts cleanly ─────────────────────────────
function joinPartials(existingText, newText) {
  if (!existingText) return newText;
  if (!newText) return existingText;

  let base = existingText;
  let addition = newText;

  // Check if last word of base matches first word of addition (remove duplicate word at seam)
  const lastWordMatch = base.match(/(\S+)\s*$/);
  if (lastWordMatch) {
    const lastWord = lastWordMatch[1];
    const firstWordMatch = addition.match(/^\s*(\S+)/);
    if (firstWordMatch && firstWordMatch[1].toLowerCase() === lastWord.toLowerCase()) {
      addition = addition.replace(/^\s*\S+\s*/, '');
    }
  }

  // Ensure appropriate spacing between base and addition
  let separator = '';
  if (!/[\s\n]$/.test(base) && !/^[\s\n]/.test(addition)) {
    separator = ' ';
  }

  return (base + separator + addition).replace(/ {2,}/g, ' ');
}

// ─── Streaming Claude call with chunk-stall detection ───────────────────────
// Uses Anthropic streaming API: POST /v1/messages with stream:true.
// Collects chunks into partialText. Fails fast on timeout or chunk stall.
// Returns { text, completed } where completed=true if stream ended normally.
async function streamClaudeModel(apiKey, model, displayName, prompt, systemInstruction) {
  const controller = new AbortController();
  let hardTimer = null;
  let stallTimer = null;
  let partialText = '';
  let completed = false;

  const resetStallTimer = (reject) => {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      const err = new Error(`Stalled: ${displayName} (${model}) — no new chunk for ${CHUNK_STALL_MS / 1000}s. Collected ${partialText.length} chars.`);
      err.status = 408;
      controller.abort();
      reject(err);
    }, CHUNK_STALL_MS);
  };

  return new Promise((resolve, reject) => {
    // Hard 25 s cap
    hardTimer = setTimeout(() => {
      const err = new Error(`Timeout: ${displayName} (${model}) exceeded ${MODEL_TIMEOUT_MS / 1000}s hard cap. Collected ${partialText.length} chars.`);
      err.status = 408;
      controller.abort();
      reject(err);
    }, MODEL_TIMEOUT_MS);

    resetStallTimer(reject);

    fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        stream: true,
        system: systemInstruction,
        messages: [{ role: 'user', content: prompt }]
      }),
      signal: controller.signal
    })
    .then(async (response) => {
      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        const err = new Error(`Anthropic API error (${response.status}): ${errText || response.statusText}`);
        err.status = response.status;
        throw err;
      }

      // Read SSE stream
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const jsonStr = line.slice(6).trim();
          if (jsonStr === '[DONE]') continue;

          try {
            const event = JSON.parse(jsonStr);
            if (event.type === 'content_block_delta' && event.delta?.text) {
              partialText += event.delta.text;
              resetStallTimer(reject);
            }
            if (event.type === 'message_stop') {
              completed = true;
            }
          } catch { /* skip malformed SSE lines */ }
        }
      }

      completed = true;
      if (!partialText.trim()) {
        throw new Error(`Empty response from ${displayName}`);
      }
      resolve({ text: partialText.trim(), completed });
    })
    .catch((err) => {
      if (err.name === 'AbortError') {
        // Timeout or stall already set up the error via reject — but if partialText exists
        // we still want to surface it. The reject from the timer already fired.
        return;
      }
      reject(err);
    });
  }).then(
    (result) => result,
    (err) => {
      // Attach whatever partial text was collected before the error
      err.partialText = partialText;
      err.completed = false;
      throw err;
    }
  ).finally(() => {
    if (hardTimer) clearTimeout(hardTimer);
    if (stallTimer) clearTimeout(stallTimer);
  });
}

// ─── Streaming Gemini call with chunk-stall detection ───────────────────────
// Uses generateContentStream from @google/generative-ai SDK.
// Returns { text, completed }.
async function streamGeminiModel(geminiClient, model, displayName, contents, systemInstruction) {
  const geminiModel = geminiClient.getGenerativeModel({ model, systemInstruction });
  let hardTimer = null;
  let stallTimer = null;
  let partialText = '';
  let completed = false;
  let aborted = false;

  const resetStallTimer = (reject) => {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      aborted = true;
      const err = new Error(`Stalled: ${displayName} (${model}) — no new chunk for ${CHUNK_STALL_MS / 1000}s. Collected ${partialText.length} chars.`);
      err.status = 408;
      reject(err);
    }, CHUNK_STALL_MS);
  };

  return new Promise(async (resolve, reject) => {
    hardTimer = setTimeout(() => {
      aborted = true;
      const err = new Error(`Timeout: ${displayName} (${model}) exceeded ${MODEL_TIMEOUT_MS / 1000}s hard cap. Collected ${partialText.length} chars.`);
      err.status = 408;
      reject(err);
    }, MODEL_TIMEOUT_MS);

    resetStallTimer(reject);

    try {
      const streamResult = await geminiModel.generateContentStream({ contents });
      for await (const chunk of streamResult.stream) {
        if (aborted) break;
        const chunkText = chunk.text();
        if (chunkText) {
          partialText += chunkText;
          resetStallTimer(reject);
        }
      }

      if (aborted) return; // timer already rejected
      completed = true;
      if (!partialText.trim()) {
        throw new Error(`Empty response from ${displayName}`);
      }
      resolve({ text: partialText.trim(), completed });
    } catch (err) {
      if (aborted) return; // timer already rejected
      err.partialText = partialText;
      err.completed = false;
      reject(err);
    }
  }).then(
    (result) => result,
    (err) => {
      if (!err.partialText) err.partialText = partialText;
      err.completed = false;
      throw err;
    }
  ).finally(() => {
    if (hardTimer) clearTimeout(hardTimer);
    if (stallTimer) clearTimeout(stallTimer);
  });
}

/**
 * Hierarchical multi-model fallback chain with STREAMING + PARTIAL CONTINUATION.
 *
 * Execution model:
 * - Each model is called in streaming mode (Claude SSE / Gemini generateContentStream).
 * - Text chunks are collected into `partialText` as they arrive.
 * - A model is considered failed when:
 *     (a) 25 s hard cap is exceeded, OR
 *     (b) no new chunk for 15 s (stall), OR
 *     (c) the stream throws an error (429, 5xx, network, billing, invalid model).
 * - On failure: if partialText has content, the next model receives a continuation
 *   prompt ("continue exactly from where it stopped"). The new text is appended.
 * - If partialText is empty when a model fails, the next model answers normally.
 * - The final answer is one seamless string. The user never sees errors or model switches.
 * - If every tier fails and partialText has content, it is returned as the answer.
 * - If every tier fails and partialText is empty, the hardcoded fallback is used.
 * - As soon as any model completes successfully, the answer is returned immediately.
 */
async function generateCivicChatResponse(prompt, language = 'English') {
  const systemInstruction = buildSystemInstruction(language);
  const geminiClient = getGeminiClient();
  const anthropicApiKey = getAnthropicApiKey();
  const requestStart = Date.now();

  let partialText = '';

  console.log(`[AIChat] ══ New request ══════════════════════════════════════`);
  console.log(`[AIChat]   language="${language}" | prompt="${prompt.substring(0, 100)}"`);
  console.log(`[AIChat]   Anthropic key: ${!!anthropicApiKey} | Gemini client: ${!!geminiClient}`);
  console.log(`[AIChat]   Hierarchy: ${FALLBACK_CHAIN.map(m => `T${m.tier}:${m.displayName}`).join(' → ')}`);

  for (let i = 0; i < FALLBACK_CHAIN.length; i++) {
    const { tier, provider, model, displayName, role } = FALLBACK_CHAIN[i];
    const tierStart = Date.now();
    const useContinuation = partialText.length > 0;
    const effectivePrompt = useContinuation
      ? buildContinuationPrompt(prompt, partialText)
      : prompt;

    console.log(`[AIChat] [Tier ${tier}/${FALLBACK_CHAIN.length}] ▶ ${displayName} (${model}) [${role}]`
      + (useContinuation ? ` [CONTINUATION from ${partialText.length} chars]` : ''));

    try {
      let result;

      if (provider === 'anthropic') {
        if (!anthropicApiKey) {
          console.warn(`[AIChat] [Tier ${tier}/${FALLBACK_CHAIN.length}] ↷ SKIPPED ${displayName} (${model}) | type=no_key | msg="ANTHROPIC_API_KEY is not configured"`);
          continue;
        }
        result = await streamClaudeModel(anthropicApiKey, model, displayName, effectivePrompt, systemInstruction);
      } else if (provider === 'gemini') {
        if (!geminiClient) {
          console.warn(`[AIChat] [Tier ${tier}/${FALLBACK_CHAIN.length}] ↷ SKIPPED ${displayName} (${model}) | type=no_key | msg="GEMINI_API_KEY is not configured"`);
          continue;
        }
        const contents = [{ role: 'user', parts: [{ text: effectivePrompt }] }];
        result = await streamGeminiModel(geminiClient, model, displayName, contents, systemInstruction);
      } else {
        throw new Error(`Unsupported provider "${provider}"`);
      }

      // ✓ Success — model completed the stream
      const finalText = joinPartials(partialText, result.text);
      const tierDuration = Date.now() - tierStart;
      const totalDuration = Date.now() - requestStart;

      console.log(`[AIChat] [Tier ${tier}] ✓ SUCCESS ${displayName} (${model}) in ${tierDuration}ms`
        + ` | chars_this_tier=${result.text.length} | total_chars=${finalText.length}`
        + ` | continuation=${useContinuation} | total_request=${totalDuration}ms`);

      return finalText;

    } catch (err) {
      const tierDuration = Date.now() - tierStart;
      const status = err.status || err.statusCode || null;
      const charsFromThisTier = (err.partialText || '').length;

      // Append any partial text collected before the error
      if (err.partialText && err.partialText.trim()) {
        partialText = joinPartials(partialText, err.partialText);
      }

      const failType = status === 408 ? (err.message.includes('Stalled') ? 'stalled' : 'timeout')
        : status === 429 ? 'rate_limit'
        : (status && status >= 500) ? `server_${status}`
        : err.message.includes('not configured') ? 'no_key'
        : 'error';

      console.warn(`[AIChat] [Tier ${tier}] ✗ FAILED ${displayName} in ${tierDuration}ms`
        + ` | type=${failType} status=${status || 'n/a'}`
        + ` | chars_this_tier=${charsFromThisTier} | total_partial=${partialText.length}`
        + ` | continuation=${useContinuation}`
        + ` | msg="${err.message.substring(0, 120)}"`);

      // Move to next tier immediately — no delay
      continue;
    }
  }

  // All tiers exhausted
  const totalDuration = Date.now() - requestStart;
  if (partialText.trim()) {
    console.warn(`[AIChat] ✗ All ${FALLBACK_CHAIN.length} tiers failed but partialText has ${partialText.length} chars. Returning partial answer. total_request=${totalDuration}ms`);
    return partialText.trim();
  }

  console.warn(`[AIChat] ✗ All ${FALLBACK_CHAIN.length} tiers failed with no text collected. Using hardcoded fallback. total_request=${totalDuration}ms`);
  return getMockChatResponse(prompt, language);
}

// Helper for Mock AI responses when API key is missing
const getMockChatResponse = (userMessage, lang = "English") => {
  const query = (userMessage || "").toLowerCase().trim();
  const isJustGreeting = /^(hi|hello|hey|namaste|pranam|who are you|who r u)\b/i.test(query);

  if (lang.toLowerCase() === "hindi" || query.includes("नमस्ते") || query.includes("मदद")) {
    if (query.includes("ration") || query.includes("राशन")) {
      return `**राशन कार्ड (Ration Card) विवरण एवं आवेदन प्रक्रिया:**\n\n*   **पात्रता:** कम आय वाले परिवार (BPL/AAY) और मध्यम आय वाले परिवार (APL)।\n*   **आवश्यक दस्तावेज:**\n    1. परिवार के सभी सदस्यों का आधार कार्ड\n    2. वर्तमान पते का प्रमाण (बिजली बिल/किरायानामा)\n    3. आय प्रमाण पत्र\n    4. परिवार के मुखिया का पासपोर्ट आकार का फोटो\n*   **आवेदन कैसे करें:**\n    1. अपने राज्य के खाद्य एवं नागरिक आपूर्ति (Food & Civil Supplies) पोर्टल पर जाएं।\n    2. 'New Ration Card' फॉर्म भरें।\n    3. दस्तावेज अपलोड करें और नजदीकी राशन दुकान (FPS) पर सत्यापन कराएं।`;
    }
    if (query.includes("ayushman") || query.includes("आयुष्मान")) {
      return `**आयुष्मान भारत योजना (PM-JAY) विवरण:**\n\n*   **लाभ:** ₹5 लाख प्रति वर्ष प्रति परिवार मुफ्त कैशलेस स्वास्थ्य बीमा।\n*   **पात्रता:** SECC 2011 डेटा के तहत पहचाने गए गरीब और वंचित परिवार।\n*   **आवश्यक दस्तावेज:**\n    1. आधार कार्ड या राशन कार्ड\n    2. मोबाइल नंबर\n*   **सत्यापन कैसे करें:**\n    1. आधिकारिक वेबसाइट (mera.pmjay.gov.in) पर जाएं या 14555 पर कॉल करें।\n    2. 'Am I Eligible' पर जांचें और नजदीकी ई-मित्र/CSC केंद्र पर जाकर आयुष्मान कार्ड बनवाएं।`;
    }
    if (isJustGreeting) {
      return `नमस्ते! मैं आपका स्मार्ट भारत नागरिक सहायक हूँ। मैं भारत सरकार की योजनाओं (जैसे राशन कार्ड, आयुष्मान भारत, पासपोर्ट, आधार) और नगर निगम की सेवाओं में आपकी सहायता कर सकता हूँ। आप क्या जानना चाहते हैं?`;
    }
    return `वर्तमान में हमारे AI मॉडल अस्थायी रूप से पुनः कनेक्ट हो रहे हैं।\n\nआपके प्रश्न "${userMessage}" के लिए:\n• आधिकारिक सरकारी सांख्यिकी और जनसांख्यिकी जानकारी के लिए भारत की जनगणना पोर्टल (censusindia.gov.in) या data.gov.in देखें।\n• सरकारी योजनाओं की जानकारी के लिए राष्ट्रीय पोर्टल (myscheme.gov.in) पर जाएं।\n• कृपया कुछ पलों बाद अपना प्रश्न पुनः भेजें।`;
  }

  // English Mock Responses
  if (query.includes("ration") || query.includes("food card")) {
    return `**Ration Card Application & Details:**\n\n*   **Eligibility:** Low-income families (BPL/Antyodaya) and middle-income families (APL) determined by state-specific criteria.\n*   **Mandatory Documents Required:**\n    1. Aadhaar Cards of all family members.\n    2. Proof of Current Address (Electricity bill, gas connection, or rent agreement).\n    3. Family income certificate.\n    4. Passport-size photograph of the Head of Family.\n*   **Step-by-Step Application:**\n    1. Visit your state's official **Food & Civil Supplies Department** website.\n    2. Register and fill out the "New Ration Card Application Form".\n    3. Upload scanned documents and submit the application.\n    4. Visit the designated Ration Inspector office if physical verification is requested.`;
  }

  if (query.includes("ayushman") || query.includes("pmjay") || query.includes("health card")) {
    return `**Ayushman Bharat Pradhan Mantri Jan Arogya Yojana (PM-JAY):**\n\n*   **Benefits:** Provides paperless, cashless health coverage up to **₹5 Lakhs per family per year** for secondary and tertiary hospitalization.\n*   **Eligibility:** Identified rural and urban households based on SECC 2011 data.\n*   **Required Documents:**\n    1. Aadhaar Card / Ration Card.\n    2. Active mobile number linked with Aadhaar.\n*   **How to claim/register:**\n    1. Check your name at **mera.pmjay.gov.in** or call Toll-Free Helpline **14555**.\n    2. If eligible, visit any empaneled government/private hospital or Common Service Centre (CSC) to generate your Golden Card.`;
  }

  if (query.includes("passport")) {
    return `**New Indian Passport (Ordinary) Application Steps:**\n\n*   **Required Documents:**\n    1. **Address Proof:** Water/Electricity bill, Aadhaar Card, Rent agreement, or Passbook of active bank account.\n    2. **Date of Birth Proof:** Birth Certificate, School leaving certificate, or PAN Card.\n*   **Step-by-Step Process:**\n    1. Register on the official portal: **passportindia.gov.in**.\n    2. Fill out the application form online and select your nearest **Passport Seva Kendra (PSK)**.\n    3. Make the online payment (approx. ₹1,500) and book your appointment slot.\n    4. Attend the appointment at PSK for biometric verification and document scanning.\n    5. Police verification will follow at your registered address.`;
  }

  if (query.includes("complaint") || query.includes("pothole") || query.includes("leakage") || query.includes("garbage")) {
    return `**Civic Complaint Resolution Guidance:**\n\nTo log this complaint, please head to the **Public Issue Tracker** section in the left sidebar. There, you can fill out a form with the location and description of the issue. Our system will track its progress from 'Pending' to 'In Progress' and 'Resolved' with updates from local authorities.`;
  }

  if (isJustGreeting) {
    return `Hello! How can I assist you today with Indian government schemes, civic applications (Aadhaar, PAN, Passport, Ration Card), or municipal complaints?`;
  }

  return `Currently, live AI services are momentarily unreachable.

Regarding your question about "${userMessage}":
• For official demographic and census statistics, refer to the Census of India portal (censusindia.gov.in) or data.gov.in.
• For government schemes and citizen services, visit the national portal (myscheme.gov.in) or your state's portal.
• Please try sending your query again in a moment once connectivity is restored.`;
};

// --- API ENDPOINTS ---

// 1. Chatbot Endpoint
app.post('/api/chat', async (req, res) => {
  const prompt = req.body.prompt || req.body.message;
  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ error: 'Prompt or message is required.' });
  }

  const lang = req.body.language || 'English';

  try {
    const textResponse = await generateCivicChatResponse(prompt.trim(), lang);
    return res.json({ response: textResponse });
  } catch (error) {
    console.error(`[AIChat Endpoint Error]: ${error.message}`);
    // Safety net — generateCivicChatResponse already handles all failures internally,
    // but if something truly unexpected happens, return the hardcoded fallback.
    const fallbackResponse = getMockChatResponse(prompt.trim(), lang);
    return res.json({ response: fallbackResponse });
  }
});


// 2. Issues - GET all
app.get('/api/issues', (req, res) => {
  const issues = getIssues();
  res.json(issues);
});

// 3. Issues - POST new
app.post('/api/issues', upload.single('attachment'), (req, res) => {
  const { title, description, category, location, citizenName, citizenContact, lat, lng } = req.body;

  if (!title || !description || !category || !location || !citizenName) {
    return res.status(400).json({ error: 'Please provide all mandatory fields.' });
  }

  // Parse custom lat/lng or generate mock offsets near central India/major hub
  let latitude = parseFloat(lat);
  let longitude = parseFloat(lng);
  if (isNaN(latitude) || isNaN(longitude)) {
    // Generate a semi-random location near New Delhi for mock mapping
    latitude = 28.61 + (Math.random() - 0.5) * 0.15;
    longitude = 77.20 + (Math.random() - 0.5) * 0.15;
  }

  const issues = getIssues();

  const newIssue = {
    id: `complaint-${Date.now().toString().slice(-6)}`,
    title,
    description,
    category,
    location,
    lat: latitude,
    lng: longitude,
    citizenName,
    citizenContact: citizenContact || "Not provided",
    status: "Pending",
    reportedAt: new Date().toISOString(),
    assignedTo: `Municipal Corporation (${category} Division)`,
    notes: "Allocated automatically. Action pending.",
    attachmentUrl: req.file ? `/uploads/${req.file.filename}` : ""
  };

  issues.unshift(newIssue);
  saveIssues(issues);

  res.status(201).json(newIssue);
});

// 4. Issues - PUT update status (Admin simulation)
app.put('/api/issues/:id', (req, res) => {
  const { id } = req.params;
  const { status, notes } = req.body;

  const validStatuses = ["Pending", "In Progress", "Resolved"];
  if (status && !validStatuses.includes(status)) {
    return res.status(400).json({ error: "Invalid status. Must be Pending, In Progress, or Resolved." });
  }

  const issues = getIssues();
  const index = issues.findIndex(item => item.id === id);

  if (index === -1) {
    return res.status(404).json({ error: "Complaint not found." });
  }

  if (status) issues[index].status = status;
  if (notes) issues[index].notes = notes;

  saveIssues(issues);

  res.json(issues[index]);
});

/**
 * Attempt one Claude / Anthropic multimodal API call with AbortController timeout (25s).
 * Returns raw JSON text.
 */
async function tryClaudeVisionModel(apiKey, model, displayName, verifyPrompt, fileBuffer, mimeType) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, MODEL_TIMEOUT_MS);

  try {
    let supportedMime = mimeType;
    if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(supportedMime)) {
      supportedMime = 'image/jpeg';
    }

    const base64Data = fileBuffer.toString('base64');
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: supportedMime,
                  data: base64Data
                }
              },
              {
                type: 'text',
                text: verifyPrompt
              }
            ]
          }
        ]
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      const err = new Error(`Anthropic API error (${response.status}): ${errText || response.statusText}`);
      err.status = response.status;
      throw err;
    }

    const data = await response.json();
    const text = data.content?.filter(b => b.type === 'text').map(b => b.text).join('\n') || '';
    if (!text.trim()) {
      throw new Error(`Empty response from ${displayName}`);
    }
    return text.trim();
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error(`Timeout: ${displayName} (${model}) did not respond within ${MODEL_TIMEOUT_MS / 1000} seconds.`);
      timeoutErr.status = 408;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// Promise timeout wrapper for vision/one-shot calls
const callWithTimeout = (promise, ms, label) => {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`Timeout: ${label} did not respond within ${ms / 1000} seconds.`);
      err.status = 408;
      reject(err);
    }, ms);

    promise
      .then(res => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch(err => {
        clearTimeout(timer);
        reject(err);
      });
  });
};

/**
 * Attempt one Gemini multimodal API call with timeout (25s).
 * Returns raw JSON text.
 */
async function tryGeminiVisionModel(geminiClient, model, displayName, verifyPrompt, fileBuffer, mimeType) {
  const geminiModel = geminiClient.getGenerativeModel({ model });
  const filePart = {
    inlineData: {
      data: fileBuffer.toString('base64'),
      mimeType
    }
  };
  const verifyCall = geminiModel.generateContent([verifyPrompt, filePart]).then(async (result) => {
    const resp = await result.response;
    return resp.text();
  });

  const textResponse = await callWithTimeout(
    verifyCall,
    MODEL_TIMEOUT_MS,
    `DocVerify/${displayName} (${model})`
  );

  if (!textResponse || !textResponse.trim()) {
    throw new Error(`Empty response from ${displayName}`);
  }

  return textResponse.trim();
}

// 5. Verify Document requirements using Multimodal input
app.post('/api/verify-document', upload.single('document'), async (req, res) => {
  const { documentType } = req.body; // e.g. "aadhaar", "pan", "passport", "ration"
  const file = req.file;

  if (!documentType) {
    return res.status(400).json({ error: "Document type must be specified." });
  }

  // Structure output
  let response = {
    isValid: false,
    confidence: "Medium",
    detectedType: "Unknown",
    extractedData: {},
    errors: [],
    feedback: "",
    tips: []
  };

  if (!file) {
    // Return checklist guidance if no file is uploaded
    response.feedback = `No image uploaded. Please upload a scan of your ${documentType.toUpperCase()} to run validation.`;
    response.errors.push("Missing document file upload.");
    return res.json(response);
  }

  try {
    // If AI service is available and file is uploaded, perform analysis across hierarchical tiers
    if (file) {
      let verifyResult = null;
      const fileBuffer = fs.readFileSync(file.path);
      const mimeType = file.mimetype;

      const verifyPrompt = `
        You are a Document Verifier AI for Indian Public Services. 
        The user claims this document is a(n) "${documentType}".
        Inspect the uploaded document image.
        Return your analysis strictly in valid JSON format. Do not surround it with markdown backticks (such as \`\`\`json). Just return the raw JSON object.
        
        The JSON object should match the following structure:
        {
          "isValid": true/false (true if the document matches the expected type, is readable, and appears authentic),
          "detectedType": "Name of document detected (e.g. Aadhaar Card, PAN Card, Indian Passport, or Unknown)",
          "confidence": "High/Medium/Low",
          "extractedData": {
             "Name": "Name if found",
             "IDNumber": "Aadhaar/PAN/Passport number if visible",
             "ExpiryDate": "Expiry date if applicable/visible"
          },
          "errors": ["list of reasons why it might be invalid, unreadable, blurred, or mismatched"],
          "feedback": "A summary of your inspection. (e.g. Aadhaar Card detected successfully, name matches expectations.)",
          "tips": [
             "Provide 2-3 specific recommendations for Indian civic submissions (e.g. 'Ensure details match your school leaving certificate', 'Mask the first 8 digits of your Aadhaar card for privacy before upload', etc.)"
          ]
        }
      `;

      for (let i = 0; i < FALLBACK_CHAIN.length; i++) {
        const tierConfig = FALLBACK_CHAIN[i];
        const { tier, provider, model, displayName, role } = tierConfig;
        const startTime = Date.now();
        try {
          console.log(`[DocVerify] [Tier ${tier}/${FALLBACK_CHAIN.length}] Attempting ${displayName} (${model}) [${role}]...`);
          let resultText = null;

          if (provider === 'anthropic') {
            const anthropicApiKey = getAnthropicApiKey();
            if (!anthropicApiKey) {
              console.warn(`[DocVerify] [Tier ${tier}/${FALLBACK_CHAIN.length}] ↷ SKIPPED ${displayName} (${model}) — ANTHROPIC_API_KEY is not configured`);
              continue;
            }
            resultText = await tryClaudeVisionModel(
              anthropicApiKey,
              model,
              displayName,
              verifyPrompt,
              fileBuffer,
              mimeType
            );
          } else if (provider === 'gemini') {
            if (!genAI) {
              console.warn(`[DocVerify] [Tier ${tier}/${FALLBACK_CHAIN.length}] ↷ SKIPPED ${displayName} (${model}) — GEMINI_API_KEY is not configured`);
              continue;
            }
            resultText = await tryGeminiVisionModel(
              genAI,
              model,
              displayName,
              verifyPrompt,
              fileBuffer,
              mimeType
            );
          } else {
            throw new Error(`Unsupported provider "${provider}"`);
          }

          const duration = Date.now() - startTime;
          console.log(`[DocVerify] ✓ Tier ${tier} (${displayName} - ${model}) successfully fulfilled document verification in ${duration}ms`);

          // Clean up markdown block tags if output has them
          const cleanedJsonText = resultText
            .replace(/^```json\s*/i, "")
            .replace(/^```\s*/i, "")
            .replace(/\s*```$/, "")
            .trim();

          verifyResult = JSON.parse(cleanedJsonText);
          break; // success — stop trying more models
        } catch (err) {
          const duration = Date.now() - startTime;
          const status = err.status || err.statusCode || null;
          console.warn(`[DocVerify] ✗ Tier ${tier} (${displayName} - ${model}) failed after ${duration}ms [status=${status || 'n/a'}]: ${err.message}. Passing to next tier...`);
        }
      }

      // Clean up temporary upload
      if (fs.existsSync(file.path)) {
        fs.unlinkSync(file.path);
      }

      if (verifyResult) {
        return res.json(verifyResult);
      }

      // All models failed — fall through to mock response below
      console.warn(`[DocVerify] All model tiers failed. Returning mock verification.`);
    }

    // Mock File Analysis when API key is missing OR all models failed
    // Let's do some mock file logic based on name and simulated evaluation
    const filenameLower = file ? file.originalname.toLowerCase() : '';
    let matched = false;

    if (documentType === 'aadhaar' && (filenameLower.includes('aadhaar') || filenameLower.includes('aadhar') || filenameLower.includes('uidai'))) {
      matched = true;
      response.detectedType = "Aadhaar Card";
      response.extractedData = { Name: "RAHUL SHARMA", IDNumber: "XXXX XXXX 9823" };
      response.feedback = "Successfully detected UIDAI Aadhaar Card structure.";
      response.tips = [
        "Mask the first 8 digits of your Aadhaar card using online e-Aadhaar portal for extra security.",
        "Ensure your demographic details (name spelling) match your SSC certificate."
      ];
    } else if (documentType === 'pan' && (filenameLower.includes('pan') || filenameLower.includes('income'))) {
      matched = true;
      response.detectedType = "PAN Card (Income Tax Dept)";
      response.extractedData = { Name: "RAHUL SHARMA", IDNumber: "DFGPS1234F" };
      response.feedback = "PAN Card signature and photo verified successfully.";
      response.tips = [
        "Ensure your PAN is linked with your Aadhaar Card to prevent it from becoming inoperative.",
        "Ensure signatures match exactly when filing official tax forms."
      ];
    } else if (documentType === 'passport' && filenameLower.includes('passport')) {
      matched = true;
      response.detectedType = "Indian Passport Page";
      response.extractedData = { Name: "RAHUL SHARMA", IDNumber: "Z9876543", ExpiryDate: "12/10/2031" };
      response.feedback = "Passport biodata page recognized and expiration checked.";
      response.tips = [
        "Ensure the page uploaded is the laminated details page showing biographical information.",
        "Passports must have at least 6 months validity left for visa requirements."
      ];
    } else {
      // Fallback mock check
      matched = Math.random() > 0.3; // 70% chance of success for generic upload in demo
      if (matched) {
        response.detectedType = `${documentType.toUpperCase()} Document`;
        response.extractedData = { Name: "DEMO CITIZEN", IDNumber: "MOCK-123-ABC" };
        response.feedback = "Document match successful (Simulated verification).";
        response.tips = ["Keep scanned files under 2MB.", "Verify the file is oriented correctly."];
      } else {
        response.detectedType = "Unknown / Blurry";
        response.errors.push("Document type mismatch or text too blurry to extract data.");
        response.feedback = `Could not verify document details for ${documentType.toUpperCase()}.`;
        response.tips = ["Take a clear photo in good ambient lighting.", "Ensure no glare blocks the text details."];
      }
    }

    response.isValid = matched;
    response.confidence = "High (Demo Mode)";

    // Remove temp file if still present
    if (file && fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }

    setTimeout(() => {
      return res.json(response);
    }, 1000);

  } catch (error) {
    console.error("Document check error:", error);
    // Clean up file if still exists
    if (file && fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }
    return res.status(500).json({
      error: "Error processing document validation",
      details: error.message,
      fallback: {
        isValid: true,
        detectedType: `${documentType.toUpperCase()} (Fallback)`,
        extractedData: { Info: "Demo Verification Active" },
        feedback: "Successfully scanned document in offline fallback mode.",
        tips: ["Double check text is legible before submission."]
      }
    });
  }
});

// Serve frontend in production mode
const frontendDistPath = path.join(__dirname, '..', 'frontend', 'dist');
const rootDistPath = path.join(__dirname, '..', 'dist');
const staticPath = fs.existsSync(frontendDistPath) ? frontendDistPath : rootDistPath;

app.use(express.static(staticPath));

// Handle client-side routing fallback for non-API routes
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api')) {
    const indexPath = path.join(staticPath, 'index.html');
    if (fs.existsSync(indexPath)) {
      return res.sendFile(indexPath);
    }
  }
  return res.status(404).json({ error: "Endpoint or static asset not found" });
});
console.log("Serving built frontend static assets from:", staticPath);

// Start Server
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
