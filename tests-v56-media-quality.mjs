import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildObjPackage, buildPosterSvg, buildStoredZip, buildWavFile } from './public/media-engine.js';

const kinds = [
  ['sports car', 'vehicle'], ['airplane', 'aircraft'], ['rocket', 'rocket'], ['boat', 'ship'],
  ['office building', 'building'], ['palm tree', 'tree'], ['human character', 'character'],
  ['robot', 'robot'], ['wooden table', 'table'], ['chair', 'chair'], ['sci-fi device', 'concept-prop'],
];
for (const [prompt, expected] of kinds) {
  const model = buildObjPackage({ prompt });
  assert.equal(model.kind, expected, `model type mismatch for ${prompt}`);
  assert.ok(model.vertexCount >= 8, `missing vertices for ${prompt}`);
  assert.ok(model.faceCount >= 6, `missing faces for ${prompt}`);
  assert.ok(model.triangleCount >= model.faceCount, `STL triangulation missing for ${prompt}`);
  assert.match(model.obj, /mtllib model\.mtl/);
  assert.match(model.obj, /\nf /);
  assert.match(model.mtl, /newmtl /);
  assert.match(model.stl, /^solid ahmed_ai_max_/);
  assert.match(model.stl, /facet normal/);
  assert.match(model.stl, /endsolid ahmed_ai_max_/);
  assert.match(model.scad, /module model\(\)/);
  assert.match(model.scad, /scale_factor = 1\.0/);
  assert.equal((model.stl.match(/facet normal/g) || []).length, model.triangleCount);
  assert.match(model.blender, /bpy\.ops\.render\.render\(write_still=True\)/);
  assert.match(model.blender, /MAX_RENDER\.png/);
  assert.match(model.readme, /not certified engineering dimensions/i);
}

const openScadLookup = spawnSync(process.platform === 'win32' ? 'where.exe' : 'which', ['openscad'], { encoding: 'utf8' });
let openscadCompiled = 0;
if (openScadLookup.status === 0) {
  const openScadCommand = openScadLookup.stdout.trim().split(/\r?\n/)[0];
  const temp = await mkdtemp(path.join(os.tmpdir(), 'max-v56-openscad-'));
  try {
    for (const [prompt, expected] of kinds) {
      const mesh = buildObjPackage({ prompt });
      const input = path.join(temp, `${expected}.scad`);
      const output = path.join(temp, `${expected}-compiled.stl`);
      await writeFile(input, mesh.scad);
      const compiled = spawnSync(openScadCommand, ['-o', output, input], { encoding: 'utf8', timeout: 60000, maxBuffer: 1024 * 1024 });
      assert.equal(compiled.status, 0, `OpenSCAD compile failed for ${expected}: ${compiled.stderr || compiled.stdout}`);
      const outputStat = await stat(output);
      assert.ok(outputStat.size > 84, `OpenSCAD STL output too small for ${expected}`);
      openscadCompiled++;
    }
  } finally { await rm(temp, { recursive: true, force: true }); }
}

const wav = buildWavFile({ durationSeconds: 7, mood: 'uplifting' });
const wavView = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
assert.equal(new TextDecoder().decode(wav.subarray(0, 4)), 'RIFF');
assert.equal(new TextDecoder().decode(wav.subarray(8, 12)), 'WAVE');
assert.equal(wavView.getUint16(22, true), 2, 'WAV must be stereo');
assert.equal(wavView.getUint16(34, true), 16, 'WAV must be 16-bit PCM');
assert.ok(wav.byteLength > 44 + 7 * 22050 * 4 - 1000);

const svg = buildPosterSvg({ title: '<script>alert(1)</script>', description: 'MAX design validation' });
assert.match(svg, /^<\?xml/);
assert.match(svg, /&lt;script&gt;/);
assert.doesNotMatch(svg, /<script>/i);
assert.match(svg, /<svg\b/);

const model = buildObjPackage({ prompt: 'modern passenger aircraft' });
const zip = buildStoredZip([['model.obj', model.obj], ['model.mtl', model.mtl], ['model.stl', model.stl], ['model.scad', model.scad], ['README.md', model.readme]]);
assert.equal(new DataView(zip.buffer, zip.byteOffset, zip.byteLength).getUint32(0, true), 0x04034b50);
const zipText = new TextDecoder().decode(zip);
for (const file of ['model.obj', 'model.mtl', 'model.stl', 'model.scad', 'README.md']) assert.ok(zipText.includes(file));

const studio = await readFile('./public/media-studio.js', 'utf8');
assert.match(studio, /async function renderAnimatic\(\)[\s\S]*?finally/);
assert.match(studio, /async function renderTrimmedVideo\(\)[\s\S]*?finally/);
assert.match(studio, /createMediaStreamDestination/);
assert.match(studio, /video\.addEventListener\('seeked'/);
assert.match(studio, /150 \* 1024 \* 1024/);
assert.match(studio, /endAt - startAt > 300/);
assert.match(studio, /cancelAnimationFrame/);
assert.match(studio, /URL\.revokeObjectURL\(videoUrl\)/);
assert.match(studio, /buildObjPackage/);
assert.match(studio, /model\.scad/);
assert.match(studio, /build-parametric-stl\.bat/);
assert.match(studio, /manufacturingCertified: false/);

console.log(`V56 Media Quality acceptance passed: ${kinds.length} procedural 3D assets, OBJ/MTL/STL/OpenSCAD source, OpenSCAD compiled=${openscadCompiled}, Blender render script, PCM WAV, safe SVG and media resource cleanup.`);
