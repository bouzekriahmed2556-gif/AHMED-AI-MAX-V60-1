import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const read = name => readFile(new URL(name, import.meta.url), 'utf8');
const [app, html, worker, versionText, pkgText, lockText, runnerText, sw, deploy, readme] = await Promise.all([
  read('./public/app.js'), read('./public/index.html'), read('./src/index.js'), read('./public/version.json'),
  read('./package.json'), read('./package-lock.json'), read('./runner-service/package.json'), read('./public/sw.js'), read('./DEPLOY_V51.bat'), read('./README_V51_AR.md'),
]);
const version=JSON.parse(versionText),pkg=JSON.parse(pkgText),lock=JSON.parse(lockText),runner=JSON.parse(runnerText);
assert.equal(version.version,'60.1.0');
assert.equal(pkg.version,'60.1.0');
assert.equal(lock.version,'60.1.0');
assert.equal(lock.packages[''].version,'60.1.0');
assert.equal(runner.version,'56.0.0');
assert.match(worker,/version: "60\.1\.0"/);
assert.match(sw,/ahmed-ai-v60-omega-genesis/);
assert.match(html,/option value="nextjs"/);
assert.match(html,/option value="expo"/);
assert.match(html,/option value="electron"/);
assert.match(app,/forgeRequest:Boolean\(appForgeRequest\)/);
assert.match(app,/inferForgeRequest\(q\)/);
assert.match(app,/MAX OMEGA BUILD ENGINE/);
assert.match(app,/This is a build request, not a request for advice/);
assert.match(app,/if\(restoreAutoMode&&mode==='code'\)setMode\('auto'\)/);
assert.match(worker,/forgeRequest \? 8192/);
assert.match(deploy,/call npm ci/);
assert.match(deploy,/call npm test/);
assert.match(deploy,/call npx wrangler deploy/);
assert.match(deploy,/V51.1 adds no D1 migration/i);
assert.match(readme,/MAX BUILD ENGINE/);
assert.match(readme,/APK\/AAB/);

const inferStart=app.indexOf('function inferForgeRequest(');
const inferEnd=app.indexOf('\nasync function send(){',inferStart);
assert.ok(inferStart>=0&&inferEnd>inferStart);
const inferRuntime=vm.createContext({});
vm.runInContext(`${app.slice(inferStart,inferEnd)};this.infer=inferForgeRequest;`,inferRuntime);
const infer=inferRuntime.infer;
assert.equal(infer('أنشئ لي موقعاً احترافياً لمطعم').kind,'website');
assert.equal(infer('أنشئ لي موقعاً احترافياً لمطعم').stack,'static');
assert.equal(infer('أريد موقعاً احترافياً لمطعمي').kind,'website');
assert.equal(infer('I need a website for my design studio').kind,'website');
assert.equal(infer('اصنع لي تطبيق أندرويد لإدارة المهام').stack,'expo');
assert.equal(infer('Create a Windows desktop application').stack,'electron');
assert.equal(infer('Create a React web app for a clinic').stack,'vite-react');
assert.equal(infer('Build a Next.js website for a school').stack,'nextjs');
assert.equal(infer('I need a website with accounts and database').stack,'nextjs');
assert.equal(infer('I want a web app with database and login').stack,'nextjs');
assert.equal(infer('Build a REST API for a booking system').stack,'node-api');
assert.equal(infer('Make a 3D racing game for Android').kind,'game');
assert.equal(infer('Make a 3D racing game for Android').stack,'game-godot');
assert.equal(infer('Build a Three.js game for Android').platform,'android-web');
assert.equal(infer('أريد لعبة سباق سيارات للأندرويد').stack,'game-godot');
assert.equal(infer('أريد لعبة سباق سيارات للكمبيوتر').stack,'game-godot');
assert.equal(infer('أريد لعبة هاتف').stack,'game-godot');
assert.equal(infer('أريد لعبة iOS').stack,'game-godot');
assert.equal(infer('اصنع لي سباق سيارات ثلاثي الأبعاد للمتصفح').kind,'game');
assert.equal(infer('I need an online store').kind,'website');
assert.equal(infer('How to build a website'),null);
assert.equal(infer('اشرح لي طريقة إنشاء موقع'),null);

const helperStart=app.indexOf('function projectPathIsSafe(');
const helperEnd=app.indexOf('\nfunction openAppForge',helperStart);
assert.ok(helperStart>=0&&helperEnd>helperStart);
const runtime=vm.createContext({TextEncoder,Uint8Array,Map,Set,Math,Number,String,Promise,window:{addEventListener(){}},officeBytes:s=>new TextEncoder().encode(String(s))});
const testGateStart=app.indexOf('function hasForgeTestFile(');const testGateEnd=app.indexOf('\nfunction buildForgeReadme',testGateStart);const testGate=app.slice(testGateStart,testGateEnd);
vm.runInContext(`${testGate}\n${app.slice(helperStart,helperEnd)};this.safe=projectPathIsSafe;this.resolve=resolveProjectReference;this.validate=validateGeneratedProject;`,runtime);
assert.equal(runtime.safe('../secrets.txt'),false);
assert.equal(runtime.safe('.env'),false);
assert.equal(runtime.safe('.env.local'),false);
assert.equal(runtime.safe('config/.env.production'),false);
assert.equal(runtime.safe('.env.example'),true);
const expoFiles=[
 ['README.md','# Expo app\nRun npm install then npm start.'],
 ['package.json',JSON.stringify({scripts:{start:'expo start'},dependencies:{expo:'~52.0.0'}})],
 ['app.json',JSON.stringify({expo:{name:'Task App',slug:'task-app'}})],
 ['App.js','export default function App(){return null;}'],
 ['tests/acceptance.md','# Acceptance\n- App boots\n- Task flow works'],
];
const expoValidation=runtime.validate(expoFiles,{kind:'application',stack:'expo'});
assert.equal(expoValidation.ok,true,expoValidation.errors.join('; '));
const electronFiles=[
 ['README.md','# Desktop app\nRun npm install then npm start.'],
 ['package.json',JSON.stringify({scripts:{start:'electron .'},devDependencies:{electron:'^35.0.0'}})],
 ['main.js','const options = { contextIsolation: true, nodeIntegration: false };'],
 ['preload.js','const { contextBridge } = require("electron");'],
 ['tests/acceptance.md','# Acceptance\n- App opens\n- IPC allowlist works'],
];
const electronValidation=runtime.validate(electronFiles,{kind:'application',stack:'electron'});
assert.equal(electronValidation.ok,true,electronValidation.errors.join('; '));
const badImports=[
 ['README.md','# Website'],
 ['index.html','<html><body><script src="main.js"></script></body></html>'],
 ['main.js','import thing from "./missing-module.js";'],
 ['tests/acceptance.md','# Acceptance'],
];
const importValidation=runtime.validate(badImports,{kind:'website',stack:'static'});
assert.equal(importValidation.ok,false);
assert.ok(importValidation.errors.some(error=>error.includes('مرجع برمجي محلي غير موجود')));
console.log('V51 OMEGA EVOLUTION acceptance passed: natural-language composer routing, project token budget, expanded app stacks, safe path policy, JSON/local-import validation and Electron security gates.');
