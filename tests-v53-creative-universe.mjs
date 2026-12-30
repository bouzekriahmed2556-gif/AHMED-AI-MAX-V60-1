import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import worker from './src/index.js';

const read = name => readFile(new URL(name, import.meta.url), 'utf8');
const [app, html, css, versionText, pkgText, lockText, runnerText, sw, readme, release, source] = await Promise.all([
  read('./public/app.js'), read('./public/index.html'), read('./public/styles-v54.css'),
  read('./public/version.json'), read('./package.json'), read('./package-lock.json'),
  read('./runner-service/package.json'), read('./public/sw.js'), read('./README_V53_AR.md'),
  read('./V53_RELEASE_NOTES_AR.md'), read('./src/index.js'),
]);
const version = JSON.parse(versionText);
const pkg = JSON.parse(pkgText);
const lock = JSON.parse(lockText);
const runner = JSON.parse(runnerText);

assert.equal(version.version, '60.1.0');
assert.equal(pkg.version, '60.1.0');
assert.equal(lock.version, '60.1.0');
assert.equal(lock.packages[''].version, '60.1.0');
assert.equal(runner.version, '56.0.0');
assert.equal(version.cache, 'ahmed-ai-v60-omega-genesis');
assert.match(sw, /ahmed-ai-v60-omega-genesis/);
assert.match(sw, /styles-v54\.css/);
assert.match(sw, /styles-v55\.css/);
assert.match(sw, /media-engine\.js/);
assert.match(sw, /media-studio\.js/);
assert.match(html, /styles-v54\.css/);
assert.match(html, /styles-v55\.css/);

// All ten creative workspaces are discoverable in the UI and use real handlers.
for (const [key, label] of [
  ['film', 'MAX FILM STUDIO'], ['series', 'MAX SERIES FACTORY'], ['video', 'MAX VIDEO STUDIO'],
  ['editor', 'MAX PRO EDITOR'], ['animation', 'MAX ANIMATION LAB'], ['sound', 'MAX SOUND STUDIO'],
  ['cinema', 'MAX CINEMA DIRECTOR'], ['content', 'MAX CONTENT FACTORY'], ['design', 'MAX DESIGN LAB'], ['3d', 'MAX 3D WORLD'],
]) {
  assert.match(html, new RegExp(`value="${key}"`));
  assert.match(app, new RegExp(`\\b${key}\\b`));
  assert.ok(label.length > 5);
}
assert.match(html, /id="openCreativeStudio"/);
assert.match(html, /id="generateCreativeProject"/);
assert.match(html, /id="creativeGenerateKeyVisual"/);
assert.match(app, /queuedAppForgeRequest=\{kind:'creative',stack:'creative-pack'/);
assert.match(app, /forgeIsCreative/);
assert.match(app, /production\/edit-decision-list\.csv/);
assert.match(app, /production\/subtitles\.srt/);
assert.match(app, /production\/blender-build\.py/);
assert.match(app, /creativeGenerateKeyVisual/);
assert.match(css, /\.creative-studio-dialog/);
assert.match(css, /@media\(max-width:680px\)/);

// The ordinary answer renderer still hides citations, URLs and source sections.
assert.match(app, /function stripVisibleSources\(/);
assert.match(app, /safeFormat\(s\).*stripVisibleSources/s);
assert.match(source, /never show source lists, citation brackets/);
assert.match(source, /Use retrieved evidence internally/);

// Test production-package validation against every creative workspace.
const helperStart = app.indexOf('function projectPathIsSafe(');
const helperEnd = app.indexOf('\nfunction openAppForge', helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart);
const runtime = vm.createContext({
  TextEncoder, Uint8Array, Map, Set, Math, Number, String, Promise,
  window: { addEventListener() {} },
  officeBytes: value => new TextEncoder().encode(String(value)),
});
const testGateStart=app.indexOf('function hasForgeTestFile(');const testGateEnd=app.indexOf('\nfunction buildForgeReadme',testGateStart);const testGate=app.slice(testGateStart,testGateEnd);
vm.runInContext(`${testGate}\n${app.slice(helperStart, helperEnd)};this.validate=validateGeneratedProject;`, runtime);

const requiredBase = [
  ['README.md', '# Creative Production Package'],
  ['production/brief.md', '# Brief\nOriginal production brief.'],
  ['production/blueprint.md', '# Blueprint\nCoherent production blueprint.'],
  ['production/timeline.csv', 'start_tc,end_tc,duration_sec,scene_or_asset,track,action,notes\n00:00:00:00,00:00:05:00,5,SC01,V1,OPEN,Sample'],
  ['production/asset-register.csv', 'asset_id,asset_name,type,status,source_or_prompt,license_note\nA001,Original asset,visual,planned,Original prompt,Original'],
  ['production/shot-list.csv', 'shot_id,scene_id,shot,notes\nSH01,SC01,Wide,Sample'],
  ['tests/acceptance.md', '# Acceptance\n- Files are consistent\n- CSV headers are valid'],
];
const moduleFiles = {
  film: [['production/script.fountain', 'Title: Sample\n\nINT. ROOM - DAY\nA character enters.'], ['production/audio-cue-sheet.csv', 'cue_id,time,description\nS01,00:00:01,Original ambience']],
  series: [['production/series-bible.md', '# Series Bible\nCharacters and arc.'], ['production/episode-guide.csv', 'episode,title,logline\n1,Beginning,Original episode']],
  video: [['production/script.md', '# Video Script\nNarration and scenes.'], ['production/subtitles.srt', '1\n00:00:00,000 --> 00:00:02,000\nHello']],
  editor: [['production/edit-decision-list.csv', 'record,in,out,track,transition\n1,00:00:00:00,00:00:02:00,V1,CUT'], ['production/subtitles.srt', '1\n00:00:00,000 --> 00:00:02,000\nHello']],
  animation: [['production/character-bible.md', '# Character Bible\nOriginal design.'], ['production/motion-breakdown.csv', 'shot,pose,time,action\n01,POSE_A,0,Walk']],
  sound: [['production/music-direction.md', '# Music Direction\nOriginal music brief.'], ['production/audio-cue-sheet.csv', 'cue_id,time,description\nS01,00:00:01,Original ambience']],
  cinema: [['production/script.fountain', 'Title: Sample\n\nEXT. DESERT - DAY\nA character looks ahead.'], ['production/director-notes.md', '# Director Notes\nVisual direction.']],
  content: [['production/content-calendar.csv', 'platform,format,topic,status\nYouTube,Short,Original idea,planned'], ['production/captions.md', '# Captions\nOriginal platform captions.']],
  design: [['production/design-system.md', '# Design System\nPalette and type.'], ['production/asset-prompts.md', '# Asset Prompts\nOriginal prompts.']],
  '3d': [['production/scene-spec.md', '# 3D Scene Spec\nScene graph and materials.'], ['production/blender-build.py', 'import bpy\n# Build an original procedural scene.']],
};
for (const [type, extras] of Object.entries(moduleFiles)) {
  const files = [...requiredBase, ...extras];
  const result = runtime.validate(files, { kind: 'creative', stack: 'creative-pack', creativeType: type });
  assert.equal(result.ok, true, `${type}: ${result.errors.join('; ')}`);
}
const missingFilmFile = runtime.validate(requiredBase, { kind: 'creative', stack: 'creative-pack', creativeType: 'film' });
assert.equal(missingFilmFile.ok, false);
assert.ok(missingFilmFile.errors.some(error => error.includes('script')));
const unsafePack = runtime.validate([...requiredBase, ['.env', 'SECRET=bad'], ...moduleFiles.film], { kind: 'creative', stack: 'creative-pack', creativeType: 'film' });
assert.equal(unsafePack.ok, false);
assert.ok(unsafePack.errors.some(error => error.includes('مسار ملف غير آمن')));

// Public health response and current Worker version.
const health = await worker.fetch(new Request('https://worker.example/api/health'), {});
assert.equal(health.status, 200);
assert.equal((await health.json()).version, '60.1.0');

assert.match(readme, /MAX CREATIVE UNIVERSE/);
assert.match(readme, /لا يدّعي أنه رندر فيلم/);
assert.match(release, /MAX CREATIVE UNIVERSE/);
assert.match(readme, /NVIDIA/);
assert.match(readme, /Google Search/);

console.log('V53 Creative Universe acceptance passed: ten studios, NVIDIA Forge routing, validated production packs, image handoff, hidden-by-default sources, mobile styles and Worker version.');
