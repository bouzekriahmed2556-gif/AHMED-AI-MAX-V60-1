import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';

const app = await readFile('./public/app.js', 'utf8');
const sourceStart = app.indexOf('function stripVisibleSources');
const sourceEnd = app.indexOf('\nfunction sourceMarkup', sourceStart);
const officeStart = app.indexOf('const officeEncoder=new TextEncoder();');
const officeEnd = app.indexOf('\nfunction renderProofbook', officeStart);
assert.ok(sourceStart >= 0 && sourceEnd > sourceStart && officeStart >= 0 && officeEnd > officeStart);
const source = app.slice(sourceStart, sourceEnd);
const office = app.slice(officeStart, officeEnd);

const jpegBase64 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDn6KKK/Sj4I//Z';
const ctx2d = {
  fillRect(){}, fillText(){}, beginPath(){}, moveTo(){}, lineTo(){}, stroke(){}, strokeRect(){},
  measureText: text => ({ width: String(text).length * 7 }), scale(){},
  set fillStyle(v){}, set strokeStyle(v){}, set lineWidth(v){}, set font(v){}, set direction(v){}, set textAlign(v){}
};
const canvas = () => ({ width: 0, height: 0, getContext: () => ctx2d,
  toBlob: callback => callback(new Blob([Buffer.from(jpegBase64, 'base64')], { type: 'image/jpeg' })) });
const context = vm.createContext({ TextEncoder, TextDecoder, Blob, Uint8Array, ArrayBuffer, DataView, Buffer, Math, Date, Promise, document: { createElement: () => canvas() } });
vm.runInContext(`${source}\n${office}\nthis.makePdf=buildPdfBlob;this.makeXlsx=buildXlsxBlob;this.makeDocx=buildDocxBlob;this.makePptx=createPptxBlob;`, context);

function unzipStored(buffer) {
  const bytes = new Uint8Array(buffer), decoder = new TextDecoder(), entries = new Map();
  let offset = 0;
  while (offset + 30 <= bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset);
    if (view.getUint32(0, true) !== 0x04034b50) break;
    const method = view.getUint16(8, true), size = view.getUint32(18, true);
    const nameLength = view.getUint16(26, true), extraLength = view.getUint16(28, true);
    const nameStart = offset + 30, dataStart = nameStart + nameLength + extraLength;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    assert.equal(method, 0, `expected stored ZIP entry: ${name}`);
    entries.set(name, decoder.decode(bytes.subarray(dataStart, dataStart + size)));
    offset = dataStart + size;
  }
  return entries;
}

const temp = await mkdtemp(path.join(os.tmpdir(), 'max-v56-office-'));
try {
  const xlsx = await context.makeXlsx('بيانات الاختبار', [['المنتج','الكمية','السعر','الإجمالي'],['A', '2', '10', '=B2*C2'], ['B','3','12','=SUM(B2:B3)']]);
  const xlsxEntries = unzipStored(await xlsx.arrayBuffer());
  const sheet = xlsxEntries.get('xl/worksheets/sheet1.xml');
  assert.match(sheet, /<f>B2\*C2<\/f>/);
  assert.match(sheet, /<f>SUM\(B2:B3\)<\/f>/);
  assert.match(xlsxEntries.get('xl/workbook.xml'), /fullCalcOnLoad="1"/);
  const xlsxPath = path.join(temp, 'test.xlsx'); await writeFile(xlsxPath, new Uint8Array(await xlsx.arrayBuffer()));

  const docx = context.makeDocx('مستند قابل للفحص', '## عنوان\n\nهذا نص عربي قابل للبحث.');
  const pptx = context.makePptx('عرض اختبار', '## مقدمة\n\nالشريحة الأولى\n\n## الخلاصة\n\nالشريحة الثانية');
  for (const [name, blob, required] of [
    ['test.docx', docx, ['word/document.xml']],
    ['test.pptx', pptx, ['ppt/presentation.xml', 'ppt/slides/slide1.xml']]
  ]) {
    const entries = unzipStored(await blob.arrayBuffer());
    for (const entry of required) assert.ok(entries.has(entry), `${name} missing ${entry}`);
    await writeFile(path.join(temp, name), new Uint8Array(await blob.arrayBuffer()));
  }

  const pdf = await context.makePdf('تقرير قابل للبحث\n\nهذا نص عربي يجب أن يظهر في نتائج البحث والنسخ.\n\nMAX AI QUALITY CHECK');
  const pdfBytes = new Uint8Array(await pdf.arrayBuffer());
  const pdfText = new TextDecoder('latin1').decode(pdfBytes);
  assert.match(pdfText, /\/ActualText </, 'PDF must contain invisible searchable text layer');
  const pdfPath = path.join(temp, 'searchable.pdf'); await writeFile(pdfPath, pdfBytes);
  const pdftotext = spawnSync('pdftotext', [pdfPath, '-'], { encoding: 'utf8', timeout: 15000 });
  if (pdftotext.status === 0) {
    assert.match(pdftotext.stdout, /تقرير قابل للبحث|هذا نص عربي/, 'PDF text extraction must recover the hidden text layer');
  } else if (pdftotext.error?.code !== 'ENOENT') {
    assert.fail(`pdftotext failed: ${pdftotext.stderr}`);
  }

  const findCommand = (name) => {
    const lookup = spawnSync(process.platform === 'win32' ? 'where.exe' : 'which', [name], { encoding: 'utf8' });
    return lookup.status === 0 ? lookup.stdout.trim().split(/\r?\n/)[0] : '';
  };
  const officeBin = findCommand('soffice') || findCommand('libreoffice');
  let officeCheck = 'not_available';
  if (officeBin) {
    officeCheck = 'pass';
    for (const file of ['test.docx', 'test.xlsx', 'test.pptx']) {
      const outDir = path.join(temp, `converted-${file}`);
      await (await import('node:fs/promises')).mkdir(outDir, { recursive: true });
      const converted = spawnSync(officeBin, ['--headless', '--convert-to', 'pdf', '--outdir', outDir, path.join(temp, file)], { encoding: 'utf8', timeout: 90000, maxBuffer: 4 * 1024 * 1024 });
      const outputFile = path.join(outDir, file.replace(/\.[^.]+$/, '.pdf'));
      let stat = null; try { stat = await (await import('node:fs/promises')).stat(outputFile); } catch {}
      if (converted.status !== 0 || !stat || stat.size < 900) {
        officeCheck = 'fail';
        throw new Error(`LibreOffice could not convert ${file}: ${converted.stderr || converted.stdout}`);
      }
    }
  }
  console.log(`V56 Office acceptance passed: XLSX safe formulas + recalculation flags, DOCX/PPTX package structure, PDF searchable-text layer${pdftotext.status === 0 ? ' + pdftotext extraction' : ''}, LibreOffice=${officeCheck}.`);
} finally {
  await rm(temp, { recursive: true, force: true });
}
