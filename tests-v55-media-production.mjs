import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildPosterSvg, buildWavFile, buildObjPackage, buildStoredZip, normaliseScenes } from './public/media-engine.js';

const read = name => readFile(new URL(name, import.meta.url), 'utf8');
const [html, css, app, sw, versionText, pkgText, lockText, runnerText, worker, routing] = await Promise.all([
  read('./public/index.html'), read('./public/styles-v55.css'), read('./public/app.js'), read('./public/sw.js'),
  read('./public/version.json'), read('./package.json'), read('./package-lock.json'), read('./runner-service/package.json'),
  read('./src/index.js'), read('./wrangler.toml'),
]);
const version = JSON.parse(versionText), pkg = JSON.parse(pkgText), lock = JSON.parse(lockText), runner = JSON.parse(runnerText);
assert.equal(version.version, '60.1.0'); assert.equal(pkg.version, '60.1.0'); assert.equal(lock.version, '60.1.0');
assert.equal(lock.packages[''].version, '60.1.0'); assert.equal(runner.version, '56.0.0');
assert.match(worker, /version: "60\.1\.0"/);
assert.match(routing, /AI_PROVIDER_ORDER = "nvidia,sambanova,openrouter,cloudflare"/);
assert.match(routing, /AI_ROUTE_CREATIVE_ORDER = "nvidia,sambanova,openrouter,cloudflare"/);
assert.match(html, /id="openMediaProduction"/); assert.match(html, /id="mediaProductionOverlay"/);
assert.match(html, /id="mediaRenderVideo"/); assert.match(html, /id="mediaRenderAudio"/);
assert.match(html, /id="mediaRenderDesign"/); assert.match(html, /id="mediaRender3D"/);
assert.match(html, /media-studio\.js/); assert.match(sw, /ahmed-ai-v60-omega-genesis/);
assert.match(sw, /media-engine\.js/); assert.match(sw, /media-studio\.js/); assert.match(css, /\.media-production-dialog/);
assert.match(app, /AHMED AI MAX V59 OMEGA INFINITY HYBRID|AHMED AI MAX V59/);

const scenes = normaliseScenes('مشهد افتتاحي في الصحراء. ثم تظهر المدينة المستقبلية. البطل يدخل المدينة.');
assert.equal(scenes.length, 3); assert.match(scenes[0].title, /الصحراء/);

const svg = buildPosterSvg({ title: '<MAX> "FILM"', subtitle: 'ORIGINAL', description: 'poster & concept' });
assert.match(svg, /^<\?xml/); assert.match(svg, /&lt;MAX&gt;/); assert.match(svg, /&amp; concept/);
assert.match(svg, /width="1080"/); assert.match(svg, /<svg/);

const wav = buildWavFile({ durationSeconds: 6, sampleRate: 8000, mood: 'cinematic' });
assert.equal(new TextDecoder().decode(wav.slice(0, 4)), 'RIFF');
assert.equal(new TextDecoder().decode(wav.slice(8, 12)), 'WAVE');
assert.equal(new TextDecoder().decode(wav.slice(36, 40)), 'data');
const dataBytes = new DataView(wav.buffer, wav.byteOffset, wav.byteLength).getUint32(40, true);
assert.equal(dataBytes, 6 * 8000 * 2 * 2); assert.ok(dataBytes > 1000);
let nonZero = false; for (let i = 44; i < wav.length; i += 97) if (wav[i] !== 0) { nonZero = true; break; }
assert.equal(nonZero, true, 'WAV must contain synthesized PCM, not an empty header');

const vehicle = buildObjPackage({ prompt: 'Create a low-poly blue racing car' });
assert.ok(vehicle.vertexCount >= 100); assert.ok(vehicle.faceCount >= 100);
assert.match(vehicle.obj, /^# AHMED AI MAX V59/m); assert.match(vehicle.obj, /mtllib model\.mtl/);
assert.match(vehicle.obj, /usemtl paint/); assert.match(vehicle.obj, /f [0-9 ]+/);
assert.match(vehicle.mtl, /newmtl rubber/); assert.match(vehicle.blender, /obj_import/);
assert.equal(vehicle.kind, 'vehicle');
const prop = buildObjPackage({ prompt: 'futuristic sci-fi energy device' });
assert.equal(prop.kind, 'concept-prop'); assert.ok(prop.vertexCount >= 8);

const zip = buildStoredZip([['README.md', '# Media asset'], ['model.obj', vehicle.obj], ['model.mtl', vehicle.mtl]]);
assert.equal(new DataView(zip.buffer, zip.byteOffset, zip.byteLength).getUint32(0, true), 0x04034b50);
const zipText = new TextDecoder().decode(zip);
assert.ok(zipText.includes('README.md')); assert.ok(zipText.includes('model.obj')); assert.ok(zipText.includes('model.mtl'));
assert.ok(zip.length > vehicle.obj.length);

const studio = await read('./public/media-studio.js');
assert.match(studio, /MediaRecorder/); assert.match(studio, /captureStream/);
assert.match(studio, /mediaProductionTitleInput/);
assert.doesNotMatch(studio, /\$\('#mediaProductionTitle'\)\.value/);
assert.match(studio, /renderTrimmedVideo/); assert.match(studio, /buildWavFile/);
assert.match(studio, /buildPosterSvg/); assert.match(studio, /buildObjPackage/);
assert.match(studio, /ORIGINAL ANIMATIC/); assert.match(studio, /تعذر التقاط صوت المصدر/);

console.log('V55 Media Production acceptance passed: valid WAV PCM, SVG poster, OBJ/MTL geometry, ZIP archive, local video/trim wiring, browser limitations, NVIDIA-first routing and version/cache integration.');
