import { readFile } from "node:fs/promises";

const token = process.env.GITHUB_TOKEN;
const apiKey = process.env.GEMINI_API_KEY;
const [owner, repo] = (process.env.GITHUB_REPOSITORY || "").split("/");
const base = process.env.BASE_BRANCH || "main";
if (!token || !apiKey || !owner || !repo) throw new Error("Missing required GitHub/Gemini environment.");
const api = "https://api.github.com";
async function gh(path, options = {}) {
  const r = await fetch(api + path, { ...options, headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", ...(options.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${JSON.stringify(j).slice(0, 1000)}`);
  return j;
}
async function askGemini(messages) {
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const system = messages.find(m => m.role === "system")?.content || "";
  const user = messages.filter(m => m.role !== "system").map(m => m.content).join("\n\n");
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature: 0.55, maxOutputTokens: 16000, responseMimeType: "application/json" }
    })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${JSON.stringify(j).slice(0, 1200)}`);
  const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("").trim();
  if (!text) throw new Error("Gemini returned no candidate text: " + JSON.stringify(j.promptFeedback || {}));
  try { return JSON.parse(text); }
  catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      try { return JSON.parse(match[0]); } catch {}
    }
    throw new Error("Gemini did not return valid JSON: " + text.slice(0, 1000));
  }
}
const repoInfo = await gh(`/repos/${owner}/${repo}`);
const repairPrNumber = process.env.AUTOPILOT_REPAIR_PR_NUMBER || "";
let repairPr = null;
if (repairPrNumber) {
  repairPr = await gh(`/repos/${owner}/${repo}/pulls/${repairPrNumber}`);
  if (repairPr.state !== "open") throw new Error("Repair target PR is not open.");
  const comparison = await gh(`/repos/${owner}/${repo}/compare/${encodeURIComponent(repairPr.base.ref)}...${encodeURIComponent(repairPr.head.ref)}`);
  if (Number(comparison.ahead_by || 0) >= 4) {
    console.log("Repair limit reached for PR #" + repairPr.number + ". No further automatic commits will be made.");
    process.exit(0);
  }
} else {
  const openPulls = await gh(`/repos/${owner}/${repo}/pulls?state=open&base=${encodeURIComponent(base)}&per_page=100`);
  const pendingAutopilot = openPulls.find(pr => String(pr.head?.ref || "").startsWith("autopilot/"));
  if (pendingAutopilot) {
    console.log("Autopilot cycle skipped: PR #" + pendingAutopilot.number + " is already awaiting validation/merge: " + pendingAutopilot.html_url);
    process.exit(0);
  }
}
const workingBranch = repairPr ? repairPr.head.ref : base;
const ref = await gh(`/repos/${owner}/${repo}/git/ref/heads/${workingBranch}`);
const baseSha = ref.object.sha;
const commit = await gh(`/repos/${owner}/${repo}/git/commits/${baseSha}`);
const tree = await gh(`/repos/${owner}/${repo}/git/trees/${commit.tree.sha}?recursive=1`);
const allEntries = (tree.tree || []).filter(x => x.type === "blob");
const inventory = allEntries.filter(x => (/^(src|public|tests|docs)\//.test(x.path) || /^tests-[^/]+\.mjs$/.test(x.path)) && !/\.(png|jpg|jpeg|webp|svg|woff2?|mp4|zip)$/i.test(x.path)).map(x => `${x.path} (${x.size} bytes)`).slice(0, 260).join("\n");
const wanted = ["README_V60_AR.md", "package.json", "src/index.js", "public/index.html", "public/app.js", "public/styles.css", "public/styles-v60.css", "tests-v60-genesis.mjs", "tests-v60-1-render-cloud.mjs"];
const files = [];
for (const path of wanted) {
  const entry = allEntries.find(x => x.path === path);
  if (!entry || entry.size > 800000) continue;
  const file = await gh(`/repos/${owner}/${repo}/contents/${path}?ref=${workingBranch}`);
  const content = Buffer.from(file.content || "", "base64").toString("utf8");
  const limit = path === "src/index.js" || path === "public/app.js" ? 26000 : path.endsWith(".html") ? 12000 : path.endsWith(".css") ? 9000 : 10000;
  files.push({ path, content: content.slice(0, limit) });
}
let testReport = "No pre-generation test report was supplied.";
try { testReport = (await readFile("autopilot-test-summary.txt", "utf8")).slice(0, 14000); } catch {}
const prompt = repairPr
  ? `You are AHMED AI MAX repair engineer. This PR failed its automated tests. Use the exact failure log below to identify the root cause and make the smallest correct repair. Do not add unrelated features. Return JSON only: {"title":"...","summary":"...","files":[{"path":"src/... or public/... or tests/... or docs/...","content":"complete file content"}]}. Max 3 files. Only use paths under src/, public/, tests/, docs/. Never touch package.json, lockfiles, auth, billing, migrations, secrets, deployment config, or production data. If the failure cannot be fixed safely, return an empty files array. Failure report:\n${testReport}`
  : `You are the lead engineer for the real AHMED AI MAX V60.1 product. Every scheduled cycle must inspect the supplied real product source, identify a concrete user-facing weakness or missing capability, and implement ONE meaningful improvement in actual product code. Do not spend cycles changing Autopilot, workflow, documentation alone, or tests alone. Prefer a small complete feature or real bug fix with a regression test. Never invent existing APIs or claim an integration works without implementing and testing it. Return JSON only: {"title":"...","summary":"...","files":[{"path":"src/... or public/... or tests/... or docs/...","content":"complete file content"}]}. Max 3 files. Only use paths under src/, public/, tests/, docs/. Never touch package.json, lockfiles, auth, billing, migrations, secrets, deployment config, or production data. No fake buttons, mock success, invented APIs, or untestable claims. If insufficient context, return an empty files array. Repo default branch: ${repoInfo.default_branch}. Codebase inventory:\n${inventory}\nPre-generation regression report:\n${testReport}`;
const proposal = await askGemini([{ role: "system", content: "You are a careful senior product engineer. Return valid JSON only." }, { role: "user", content: prompt + "\n\n" + files.map(f => "FILE " + f.path + "\n" + f.content).join("\n---\n") }]);
if (!Array.isArray(proposal.files) || proposal.files.length === 0) { console.log("No safe change proposed: " + (proposal.summary || "no proposal")); process.exit(0); }
if (proposal.files.length > 3) throw new Error("Too many files proposed.");
if (!repairPr) {
  const hasProductCode = proposal.files.some(f => /^(src|public)\//.test(f.path));
  const hasTest = proposal.files.some(f => /^(tests\/|tests-[^/]+\.mjs$)/.test(f.path));
  if (!hasProductCode || !hasTest) throw new Error("Rejected: every product evolution must change real src/public code and add or update a regression test.");
}
for (const f of proposal.files) { if (!/^(src|public|tests|docs)\/[A-Za-z0-9_./-]+$/.test(f.path) || f.path.includes("..") || typeof f.content !== "string") throw new Error("Unsafe file proposal: " + f.path); }
const branch = repairPr ? workingBranch : "autopilot/evolve-" + new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
if (!repairPr) {
  await gh(`/repos/${owner}/${repo}/git/refs`, { method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: baseSha }) });
}
const treeItems = [];
for (const f of proposal.files) { const blob = await gh(`/repos/${owner}/${repo}/git/blobs`, { method: "POST", body: JSON.stringify({ content: f.content, encoding: "utf-8" }) }); treeItems.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha }); }
const nextTree = await gh(`/repos/${owner}/${repo}/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: commit.tree.sha, tree: treeItems }) });
const nextCommit = await gh(`/repos/${owner}/${repo}/git/commits`, { method: "POST", body: JSON.stringify({ message: "Autopilot: " + String(proposal.title || "product evolution").slice(0, 100), tree: nextTree.sha, parents: [baseSha] }) });
await gh(`/repos/${owner}/${repo}/git/refs/heads/${branch}`, { method: "PATCH", body: JSON.stringify({ sha: nextCommit.sha, force: false }) });
if (repairPr) {
  await gh(`/repos/${owner}/${repo}/actions/workflows/ahmed-autopilot.yml/dispatches`, { method: "POST", body: JSON.stringify({ ref: branch, inputs: { pr_number: String(repairPr.number) } }) });
  console.log("Gemini committed a repair to PR #" + repairPr.number + " and dispatched validation again.");
} else {
  const pr = await gh(`/repos/${owner}/${repo}/pulls`, { method: "POST", body: JSON.stringify({ title: String(proposal.title || "AHMED AI MAX evolution").slice(0, 240), head: branch, base, body: "## Product evolution\n\n" + (proposal.summary || "Focused improvement proposed by Gemini Autopilot.") + "\n\nThe full V60 and Playwright regression suites run before merge. Protected areas remain outside the agent write scope.\n\nGenerated by AHMED AI MAX Gemini Autopilot." }) });
  await gh(`/repos/${owner}/${repo}/actions/workflows/ahmed-autopilot.yml/dispatches`, { method: "POST", body: JSON.stringify({ ref: branch, inputs: { pr_number: String(pr.number) } }) });
  console.log(`Created PR #${pr.number} and dispatched full regression validation: ${pr.html_url}`);
}
