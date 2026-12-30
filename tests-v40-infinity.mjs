import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { quotaUnitsForMode } from './src/index.js';

const root = new URL('.', import.meta.url);
const app = await readFile(new URL('./public/app.js', root), 'utf8');
const index = await readFile(new URL('./public/index.html', root), 'utf8');
const worker = await readFile(new URL('./src/index.js', root), 'utf8');
const runner = await readFile(new URL('./runner-service/server.mjs', root), 'utf8');
const version = JSON.parse(await readFile(new URL('./public/version.json', root), 'utf8'));
const sw = await readFile(new URL('./public/sw.js', root), 'utf8');
const pkg = JSON.parse(await readFile(new URL('./package.json', root), 'utf8'));

assert.equal(version.version, '60.1.0');
assert.equal(pkg.version, '60.1.0');
assert.equal(version.cache, 'ahmed-ai-v60-omega-genesis');
assert.match(app, /function stripVisibleSources/);
assert.match(app, /function createRequestedDocuments/);
assert.match(app, /function buildPdfBlob/);
assert.match(app, /function detectRequestedFormats/);
assert.doesNotMatch(app, /data-export-(?:docx|xlsx|pdf)/, 'chat answers do not expose document-format buttons');
assert.doesNotMatch(index, /id="officeExport(?:Docx|Xlsx|Pdf)"|id="companyPrintReport"/);
assert.match(app, /requestAnimationFrame\(\(\)=>\{renderFrame=0;flushStream\(\)\}\)/, 'stream rendering is throttled to animation frames');
assert.match(index, /styles-v42\.css/); assert.match(index, /styles-v50\.css/);
assert.match(index, /V60\.1\.0/);
assert.match(sw, /styles-v42\.css/);
assert.match(worker, /MAX INFINITY DISPLAY POLICY/);
assert.match(worker, /MAX RESEARCH \+ ANALYSIS PANEL/);
assert.match(worker, /MAX ENGINEERING \+ CREATION \+ EXECUTION PANEL/);
assert.match(worker, /MAX STRATEGY \+ CRITIQUE \+ VERIFICATION PANEL/);
assert.match(worker, /code\.length > 48000/);
assert.match(worker, /timeoutMs: 60000/);
assert.match(runner, /const MAX_CODE = 48 \* 1024/);
assert.match(runner, /Math\.min\(60000/);
assert.match(runner, /allowInternetAccess: false/);
assert.match(runner, /server\.requestTimeout = 90_000/);
assert.match(index, /data-python-template="chart"/);
assert.match(index, /id="copyCodeOutput"/);
assert.match(app, /pythonTemplates/);
assert.equal(quotaUnitsForMode('team'), 4);

// Test intent recognition independently from the browser runtime.
const detectStart = app.indexOf('function detectRequestedFormats');
const detectEnd = app.indexOf('\nfunction pdfEscape', detectStart);
assert.ok(detectStart >= 0 && detectEnd > detectStart, 'automatic format intent detector exists');
const detectorRuntime = vm.createContext({});
vm.runInContext(`${app.slice(detectStart, detectEnd)};this.detect=detectRequestedFormats;`, detectorRuntime);
const detect = detectorRuntime.detect;
assert.deepEqual(JSON.parse(JSON.stringify(detect('اعمل لي جدول ضرب في PDF'))), { docx: false, xlsx: false, pdf: true, pptx: false });
assert.deepEqual(JSON.parse(JSON.stringify(detect('Create a multiplication table as a PDF'))), { docx: false, xlsx: false, pdf: true, pptx: false });
assert.deepEqual(JSON.parse(JSON.stringify(detect('جهز تقرير تربص بصيغة Word'))), { docx: true, xlsx: false, pdf: false, pptx: false });
assert.deepEqual(JSON.parse(JSON.stringify(detect('حلل هذه البيانات في Excel وأنشئ جدولاً'))), { docx: false, xlsx: true, pdf: false, pptx: false });
assert.deepEqual(JSON.parse(JSON.stringify(detect('اقرأ هذا PDF ولخصه'))), { docx: false, xlsx: false, pdf: false, pptx: false }, 'reading an attached PDF does not trigger an unwanted second PDF');
assert.deepEqual(JSON.parse(JSON.stringify(detect('Analyze this Excel attachment'))), { docx: false, xlsx: false, pdf: false, pptx: false }, 'reading/analyzing Excel does not trigger a new workbook');
assert.deepEqual(JSON.parse(JSON.stringify(detect('Convert this PDF to Word'))), { docx: true, xlsx: false, pdf: false, pptx: false }, 'conversion creates only the requested target format');
assert.deepEqual(JSON.parse(JSON.stringify(detect('اقرأ PDF ثم لخصه في Word'))), { docx: true, xlsx: false, pdf: false, pptx: false }, 'reading source PDF and producing Word does not create a duplicate PDF');
assert.deepEqual(JSON.parse(JSON.stringify(detect('make a PDF and Excel report'))), { docx: false, xlsx: true, pdf: true, pptx: false }, 'multiple requested output formats are both recognized');
assert.deepEqual(JSON.parse(JSON.stringify(detect('I need an Excel report'))), { docx: false, xlsx: true, pdf: false, pptx: false }, 'natural-language intent to get a spreadsheet is recognized');
assert.deepEqual(JSON.parse(JSON.stringify(detect('أحتاج ملف Excel لتقرير المبيعات'))), { docx: false, xlsx: true, pdf: false, pptx: false }, 'Arabic request to receive an Excel file is recognized');

// Execute the real browser-side Office generation functions in an isolated VM.
const stripStart = app.indexOf('function stripVisibleSources');
const stripEnd = app.indexOf('\nfunction answerTableCells', stripStart);
const officeStart = app.indexOf('const officeEncoder=new TextEncoder();');
const officeEnd = app.indexOf('function detectRequestedFormats', officeStart);
assert.ok(stripStart >= 0 && stripEnd > stripStart, 'source-cleanup helper exists');
assert.ok(officeStart >= 0 && officeEnd > officeStart, 'Office generation helpers exist');
const runtime = vm.createContext({ TextEncoder, Blob });
const sourceHelpers = app.slice(stripStart, stripEnd);
const tableHelpers = app.slice(app.indexOf('function answerTableCells'), app.indexOf('\nfunction sourceMarkup'));
const officeHelpers = app.slice(officeStart, officeEnd);
const answer = '# تقرير تجريبي\n\nهذه نتيجة فعلية [1].\n\n| البند | القيمة |\n|---|---|\n| عدد | 41 |\n\n## Sources\n- https://example.invalid/private-source';
const table = '| الاسم | القيمة |\n|---|---|\n| Ahmed | 41 |';
vm.runInContext(
  `${sourceHelpers}\n${tableHelpers}\n${officeHelpers}\n` +
  `this.cleanAnswer=stripVisibleSources(${JSON.stringify(answer)});` +
  `this.docx=buildDocxBlob('تقرير تجريبي', ${JSON.stringify(answer)});` +
  `this.xlsx=buildXlsxBlob('بيانات تجريبية', parseAssistantTables(${JSON.stringify(table)}));`,
  runtime,
);
assert.doesNotMatch(runtime.cleanAnswer, /\[1\]|Sources|example\.invalid/i, 'source markers and source section are removed from the user-visible answer');
for (const [name, blob, expectedFile, expectedText] of [
  ['DOCX', runtime.docx, 'word/document.xml', 'هذه نتيجة فعلية'],
  ['XLSX', runtime.xlsx, 'xl/worksheets/sheet1.xml', 'Ahmed'],
]) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const payload = new TextDecoder().decode(bytes);
  assert.equal(bytes[0], 0x50, `${name} begins with ZIP signature P`);
  assert.equal(bytes[1], 0x4b, `${name} begins with ZIP signature K`);
  assert.ok(payload.includes(expectedFile), `${name} includes its required OOXML part`);
  assert.ok(payload.includes(expectedText), `${name} contains the expected content`);
  if (name === 'DOCX') { assert.ok(payload.includes('<w:tbl>') && payload.includes('<w:tc>'), 'DOCX tables are real Word table structures, not pipe-delimited paragraphs'); assert.ok(payload.includes('word/styles.xml') && payload.includes('w:rtl'), 'Word styles and RTL properties are included for Arabic reports'); }
  assert.ok(!payload.includes('example.invalid'), `${name} does not export the hidden source section`);
}


const formatStart = app.indexOf('function answerTableCells');
const formatEnd = app.indexOf('\nfunction sourceMarkup', formatStart);
assert.ok(formatStart >= 0 && formatEnd > formatStart, 'safe Markdown table renderer exists');
const formatRuntime = vm.createContext({ esc: value => String(value ?? '').replace(/[&<>\"']/g, ch => ({ '&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;' }[ch])), stripVisibleSources: value => String(value ?? '').replace(/^\s{0,3}#{1,6}\s*(?:sources?|references?|المصادر|المراجع)\s*:?\s*[\s\S]*$/gim,'').trim() });
vm.runInContext(`${app.slice(formatStart,formatEnd)};this.format=safeFormat;`, formatRuntime);
const renderedTable = formatRuntime.format('| العملية | الناتج |\n|---|---:|\n| 7 × 8 | 56 |');
assert.match(renderedTable, /<table class="answer-table">/);
assert.match(renderedTable, /<th>العملية<\/th>/);
assert.match(renderedTable, /<td>56<\/td>/);
const renderedCode = formatRuntime.format('```python\nprint("| not a table |")\n```');
assert.match(renderedCode, /<pre class="code-block"><code>/);
assert.doesNotMatch(renderedCode, /<table class="answer-table">/, 'pipes inside code blocks are not parsed as tables');

assert.doesNotMatch(app, /window\.print\s*\(/, 'V41 no longer uses browser print to pretend to create a PDF');
assert.doesNotMatch(app, /window\.open\s*\(/, 'automatic file export does not depend on popup windows');
assert.match(app, /async function buildPdfBlob/, 'PDF is generated by the local raster PDF engine');
assert.doesNotMatch(app, /html2pdf|outputPdf\('blob'\)/, 'PDF generation has no print/CDN dependency');
assert.match(app, /blob\.type!=='application\/pdf'/, 'PDF output is checked before download');
assert.match(app, /officeDownload\(file\.blob,file\.name\)/, 'valid files are downloaded after all requested formats have been prepared');

console.log('V42 Office and V41 compatibility acceptance passed: automatic format intent, no export buttons or print popups, valid OOXML files, PDF Blob generation, source-free presentation, Python limits, and preserved specialist panels.');
