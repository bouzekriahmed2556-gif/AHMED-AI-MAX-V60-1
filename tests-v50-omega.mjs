import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const read = name => readFile(new URL(name, import.meta.url), 'utf8');
const [html, app, css, sw, versionText, pkgText, lockText, runnerPkgText, worker, deploy] = await Promise.all([
  read('./public/index.html'), read('./public/app.js'), read('./public/styles-v50.css'), read('./public/sw.js'),
  read('./public/version.json'), read('./package.json'), read('./package-lock.json'), read('./runner-service/package.json'), read('./src/index.js'), read('./DEPLOY_V50.bat')
]);
const version = JSON.parse(versionText), pkg = JSON.parse(pkgText), lock = JSON.parse(lockText), runnerPkg = JSON.parse(runnerPkgText);
assert.equal(version.version, '60.1.0');
assert.equal(pkg.version, '60.1.0');
assert.equal(lock.version, '60.1.0');
assert.equal(lock.packages[''].version, '60.1.0');
assert.equal(runnerPkg.version, '56.0.0');
assert.match(html, /V60\.1\.0/);
assert.match(html, /styles-v50\.css/);
assert.match(html, /id="openGameStudio"/);
assert.match(html, /id="gameStudioOverlay"/);
assert.match(html, /id="projectPreviewFrame"[^>]*sandbox="allow-scripts"/);
assert.match(html, /id="documentType"/);
assert.match(app, /MAX DOCUMENT FACTORY V53 BRIEF/);
assert.match(app, /function validateGeneratedProject/);
assert.match(app, /function buildSandboxPreview/);
assert.match(app, /function openGameStudio/);
assert.match(app, /data-project-preview/);
assert.equal(app.includes("$$('[data-project-preview]').forEach"), true, 'project preview button has a click handler');
assert.match(app, /stream-follow-button/);
assert.match(app, /autoFollow=true/);
assert.match(app, /connect-src 'none'/);
assert.match(app, /V50_PREVIEW_ERROR/);
assert.match(html, /id="projectPreviewStatus"/);
assert.match(app, /MAX_PROJECT_MANIFEST\.json/);
assert.match(css, /AHMED AI MAX V50 OMEGA/);
assert.match(css, /game-studio-dialog/);
assert.match(css, /project-preview-dialog/);
assert.match(css, /stream-caret/);
assert.match(sw, /ahmed-ai-v60-omega-genesis/);
assert.match(sw, /styles-v50\.css/);
assert.match(deploy, /NODE_MAJOR=%%a/);
assert.match(deploy, /call npm test/);
assert.match(deploy, /call npx wrangler deploy/);
assert.match(worker, /version: "60\.1\.0"/);
// Source references remain stored in message metadata but are not rendered in the answer body.
const renderStart = app.indexOf('function renderMessage(');
const renderEnd = app.indexOf('\nfunction chatScrollElement', renderStart);
assert.ok(renderStart >= 0 && renderEnd > renderStart);
const renderer = app.slice(renderStart, renderEnd);
assert.doesNotMatch(renderer, /sourceMarkup\(|m\.sources\.map|verificationMarkup\(m\)/);
const sourceStripStart = app.indexOf('function stripVisibleSources(');
const sourceStripEnd = app.indexOf('\nfunction sourceMarkup', sourceStripStart);
const sourceStripCode = app.slice(sourceStripStart, sourceStripEnd);
const stripRuntime = vm.createContext({});
vm.runInContext(`${sourceStripCode};this.strip=stripVisibleSources;`, stripRuntime);
assert.equal(stripRuntime.strip('إجابة صحيحة [1] [مصدر](https://example.com)\nhttps://example.org\n\n## Sources\nhttps://example.net'), 'إجابة صحيحة مصدر');

// Exercise the real V50 project validator, sandbox preview builder, DOCX writer and XLSX writer.
const helperStart = app.indexOf('function projectPathIsSafe');
const helperEnd = app.indexOf('\nfunction openAppForge', helperStart);
const officeStart = app.indexOf('const officeEncoder=new TextEncoder();');
const officeEnd = app.indexOf('\nfunction buildDocxBlob', officeStart);
const docxStart = app.indexOf('function buildDocxBlob(title,body){');
const docxEnd = app.indexOf('\nfunction exportContentDocx', docxStart);
const sourceStart = app.indexOf('function stripVisibleSources(');
const sourceEnd = app.indexOf('\nfunction sourceMarkup', sourceStart);
const tableStart = app.indexOf('function answerTableCells(');
const tableEnd = app.indexOf('\nfunction renderAnswerTables', tableStart);
const xlsxStart = app.indexOf('function buildXlsxBlob(title,rows){');
const xlsxEnd = app.indexOf('\nfunction exportContentXlsx', xlsxStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart && officeStart >= 0 && officeEnd > officeStart && xlsxStart >= 0 && xlsxEnd > xlsxStart && docxStart >= 0 && docxEnd > docxStart && tableStart >= 0 && tableEnd > tableStart && sourceStart >= 0 && sourceEnd > sourceStart);
const runtime = vm.createContext({ TextEncoder, TextDecoder, Blob, Uint8Array, ArrayBuffer, Map, Set, Math, Number, String, Promise, window:{addEventListener(){}} });
const testGateStart = app.indexOf('function hasForgeTestFile(');
const testGateEnd = app.indexOf('\nfunction buildForgeReadme', testGateStart);
const testGate = app.slice(testGateStart, testGateEnd);
vm.runInContext(`${app.slice(sourceStart, sourceEnd)}\n${app.slice(tableStart, tableEnd)}\n${app.slice(officeStart, officeEnd)}\n${app.slice(docxStart, docxEnd)}\n${testGate}\n${app.slice(helperStart, helperEnd)}\n${app.slice(xlsxStart, xlsxEnd)}\nthis.validate=validateGeneratedProject;this.safePath=projectPathIsSafe;this.preview=buildSandboxPreview;this.xlsx=buildXlsxBlob;this.docx=buildDocxBlob;`, runtime);
const goodGame = [
  ['README.md', '# Game\nOpen index.html'],
  ['index.html', '<!doctype html><html><head><link rel="stylesheet" href="styles.css"></head><body><canvas id="game"></canvas><script src="game.js"></script></body></html>'],
  ['styles.css', 'body{margin:0;background:#09111f}'],
  ['game.js', 'document.querySelector("canvas").width=640;'],
  ['tests/acceptance.md', '# Acceptance\n- Game canvas loads\n- Controls respond']
];
const validation = runtime.validate(goodGame, { stack: 'game-browser' });
assert.equal(validation.ok, true, validation.errors.join('; '));
assert.equal(runtime.safePath('../outside.txt'), false);
assert.equal(runtime.safePath('/absolute.txt'), false);
const badGame = runtime.validate([['README.md', 'x'], ['index.html', '<html></html>']], { stack: 'game-browser' });
assert.equal(badGame.ok, false);
const preview = runtime.preview(goodGame, 'game-browser');
assert.match(preview, /Content-Security-Policy/);
assert.match(preview, /connect-src 'none'/);
assert.match(preview, /V50_PREVIEW_ERROR/);
assert.match(preview, /document\.querySelector/);
assert.doesNotMatch(preview, /<script[^>]+src=/i);
const docx = runtime.docx('تقرير V50', '# الملخص\n\n| البند | القيمة |\n|---|---|\n| النتيجة | ناجح |');
const docxText = new TextDecoder().decode(new Uint8Array(await docx.arrayBuffer()));
assert.match(docxText, /word\/header1\.xml/);
assert.match(docxText, /word\/footer1\.xml/);
assert.match(docxText, /PAGE/);
assert.match(docxText, /w:rtl/);
const xlsx = runtime.xlsx('بيانات', [['الاسم', 'القيمة'], ['عنصر', '42'], ['عنصر 2', '17']]);
const xlsxText = new TextDecoder().decode(new Uint8Array(await xlsx.arrayBuffer()));
assert.match(xlsxText, /xl\/styles\.xml/);
assert.match(xlsxText, /state="frozen"/);
assert.match(xlsxText, /autoFilter/);
assert.match(xlsxText, /FF244B86/);
assert.match(xlsxText, /<v>42<\/v>/);
console.log('V50 OMEGA acceptance passed: professional workspace, hidden source metadata, live follow stream, Game Studio, safe Forge checks, sandboxed browser preview with runtime error reporting, branded DOCX header/footer and formatted Excel package.');
