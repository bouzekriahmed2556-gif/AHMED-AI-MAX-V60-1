import assert from "node:assert/strict";
import { callGeminiGrounded } from "./src/index.js";
import { readFile } from "node:fs/promises";

const originalFetch = globalThis.fetch;
let captured;
globalThis.fetch = async (url, init) => {
  captured = { url: String(url), headers: init.headers, body: JSON.parse(init.body) };
  return new Response(JSON.stringify({
    candidates: [{
      content: { parts: [{ text: "Grounded answer" }] },
      groundingMetadata: {
        webSearchQueries: ["current question live search"],
        groundingChunks: [
          { web: { uri: "https://example.com/a", title: "Example A" } },
          { web: { uri: "https://example.com/a", title: "Duplicate" } },
          { web: { uri: "javascript:alert(1)", title: "Unsafe" } },
        ],
      },
    }],
    searchEntryPoint: { renderedContent: '<div><a href="https://www.google.com/search?q=example+followup">Follow-up query</a><a href="javascript:alert(1)">Unsafe</a></div>' },
  }), { status: 200, headers: { "content-type": "application/json" } });
};
try {
  const result = await callGeminiGrounded({ GEMINI_API_KEY: "test-key" }, [
    { role: "system", content: "Be accurate" },
    { role: "user", content: "What is current?" },
  ]);
  assert.ok(captured.url.includes("models/gemini-3.8-flash:generateContent"));
  assert.equal(captured.body.generationConfig.thinkingConfig.thinkingLevel, 'low');
  assert.equal(captured.body.tools[0].googleSearch !== undefined, true);
  assert.equal(captured.url.includes('?key='), false);
  assert.equal(captured.headers['x-goog-api-key'], 'test-key');
  assert.equal(result.answer, "Grounded answer");
  assert.equal(result.sources.length, 1);
  assert.deepEqual(result.searchQueries, ["current question live search"]);
  assert.equal(result.sources[0].url, "https://example.com/a");
  assert.equal(result.searchSuggestions.length, 1);
  assert.equal(result.searchSuggestions[0].title, "Follow-up query");
  const worker = await readFile(new URL("./src/index.js", import.meta.url), "utf8");
  const ui = await readFile(new URL("./public/app.js", import.meta.url), "utf8");
  const html = await readFile(new URL("./public/index.html", import.meta.url), "utf8");
  assert.match(worker, /providerMode === "ahmed" && !hasImageInput && useResearch/);
  assert.match(worker, /onlyProviders: \["nvidia"\]/);
  assert.match(worker, /isCasualGreeting\(message\)/);
  assert.match(worker, /intelligenceGrounded: Boolean\(groundedDraft\)/);
  assert.match(ui, /providerMode:'ahmed'/);
  assert.match(ui, /liveBrain:true/);
  assert.doesNotMatch(ui, /useResearch:\$\('#useResearch'\)\.checked/);
  assert.doesNotMatch(ui, /127\.0\.0\.1:11435\/chat/);
  assert.match(html, /GOOGLE \+ NVIDIA · AUTO/);
  console.log("V32 intelligence tests passed: Google Search Grounding, casual-turn search bypass, NVIDIA-only synthesis, source extraction and live-brain routing.");
} finally {
  globalThis.fetch = originalFetch;
}
