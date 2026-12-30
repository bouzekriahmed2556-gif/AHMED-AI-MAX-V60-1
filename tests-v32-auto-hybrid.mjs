import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = async p => readFile(new URL(p, import.meta.url), 'utf8');
const [html, app, avatar, css, v27css, commandCss, sw, worker, versionText, packageText] = await Promise.all([
  read('./public/index.html'), read('./public/app.js'), read('./public/avatar-2d.js'),
  read('./public/styles.css'), read('./public/styles-v27.css'), read('./public/styles-command-center.css'), read('./public/sw.js'), read('./src/index.js'),
  read('./public/version.json'), read('./package.json'),
]);
const version = JSON.parse(versionText), pkg = JSON.parse(packageText);
assert.equal(version.version, '60.1.0');
assert.equal(pkg.version, '60.1.0');
assert.match(sw, /ahmed-ai-v60-omega-genesis/);
assert.doesNotMatch(html, /id="localBrainToggle"|id="aiEngine"|id="useResearch"/);
assert.match(html, /GOOGLE \+ NVIDIA · AUTO/);
assert.match(html, /Google Live تلقائي/);
assert.equal((html.match(/Google Live تلقائي/g)||[]).length, 1);
assert.match(app, /providerMode:'ahmed'/);
assert.match(app, /liveBrain:true/);
assert.doesNotMatch(app, /localBrainEnabled|localBrainToggle|127\.0\.0\.1:11435\/chat/);
assert.match(worker, /const useResearch = !casualGreeting &&/);
assert.match(worker, /onlyProviders: \["nvidia"\]/);
assert.match(worker, /if \(providerMode === "ahmed" && !hasImageInput && useResearch\)/);
assert.match(worker, /NVIDIA غير متاح لصياغة الإجابة/);

// Conversation scroll is kept stable during re-render and streaming; auto-follow only when already near bottom.
assert.ok(app.includes("function chatScrollElement(){return $('#chatLog')||$('#unifiedContent')}"));
assert.match(app, /function captureChatScroll\(\)/);
assert.match(app, /function restoreChatScroll\(snapshot,forceBottom=false\)/);
assert.match(app, /const userMoved=Math\.abs\(el\.scrollTop-snapshot\.top\)>28/);
assert.match(app, /const addDelta=value=>\{if\(!value\)return;received=true;assistant\.content\+=value;if\(!renderFrame\)renderFrame=requestAnimationFrame/);
assert.doesNotMatch(app, /\$\('#chatLog'\)\.scrollTop\s*=\s*\$\('#chatLog'\)\.scrollHeight/);

// Settings and membership overlays do not collapse the sidebar; Escape closes the overlay first.
const settingsFn = app.match(/function settings\(open\)\{([^}]+)\}/)?.[1] || '';
const membershipFn = app.match(/function membership\(open\)\{([^}]+)\}/)?.[1] || '';
assert.doesNotMatch(settingsFn, /closeSidebar/);
assert.doesNotMatch(membershipFn, /closeSidebar/);
assert.match(app, /if\(!\$\('#settingsOverlay'\)\.hidden\)\{settings\(false\);return\}/);
assert.match(css, /\.settings-overlay\{z-index:80\}/);

// All ten real SVG cosmetic elements are free and selectable for every account.
const ids = [...avatar.matchAll(/\{id:'([^']+)'/g)].map(x => x[1]);
assert.equal(ids.length, 23);
assert.doesNotMatch(avatar, /premium|subscribed|يتطلب اشتراكاً|المشتركين/);
assert.match(avatar, /max-shop-open/);
assert.match(commandCss, /\.max-shop-grid:not\(\[hidden\]\)/);
assert.match(commandCss, /\.workspace-main-grid\.shop-open/);
assert.doesNotMatch(commandCss, /\.max-shop-grid, \.max-shop-note \{ display: none !important; \}/);
assert.match(avatar, /جميع عناصر MAX Atelier مجانية ومتاحة لكل الحسابات/);
const markupIds = new Set([...html.matchAll(/id="cosmetic-([a-z-]+)"/g)].map(x => x[1]));
const styleIds = new Set([...v27css.matchAll(/data-look="([a-z-]+)"/g)].map(x => x[1]));
for (const id of ids.filter(x => x !== 'classic')) {
  assert.ok(markupIds.has(id), `missing rendered SVG layer for ${id}`);
  assert.ok(styleIds.has(id), `missing visibility rule for ${id}`);
}
assert.ok(ids.includes('classic'));
console.log('V32 acceptance passed: auto hybrid route, no manual toggle, free working cosmetics, stable scroll and persistent sidebar across settings.');
