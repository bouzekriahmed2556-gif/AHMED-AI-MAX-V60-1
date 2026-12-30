import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isCasualGreeting, runModel } from "./src/index.js";


// Prove the required final synthesis route calls NVIDIA only (without a live key).
const originalFetch = globalThis.fetch;
let capturedNvidiaRequest = null;
globalThis.fetch = async (url, init) => {
  capturedNvidiaRequest = { url: String(url), headers: init.headers, body: JSON.parse(init.body) };
  return new Response(JSON.stringify({
    model: "nvidia/nemotron-3.5-lightning-30b-a3b",
    choices: [{ message: { role: "assistant", content: "NVIDIA synthesized answer" } }]
  }), { status: 200, headers: { "content-type": "application/json" } });
};
try {
  const result = await runModel({
    NVIDIA_API_KEY: "nvidia-test-secret",
    NVIDIA_MODEL: "nvidia/nemotron-3.5-lightning-30b-a3b",
    AI_PROVIDER_ORDER: "gemini,nvidia,sambanova,openrouter,cloudflare"
  }, [
    { role: "system", content: "Synthesize evidence" },
    { role: "user", content: "Use the retrieved Google sources to answer." }
  ], { onlyProviders: ["nvidia"], maxTokens: 100, taskType: "general" });
  assert.equal(result.provider, "nvidia");
  assert.equal(result.answer, "NVIDIA synthesized answer");
  assert.equal(capturedNvidiaRequest.url, "https://integrate.api.nvidia.com/v1/chat/completions");
  assert.equal(capturedNvidiaRequest.body.model, "nvidia/nemotron-3.5-lightning-30b-a3b");
} finally {
  globalThis.fetch = originalFetch;
}

// Casual conversation must not trigger Google searches.
for (const greeting of [
  "مرحبا", "مرحباً!", "السلام عليكم", "السلام عليكم ورحمة الله وبركاته",
  "كيف حالك؟", "شكراً", "Hello", "Good morning", "Bonjour", "Ça va ?"
]) assert.equal(isCasualGreeting(greeting), true, `${greeting} should be treated as casual`);

// Substantive requests must continue to the Google grounding path.
for (const request of [
  "ما آخر أخبار الذكاء الاصطناعي؟", "ابحث عن أسعار الذهب اليوم",
  "اشرح الأتمتة الصناعية", "Compare the latest NVIDIA GPUs"
]) assert.equal(isCasualGreeting(request), false, `${request} must not be treated as a greeting`);

const worker = await readFile(new URL("./src/index.js", import.meta.url), "utf8");
const app = await readFile(new URL("./public/app.js", import.meta.url), "utf8");
const version = JSON.parse(await readFile(new URL("./public/version.json", import.meta.url), "utf8"));

assert.equal(version.version, "60.1.0");
assert.match(worker, /onlyProviders: \["nvidia"\]/);
assert.match(worker, /NVIDIA غير متاح لصياغة الإجابة/);
assert.match(worker, /result\.provider = "AHMED AI · NVIDIA"/);
assert.match(worker, /if \(providerMode === "ahmed" && !hasImageInput && useResearch\)/);
assert.match(worker, /const useResearch = !casualGreeting &&/);
assert.match(app, /providerMode:'ahmed'/);
assert.match(app, /liveBrain:true/);
assert.doesNotMatch(app, /127\.0\.0\.1:11435\/chat/);

console.log("V32 automatic hybrid tests passed: default Google grounding + NVIDIA synthesis + no-search greetings.");
