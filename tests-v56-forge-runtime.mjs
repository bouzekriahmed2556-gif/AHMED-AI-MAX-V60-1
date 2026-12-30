import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const app = await readFile('./public/app.js', 'utf8');
const start = app.indexOf('function hasForgeTestFile');
const end = app.indexOf('\nfunction extractForgeSummary', start);
const previewStart = app.indexOf('function buildSandboxPreview');
const previewEnd = app.indexOf('\nasync function smokeTestBrowserProject', previewStart);
assert.ok(start >= 0 && end > start && previewStart >= 0 && previewEnd > previewStart);
const source = app.slice(start, end);
const preview = app.slice(previewStart, previewEnd);
const context = vm.createContext({ TextEncoder, Uint8Array, ArrayBuffer, Map, Set, JSON, String, RegExp, Math, Blob, URL, btoa: value => Buffer.from(value, 'binary').toString('base64'), encodeURIComponent });
vm.runInContext(`function officeBytes(v){return new TextEncoder().encode(String(v??''))}\n${source}\n${preview}\nthis.validate=validateGeneratedProject;this.complete=completeForgeDocumentation;this.preview=buildSandboxPreview;`, context);

const staticSite = [
  ['index.html', `<!doctype html><html><head><link rel="stylesheet" href="/assets/site.css"></head><body><img src="/assets/brand.svg"><button onclick="document.body.dataset.clicked='yes'">Run</button></body></html>`],
  ['assets/site.css', `body{background-image:url('./brand.svg')}`],
  ['assets/brand.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#08f"/></svg>`],
  ['README.md', '# Static site'], ['tests/acceptance.md', '# Open the page'],
];
const staticResult = context.validate(staticSite, { kind: 'website', stack: 'static' });
assert.equal(staticResult.ok, true, staticResult.errors.join('; '));
const previewHtml = context.preview(staticSite, 'static', 'qa-token-56');
assert.match(previewHtml, /onclick="document\.body\.dataset\.clicked='yes'"/);
assert.match(previewHtml, /data:image\/svg\+xml/);
assert.match(previewHtml, /MAX_PROJECT_QA/);

const brokenAsset = staticSite.map(([p,c]) => [p, p === 'assets/site.css' ? "body{background:url('missing.png')}" : c]);
const brokenResult = context.validate(brokenAsset, { kind: 'website', stack: 'static' });
assert.ok(brokenResult.errors.some(e => e.includes('أصل CSS')));

const browserGame = [
  ['index.html', '<!doctype html><html><body><canvas id="game"></canvas><script src="game.js"></script></body></html>'],
  ['game.js', 'const canvas=document.querySelector("#game");canvas.width=640;canvas.height=360;'],
  ['README.md', '# Game'], ['tests/acceptance.md', '# Start and play'],
];
assert.equal(context.validate(browserGame, { kind: 'game', stack: 'game-browser' }).ok, true);

const godot = [
  ['project.godot', '[application]\nconfig/name="MAX Game"\nrun/main_scene="res://main.tscn"'],
  ['main.tscn', '[gd_scene load_steps=2 format=3]\n[node name="Main" type="Node2D"]'],
  ['scripts/player.gd', 'extends Node2D\nfunc _ready():\n    pass'],
  ['README.md', '# Godot'], ['tests/acceptance.md', '# Run project'],
];
assert.equal(context.validate(godot, { kind: 'game', stack: 'game-godot' }).ok, true);
assert.ok(context.validate([...godot, ['.env', 'SECRET=x']], { kind: 'game', stack: 'game-godot' }).errors.some(e => e.includes('مسار ملف غير آمن')));

const missingDocs = context.complete([['index.html', '<main>Hi</main>'], ['app.js', 'console.log(1)']], { kind: 'website', stack: 'static' });
assert.ok(missingDocs.some(([p]) => p === 'README.md'));
assert.ok(missingDocs.some(([p]) => p === 'tests/acceptance.md'));
assert.match(missingDocs.find(([p]) => p === 'tests/acceptance.md')[1], /manual checks, not a claim/i);

console.log('V56 Forge runtime acceptance passed: static HTML/CSS without JS, safe preview with preserved controls and inlined SVG, local asset failures, browser game contract, native Godot structure, secret rejection and honest manual acceptance docs.');
