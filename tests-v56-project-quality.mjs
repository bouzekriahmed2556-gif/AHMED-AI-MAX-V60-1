import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inspectProject, runBrowserSmoke } from './tools/verify-generated-project.mjs';

const root = await fs.mkdtemp(path.join(os.tmpdir(),'max-quality-v56-'));
try {
  await fs.writeFile(path.join(root,'index.html'),`<!doctype html><html><head><meta charset="utf-8"><title>MAX smoke test</title><link rel="stylesheet" href="styles.css"><script src="app.js"></script></head><body><main><h1>Project works</h1><button id="run" onclick="document.getElementById('result').textContent='clicked'">Run</button><p id="result">ready</p></main></body></html>`);
  await fs.writeFile(path.join(root,'styles.css'),'body{font-family:Arial} main{padding:2rem}');
  await fs.writeFile(path.join(root,'app.js'),`document.addEventListener('DOMContentLoaded',()=>{document.body.dataset.booted='true'});`);
  await fs.writeFile(path.join(root,'README.md'),'# Test project\n\nRun index.html.');
  await fs.mkdir(path.join(root,'tests'));
  await fs.writeFile(path.join(root,'tests','acceptance.md'),'# Acceptance\n- [ ] Open page');
  const report = await inspectProject(root);
  assert.equal(report.kind,'web');
  assert.equal(report.errors.length,0,report.errors.map(x=>x.message).join('; '));
  assert.ok(report.checks.some(x=>x.code==='javascript_syntax'));

  const browser = await runBrowserSmoke(root);
  if (browser.status === 'pass') {
    assert.equal(browser.details.controls,1);
    assert.ok(browser.details.bodyTextLength>0);
  } else if (browser.status === 'fail') {
    assert.fail(JSON.stringify(browser,null,2));
  }

  await fs.writeFile(path.join(root,'broken.js'),'function { this is invalid');
  const syntaxFail = await inspectProject(root);
  assert.ok(syntaxFail.errors.some(x=>x.code==='javascript_syntax'));
  await fs.rm(path.join(root,'broken.js'));
  await fs.writeFile(path.join(root,'styles.css'),'body{background:url("missing.png")}');
  const missingAsset = await inspectProject(root);
  assert.ok(missingAsset.errors.some(x=>x.code==='missing_local_asset'));
  await fs.writeFile(path.join(root,'.env'),'SECRET=do-not-share');
  const secretFail = await inspectProject(root);
  assert.ok(secretFail.errors.some(x=>x.code==='secret_file'));

  const browserGameRoot = await fs.mkdtemp(path.join(os.tmpdir(),'max-game-quality-v56-'));
  try {
    await fs.writeFile(path.join(browserGameRoot,'index.html'), '<!doctype html><canvas id="game" width=640 height=360></canvas><script src="game.js"></script>');
    await fs.writeFile(path.join(browserGameRoot,'game.js'), 'const canvas=document.querySelector("#game"); const ctx=canvas.getContext("2d"); ctx.fillRect(0,0,20,20);');
    await fs.writeFile(path.join(browserGameRoot,'README.md'), '# Browser game');
    await fs.mkdir(path.join(browserGameRoot,'tests'));
    await fs.writeFile(path.join(browserGameRoot,'tests','acceptance.md'), '# Play a complete round');
    const gameReport = await inspectProject(browserGameRoot);
    assert.equal(gameReport.kind, 'game-browser');
    assert.equal(gameReport.errors.length, 0, gameReport.errors.map(x=>x.message).join('; '));
  } finally { await fs.rm(browserGameRoot,{recursive:true,force:true}); }

  const nativeRoot = await fs.mkdtemp(path.join(os.tmpdir(),'max-godot-quality-v56-'));
  try {
    await fs.writeFile(path.join(nativeRoot,'project.godot'), '[application]\nconfig/name="MAX"\n');
    await fs.writeFile(path.join(nativeRoot,'main.tscn'), '[gd_scene format=3]\n[node name="Main" type="Node2D"]');
    await fs.writeFile(path.join(nativeRoot,'main.gd'), 'extends Node2D\n');
    const gated = await inspectProject(nativeRoot, { runEngine: true });
    assert.equal(gated.kind, 'godot');
    assert.equal(gated.build.status, 'blocked', 'engine open must require explicit project-code approval');
  } finally { await fs.rm(nativeRoot,{recursive:true,force:true}); }

  const nextRoot = await fs.mkdtemp(path.join(os.tmpdir(),'max-next-quality-v56-'));
  try {
    await fs.writeFile(path.join(nextRoot,'package.json'), JSON.stringify({dependencies:{next:'15.0.0'},scripts:{build:'next build'}}));
    await fs.mkdir(path.join(nextRoot,'app'));
    await fs.writeFile(path.join(nextRoot,'app','page.tsx'), 'export default function Page(){return <main>hello</main>}');
    const nextReport = await inspectProject(nextRoot);
    assert.equal(nextReport.kind, 'nextjs');
    assert.equal(nextReport.errors.length, 0, nextReport.errors.map(x=>x.message).join('; '));
    const buildGated = await inspectProject(nextRoot, { runBuild: true });
    assert.equal(buildGated.build.status, 'blocked', 'build scripts must not run without explicit project-code approval');
  } finally { await fs.rm(nextRoot,{recursive:true,force:true}); }

  console.log(`V56 Project Quality acceptance passed: project inventory, README/tests, JavaScript syntax, missing-asset detection, secret-file detection${browser.status==='pass'?' and real Chromium runtime smoke':''}.`);
} finally {
  await fs.rm(root,{recursive:true,force:true});
}
