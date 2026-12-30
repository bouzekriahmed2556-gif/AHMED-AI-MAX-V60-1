import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const read = name => readFile(new URL(name, import.meta.url), 'utf8');
const [app, html, sw, versionText, pkgText, lockText, runnerText, worker] = await Promise.all([
  read('./public/app.js'), read('./public/index.html'), read('./public/sw.js'), read('./public/version.json'),
  read('./package.json'), read('./package-lock.json'), read('./runner-service/package.json'), read('./src/index.js'),
]);
const version=JSON.parse(versionText),pkg=JSON.parse(pkgText),lock=JSON.parse(lockText),runner=JSON.parse(runnerText);
assert.equal(version.version,'60.1.0'); assert.equal(pkg.version,'60.1.0'); assert.equal(lock.version,'60.1.0');
assert.equal(lock.packages[''].version,'60.1.0'); assert.equal(runner.version,'56.0.0');
assert.match(worker,/version: "60\.1\.0"/); assert.match(sw,/ahmed-ai-v60-omega-genesis/); assert.match(html,/styles-v54\.css/);
const extractStart=app.indexOf('function extractAppForgeFiles(');
const extractEnd=app.indexOf('\nfunction hasForgeTestFile',extractStart);
const helpersStart=extractEnd+1;
const validatorEnd=app.indexOf('\nfunction extractForgeSummary',helpersStart);
assert.ok(extractStart>=0&&extractEnd>extractStart&&validatorEnd>helpersStart);
const helperRuntime=vm.createContext({TextEncoder,Uint8Array,Map,Set,Math,Number,String,Promise,officeBytes:s=>new TextEncoder().encode(String(s))});
vm.runInContext(`${app.slice(extractStart,extractEnd)}\n${app.slice(helpersStart,validatorEnd)}\nthis.extract=extractAppForgeFiles;this.validate=validateGeneratedProject;this.hasTest=hasForgeTestFile;this.complete=completeForgeDocumentation;`,helperRuntime);

// Canonical file blocks and common provider/NVIDIA response variations.
const canonical='```file: index.html\n<html><body>Demo</body></html>```\n```file: styles.css\nbody{}\n```';
assert.equal(helperRuntime.extract(canonical).length,2);
const metadata='```html filename="index.html"\n<html><body>Demo</body></html>```\n```css path="styles.css"\nbody{}\n```';
assert.equal(helperRuntime.extract(metadata).length,2);
const heading='### index.html\n```html\n<html><body>Demo</body></html>```\nFile: app.js\n```javascript\nconsole.log("ok")\n```';
assert.equal(helperRuntime.extract(heading).length,2);
const jsonPack='```json\n{"files":[{"path":"index.html","content":"<html></html>"},{"path":"styles.css","content":"body{}"}]}\n```';
assert.equal(helperRuntime.extract(jsonPack).length,2);

// Missing README/checklist are safely supplied only after two genuine source files exist.
const rawSite=[['index.html','<!doctype html><html><body><main>Site</main></body></html>'],['styles.css','body{font-family:sans-serif}']];
const siteFiles=helperRuntime.complete(rawSite,{kind:'website',stack:'static',platform:'responsive-web'});
assert.ok(siteFiles.some(([p])=>p==='README.md')); assert.ok(siteFiles.some(([p])=>p==='tests/acceptance.md'));
assert.match(siteFiles.find(([p])=>p==='tests/acceptance.md')[1],/manual checks/i);
assert.equal(helperRuntime.validate(siteFiles,{kind:'website',stack:'static'}).ok,true);

// HTML/CSS-only static sites do not fail because they do not need JavaScript.
const noJsValidation=helperRuntime.validate(helperRuntime.complete(rawSite,{kind:'website',stack:'static'}),{kind:'website',stack:'static'});
assert.equal(noJsValidation.ok,true,noJsValidation.errors.join('; '));

// Browser game still requires a real entrypoint and game logic.
const browserGame=helperRuntime.complete([
 ['index.html','<!doctype html><html><body><canvas id="game"></canvas><script src="game.js"></script></body></html>'],
 ['game.js','const canvas=document.querySelector("canvas");canvas.width=640;'],
 ['styles.css','body{margin:0}'],
],{kind:'game',stack:'game-browser'});
assert.equal(helperRuntime.validate(browserGame,{kind:'game',stack:'game-browser'}).ok,true);
const brokenGame=helperRuntime.complete([['README.md','# Game'],['notes.md','not a game']],{kind:'game',stack:'game-browser'});
assert.equal(helperRuntime.validate(brokenGame,{kind:'game',stack:'game-browser'}).ok,false);

// Native Godot projects are not forced to have browser files.
const godot=helperRuntime.complete([
 ['project.godot','config_version=5'],['Scenes/Main.tscn','[gd_scene load_steps=1 format=3]'],['Scripts/main.gd','extends Node2D\nfunc _ready(): pass'],
],{kind:'game',stack:'game-godot'});
const godotResult=helperRuntime.validate(godot,{kind:'game',stack:'game-godot'});
assert.equal(godotResult.ok,true,godotResult.errors.join('; '));

// Test discovery includes directories and common JS/TS test suffixes.
assert.equal(helperRuntime.hasTest([['src/game.test.js','assert.ok(true)']]),true);
assert.equal(helperRuntime.hasTest([['__tests__/game.spec.ts','test()']]),true);
assert.equal(helperRuntime.hasTest([['tests/acceptance.md','# checks']]),true);
assert.equal(helperRuntime.hasTest([['docs/test-plan.md','# plan']]),true);
assert.equal(helperRuntime.hasTest([['tests/readme.md','# not a test']]),false);

// Empty provider responses are not packaged as fake projects.
assert.equal(helperRuntime.extract('Here is your website, enjoy!').length,0);
assert.equal(helperRuntime.complete([['index.html','<html></html>']],{kind:'website',stack:'static'}).length,1);
assert.match(app,/لعبه/); assert.match(app,/انشا/);
assert.match(app,/لم يُرجع محرك NVIDIA ملفات مشروع قابلة للاستخراج/);
assert.match(app,/JavaScript is optional/);
assert.match(app,/const kind=\['static','nextjs'\]\.includes\(stack\)\?'website':'application';queuedAppForgeRequest=\{kind,stack,depth\}/);
console.log('V54 Forge Quality acceptance passed: provider file extraction, documentation repair, static websites, browser games, native Godot projects and test discovery.');
