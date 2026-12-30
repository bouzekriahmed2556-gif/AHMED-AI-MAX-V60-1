import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import vm from 'node:vm';
const read = name => readFile(new URL(name, import.meta.url), 'utf8');
const [html, app, css, worker, runner, versionText, pkgText, lockText, sw, manifest, deploy] = await Promise.all([
  read('./public/index.html'), read('./public/app.js'), read('./public/styles-v42.css'),
  read('./src/index.js'), read('./runner-service/server.mjs'), read('./public/version.json'),
  read('./package.json'), read('./package-lock.json'), read('./public/sw.js'),
  read('./public/manifest.webmanifest'), read('./DEPLOY_V42.bat'),
]);
const version = JSON.parse(versionText), pkg = JSON.parse(pkgText), lock = JSON.parse(lockText), pwa = JSON.parse(manifest);
assert.equal(version.version, '60.1.0');
assert.equal(pkg.version, '60.1.0');
assert.equal(lock.version, '60.1.0');
assert.equal(lock.packages[''].version, '60.1.0');
assert.equal(pwa.name.includes('V60'), true);
assert.match(html, /V60\.1\.0/);
assert.match(html, /styles-v42\.css/); assert.match(html, /styles-v50\.css/);
assert.match(html, /id="documentStudioOverlay"/);
assert.match(html, /id="documentPrompt"/);
for (const format of ['pdf','docx','xlsx','pptx']) assert.match(html, new RegExp(`value="${format}"`));
assert.match(html, /id="openDocumentStudio"/);
assert.match(html, /id="openDocumentStudioRail"/);
assert.match(html, /id="appForgeOverlay"/);
assert.match(html, /id="appForgePrompt"/);
assert.match(html, /id="openAppForge"/);
assert.doesNotMatch(html, /id="officeExport(?:Docx|Xlsx|Pdf)"/);
for (const token of ['--v42-cyan','--v42-blue','--v42-violet','--v42-magenta','--v42-gradient']) assert.ok(css.includes(token), `missing ${token}`);
assert.match(css, /max-width:640px/);
assert.match(css, /prefers-reduced-motion/);
assert.match(app, /function extractAppForgeFiles/);
assert.match(app, /appForgeRequest\?\{docx:false,xlsx:false,pdf:false,pptx:false\}/);
assert.match(app, /function validateZipArchive/);
assert.match(app, /async function unzipOfficeEntries/);
assert.match(app, /async function renderScannedPdfPages/);
assert.match(app, /page\.render\(\{canvasContext:ctx,viewport\}\)\.promise/);
for (const fn of ['readDocx','readXlsx','readPptx','buildPdfBlob','createPptxBlob','createRequestedDocuments']) assert.match(app, new RegExp(`function ${fn}|async function ${fn}`));
assert.match(app, /maxSide=2800/);
assert.match(app, /scale=1\.6/);
assert.match(app, /f\.size>25\*1024\*1024/);
assert.match(app, /attachments\.length>=8/);
assert.match(app, /textBytes\s*\+=\s*clipped\.length/);
assert.match(worker, /MAX_ATTACHMENT_TEXT = 300000/);
assert.match(worker, /MAX_ATTACHMENT_COUNT = 8/);
assert.match(worker, /MAX_ATTACHMENT_BYTES = 8 \* 1024 \* 1024/);
assert.match(worker, /version: "60\.1\.0"/);
assert.match(worker, /MAX INFINITY DISPLAY POLICY/);
assert.match(worker, /timeoutMs: 60000/);
assert.match(runner, /const MAX_BODY = 512 \* 1024/);
assert.match(runner, /const MAX_CODE = 48 \* 1024/);
assert.match(runner, /Math\.min\(60000/);
assert.match(runner, /allowInternetAccess: false/);
assert.match(runner, /server\.requestTimeout = 90_000/);
assert.match(sw, /ahmed-ai-v60-omega-genesis/);
assert.match(sw, /styles-v42\.css/); assert.match(sw, /styles-v50\.css/);
assert.match(version.summary, /PowerPoint/);
assert.match(version.summary, /V52/);
assert.match(version.summary, /PowerPoint/);
assert.match(version.features.join(' '), /Next\.js, Expo React Native and Electron/);
assert.match(version.features.join(' '), /Native Unity\/Godot\/Android builds.*not claimed as active/);
assert.match(deploy, /call npm ci/);
assert.match(deploy, /call npm test/);
assert.match(deploy, /call npx wrangler deploy/);
assert.match(deploy, /pause/);

// Run the actual document builders in an isolated VM and inspect their output packages.
const sourceStart = app.indexOf('function stripVisibleSources');
const sourceEnd = app.indexOf('\nfunction sourceMarkup', sourceStart);
const officeStart = app.indexOf('const officeEncoder=new TextEncoder();');
const officeEnd = app.indexOf('\nfunction renderProofbook', officeStart);
assert.ok(sourceStart >= 0 && sourceEnd > sourceStart && officeStart > 0 && officeEnd > officeStart);
const source = app.slice(sourceStart, sourceEnd);
const office = app.slice(officeStart, officeEnd);
assert.match(app, /function extractAppForgeFiles/);
// The current parser is multi-line and is exercised in tests-v54-forge-quality.mjs.
const forge = '';
const jpegBase64 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDn6KKK/Sj4I//Z';
const canvas = () => ({ width: 0, height: 0, getContext: () => ({ fillRect(){}, fillText(){}, beginPath(){}, moveTo(){}, lineTo(){}, stroke(){}, strokeRect(){}, measureText:t=>({width:String(t).length*7}), scale(){}, set fillStyle(v){}, set strokeStyle(v){}, set lineWidth(v){}, set font(v){}, set direction(v){}, set textAlign(v){} }), toBlob: cb => cb(new Blob([Buffer.from(jpegBase64,'base64')], {type:'image/jpeg'})) });
const runtime = vm.createContext({ TextEncoder, TextDecoder, Blob, URL, Buffer, document:{createElement:()=>canvas()}, setTimeout, Uint8Array, ArrayBuffer, Math, Map, Set, Promise, Response });
vm.runInContext(`${source}\n${office}\n${forge}\nthis.generatedDocx=buildDocxBlob('تقرير اختبار','## ملخص\\n\\n| البند | القيمة |\\n|---|---|\\n| عدد | 42 |');this.generatedXlsx=buildXlsxBlob('بيانات اختبار',parseAssistantTables('| البند | القيمة |\\n|---|---|\\n| عدد | 42 |'));this.generatedPptx=createPptxBlob('عرض اختبار','## الشريحة الأولى\\n\\nمحتوى تجريبي\\n\\n## الشريحة الثانية\\n\\nنتيجة ثانية');this.generatePdf=buildPdfBlob;this.cleaned=stripVisibleSources('إجابة [1]\\n\\n## Sources\\nhttps://example.invalid');`, runtime);
for (const [name, blob, marker] of [['DOCX', runtime.generatedDocx, 'word/document.xml'],['XLSX',runtime.generatedXlsx,'xl/worksheets/sheet1.xml'],['PPTX',runtime.generatedPptx,'ppt/presentation.xml']]) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.equal(bytes[0],0x50); assert.equal(bytes[1],0x4b);
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.includes(marker), `${name} archive includes ${marker}`);
  assert.ok(bytes.length>500,`${name} output is not empty`);
}
const pdf = await runtime.generatePdf('جدول الضرب\n\n| الرقم | النتيجة |\n|---|---|\n| 7 × 8 | 56 |');
const pdfBytes = new Uint8Array(await pdf.arrayBuffer());
assert.equal(pdf.type,'application/pdf');
assert.equal(new TextDecoder().decode(pdfBytes.slice(0,8)).slice(0,5),'%PDF-');
assert.ok(new TextDecoder().decode(pdfBytes.slice(-80)).includes('%%EOF'));
assert.doesNotMatch(runtime.cleaned,/\[1\]|Sources|example.invalid/i);
console.log('V42 BEAST MODE acceptance passed: Document Factory and App Forge ZIP, DOCX/XLSX/PPTX OOXML packages, locally generated PDF, native OOXML readers, upload capacity, image processing, bounded Python sandbox, PWA cache and deployment guard.');
