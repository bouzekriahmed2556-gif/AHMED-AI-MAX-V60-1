import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Convert the module URL to a native filesystem path. URL.pathname is not
// Windows-safe (it can produce paths such as C:\C:\...).
const root = path.dirname(fileURLToPath(import.meta.url));
const read = p => fs.readFileSync(path.resolve(root, p), 'utf8');
const backend=read('src/index.js');
const html=read('public/index.html');
const robot=read('public/avatar-2d.js');
const css=read('public/styles-v27.css');
const pkg=JSON.parse(read('package.json'));
assert.match(backend,/nvidia,sambanova,openrouter,cloudflare/);
assert.match(backend,/gemini-3\.8-flash/);
assert.match(backend,/url\.pathname === \"\/api\/voice\"/);
assert.match(backend,/GEMINI_TTS_ENABLED/);
assert.match(backend,/gemini-3\.8-flash-tts/);
assert.match(backend,/NVIDIA is the default primary model/);
assert.match(backend,/geminiTimeoutMs: forgeRequest \? 110_000 : 120_000/);
assert.match(backend,/fallbackBudgetMs: 180_000/);
assert.match(backend,/name !== "cloudflare"/);
assert.match(html,/styles-v27\.css/);
assert.match(html,/maxAtelier/);
assert.match(html,/data-robot-hit="head"/);
assert.match(html,/data-robot-hit="chest"/);
assert.match(html,/avatar-2d\.js/);
assert.match(robot,/MAX Atelier/);
assert.match(robot,/localStorage\.setItem/);
assert.match(robot,/requestRobotSpeech/);
assert.match(robot,/\/api\/voice/);
assert.doesNotMatch(robot,/membershipButton|premium|subscribed|يتطلب اشتراكاً/);
assert.match(robot,/جميع عناصر MAX Atelier مجانية ومتاحة لكل الحسابات/);
assert.match(css,/max-shop-grid/);
assert.match(css,/maxTouchReact/);
assert.ok(fs.existsSync(path.resolve(root, 'migrations/0008_v27_gemini_first.sql')));
assert.equal(pkg.version,'60.1.0');
console.log('V27 BOSS checks passed.');
