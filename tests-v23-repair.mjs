import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import {
  resolveProviderCandidates,
  callProvider,
  providerConfig,
  diagnoseProviderFailure,
} from "./src/index.js";

// Image requests must have a guaranteed first-party vision path even when all vendor keys are invalid.
const mockAI = {
  calls: [],
  async run(model, input) {
    this.calls.push({ model, input });
    return { response: "الصورة واضحة: اختبار ناجح." };
  },
};
const visionEnv = {
  AI: mockAI,
  GEMINI_API_KEY: "test-gemini-secret",
  NVIDIA_API_KEY: "test-nvidia-secret",
  SAMBANOVA_API_KEY: "test-sambanova-secret",
  OPENROUTER_API_KEY: "test-openrouter-secret",
  AI_PROVIDER_ORDER: "cloudflare,gemini,nvidia,sambanova,openrouter",
};
const visionRoute = await resolveProviderCandidates(visionEnv, "vision", false, true);
assert.ok(visionRoute.ranked.includes("cloudflare"), "Cloudflare Workers AI must remain eligible for image requests");
assert.deepEqual(visionRoute.ranked, ["nvidia", "sambanova", "openrouter", "cloudflare"]);

// A user-defined text-only provider order may omit Cloudflare; image routing must restore it as a fallback.
const customTextOnlyOrder = await resolveProviderCandidates({
  AI: mockAI,
  AI_PROVIDER_ORDER: "gemini,nvidia",
}, "vision", false, true);
assert.deepEqual(customTextOnlyOrder.ranked, ["cloudflare"]);

const imageDataUrl = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/";
const imageMessages = [{
  role: "user",
  content: [
    { type: "text", text: "حلل هذه الصورة" },
    { type: "image_url", image_url: { url: imageDataUrl } },
  ],
}];
const visionResult = await callProvider(visionEnv, "cloudflare", imageMessages, {
  multimodal: true,
  maxTokens: 500,
});
assert.equal(visionResult.model, "@cf/meta/llama-4-scout-17b-16e-instruct");
assert.equal(visionResult.answer, "الصورة واضحة: اختبار ناجح.");
assert.equal(mockAI.calls.length, 1);
assert.equal(mockAI.calls[0].input.messages[0].content[1].image_url.url, imageDataUrl);
assert.equal(mockAI.calls[0].input.max_tokens, 500);

// Each configured vendor should use a vision-capable model when the caller marks the request multimodal.
assert.equal(providerConfig(visionEnv, "gemini", { multimodal: true }).model, "gemini-3.8-flash");
assert.equal(providerConfig(visionEnv, "nvidia", { multimodal: true }).model, "nvidia/nemotron-3.5-super-vl-120b-a12b");
assert.equal(providerConfig(visionEnv, "sambanova", { multimodal: true }).model, "gemma-4-31B-it");
assert.equal(providerConfig(visionEnv, "openrouter", { multimodal: true }).model, "openrouter/free");

// Verify the migrations that repair OWNER HQ are additive and safely repeatable.
const sqlite = new DatabaseSync(":memory:");
sqlite.exec(`
  CREATE TABLE users (id TEXT PRIMARY KEY);
  CREATE TABLE owner_feature_flags (
    feature_key TEXT PRIMARY KEY, enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
    updated_by TEXT, updated_at INTEGER NOT NULL
  );
`);
for (const file of [
  "0002_max_workspace.sql",
  "0003_max_orchestra.sql",
  "0004_owner_hq.sql",
  "0005_feature_rollouts.sql",
  "0006_final_expansion.sql",
  "0007_user_profiles.sql",
]) {
  const sql = await readFile(new URL(`./migrations/${file}`, import.meta.url), "utf8");
  sqlite.exec(sql);
  sqlite.exec(sql);
}
const createdTables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name);
for (const name of [
  "user_projects", "provider_task_events", "owner_settings", "owner_feature_flags", "user_quota_overrides",
  "owner_provider_controls", "owner_user_notes", "owner_feature_rollouts",
  "system_incidents", "admin_audit_logs", "security_events", "password_reset_tokens",
  "code_execution_events", "backup_runs", "backup_lock", "user_profiles",
]) {
  assert.ok(createdTables.includes(name), `Migration must create ${name}`);
}
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM owner_feature_flags WHERE feature_key IN ('max_code_execution','max_mission','max_web_search')").get().n, 3);
sqlite.prepare("INSERT INTO users (id) VALUES (?)").run("profile-test-user");
sqlite.prepare("INSERT INTO user_profiles (user_id, display_name, updated_at) VALUES (?, ?, ?)").run("profile-test-user", "Ahmed BZ", 123456);
assert.equal(sqlite.prepare("SELECT display_name FROM user_profiles WHERE user_id = ?").get("profile-test-user").display_name, "Ahmed BZ", "V23.1 display names persist independently from authentication data");

// The owner health view is deliberately limited to statuses and secret-presence booleans.
const app = await readFile(new URL("./public/app.js", import.meta.url), "utf8");
const page = await readFile(new URL("./public/index.html", import.meta.url), "utf8");
const worker = await readFile(new URL("./src/index.js", import.meta.url), "utf8");
assert.match(app, /ownerGet\('\/api\/owner\/diagnostics'\)/);
assert.match(page, /data-owner-view="health"/);
assert.match(worker, /ownerPath === "\/api\/owner\/diagnostics"/);
assert.match(worker, /owner_user_notes/);

assert.equal(diagnoseProviderFailure(401, "unauthorized", "invalid api key").code, "invalid_credentials");

console.log("PASS: V23.1 image routing, Cloudflare vision fallback, vendor vision models, repeatable D1 migrations, display-name persistence, and owner diagnostics view");
