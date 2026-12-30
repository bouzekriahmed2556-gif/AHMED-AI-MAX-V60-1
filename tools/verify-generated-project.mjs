#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawnSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const MAX_FILES = 500;
const MAX_BYTES = 50 * 1024 * 1024;
const JS_EXT = /\.(?:js|mjs|cjs)$/i;
const SENSITIVE = /(^|\/)(?:\.env(?:\.(?!example$)[^/]*)?|id_rsa|id_ed25519|credentials?\.(?:json|ya?ml|txt)|secrets?\.(?:json|ya?ml|txt))$|\.(?:pem|p12|pfx|key)$/i;
const MIME = { '.html':'text/html; charset=utf-8','.htm':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.woff2':'font/woff2','.woff':'font/woff','.wasm':'application/wasm','.mp4':'video/mp4','.webm':'video/webm','.wav':'audio/wav','.mp3':'audio/mpeg' };

function issue(level, code, message, file = '') { return { level, code, message, ...(file ? { file } : {}) }; }
function normalizeRel(value) { return String(value).replace(/\\/g, '/').replace(/^\.\//, ''); }
function isInside(root, candidate) { const rel = path.relative(root, candidate); return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel)); }

export async function collectProjectFiles(projectDir) {
  const root = await fs.realpath(projectDir);
  const entries = [];
  let totalBytes = 0;
  async function walk(dir) {
    const children = await fs.readdir(dir, { withFileTypes: true });
    for (const child of children) {
      const absolute = path.join(dir, child.name);
      const rel = normalizeRel(path.relative(root, absolute));
      if (child.name === 'node_modules' || child.name === '.git' || child.name === '.next' || child.name === 'dist' || child.name === 'build' || child.name === '__pycache__') continue;
      const stat = await fs.lstat(absolute);
      if (stat.isSymbolicLink()) { entries.push({ path: rel, error: 'symlink_not_followed' }); continue; }
      if (child.isDirectory()) { await walk(absolute); continue; }
      if (!child.isFile()) continue;
      totalBytes += stat.size;
      if (entries.length >= MAX_FILES) throw new Error(`المشروع يتجاوز حد ${MAX_FILES} ملفاً.`);
      if (totalBytes > MAX_BYTES) throw new Error(`المشروع يتجاوز حد ${MAX_BYTES / 1024 / 1024}MB.`);
      const real = await fs.realpath(absolute);
      if (!isInside(root, real)) { entries.push({ path: rel, error: 'path_escape' }); continue; }
      entries.push({ path: rel, absolute, size: stat.size });
    }
  }
  await walk(root);
  return { root, entries, totalBytes };
}

function findFile(files, regex) { return files.find(file => regex.test(file.path.toLowerCase())); }
function resolveLocal(fromPath, ref, known) {
  const value = String(ref || '').trim().split(/[?#]/)[0];
  if (!value || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|data:|mailto:|tel:|blob:)/i.test(value)) return { external: true };
  const base = value.startsWith('/') ? value.slice(1) : path.posix.join(path.posix.dirname(normalizeRel(fromPath)), value);
  const parts = [];
  for (const part of base.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (!parts.length) return { unsafe: true }; parts.pop(); }
    else parts.push(part);
  }
  const normalized = parts.join('/');
  const candidates = [normalized, ...['.js','.mjs','.cjs','.jsx','.ts','.tsx','.css','.json','.svg','.png','.jpg','.jpeg','.webp','.woff','.woff2','.mp4','.webm','.wav','.glb','.gltf'].map(ext => normalized + ext), ...['index.js','index.mjs','index.ts','index.tsx'].map(name => normalized + '/' + name)];
  return candidates.some(candidate => known.has(candidate.toLowerCase())) ? { found: true } : { missing: true };
}

async function detectKind(files, requested = '') {
  if (requested) return requested;
  const has = rx => files.some(file => rx.test(file.path.toLowerCase()));
  if (has(/(^|\/)project\.godot$/)) return 'godot';
  if (has(/(^|\/)projectsettings\/projectversion\.txt$/)) return 'unity';
  if (has(/(^|\/)(main|app)\.py$/)) return 'python';
  const packageFile = files.find(file => /(^|\/)package\.json$/i.test(file.path));
  if (packageFile) {
    try {
      const pkg = JSON.parse(await fs.readFile(packageFile.absolute, 'utf8'));
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      if (deps.expo) return 'expo';
      if (deps.electron) return 'electron';
      if (deps.next) return 'nextjs';
      if (deps.three) return 'game-three';
      if (deps.phaser) return 'game-phaser';
      if (deps.vite && deps.react) return 'vite-react';
      return 'node';
    } catch { return 'node'; }
  }
  if (has(/(^|\/)index\.html$/) && has(/(^|\/)(game|gamescene)\.(js|mjs|ts)$/)) return 'game-browser';
  if (has(/(^|\/)index\.html$/)) return 'web';
  return 'unknown';
}

export async function inspectProject(projectDir, options = {}) {
  const { root, entries, totalBytes } = await collectProjectFiles(projectDir);
  const report = { schemaVersion: 1, projectDir: root, kind: '', createdAt: new Date().toISOString(), totals: { files: entries.length, bytes: totalBytes }, checks: [], warnings: [], errors: [], runtime: { status: 'not_run' }, build: { status: 'not_run' } };
  for (const entry of entries) if (entry.error) report.errors.push(issue('error', entry.error, 'تم رفض رابط رمزي أو مسار خارج مجلد المشروع.', entry.path));
  const files = entries.filter(entry => !entry.error);
  const byLower = new Map(files.map(file => [file.path.toLowerCase(), file]));
  const has = rx => files.some(file => rx.test(file.path.toLowerCase()));
  report.kind = await detectKind(files, options.kind);
  if (!files.length) report.errors.push(issue('error','empty_project','لا توجد ملفات مشروع قابلة للفحص.'));
  if (files.length < 2) report.warnings.push(issue('warning','few_files','عدد الملفات أقل من ملفين؛ قد يكون مشروعاً صغيراً صحيحاً، لكن تحقّق من المحتوى.'));
  const caseNames = new Set();
  for (const file of files) {
    const lower = file.path.toLowerCase();
    if (caseNames.has(lower)) report.errors.push(issue('error','case_collision','هناك أسماء ملفات تختلف فقط بحالة الأحرف.',file.path));
    caseNames.add(lower);
    if (SENSITIVE.test(file.path)) report.errors.push(issue('error','secret_file','تم العثور على ملف قد يحتوي أسراراً أو مفتاحاً خاصاً. احذفه قبل مشاركة المشروع.',file.path));
  }
  if (!has(/(^|\/)readme\.(md|txt)$/i)) report.warnings.push(issue('warning','readme_missing','README غير موجود؛ أضف تعليمات تشغيل وبناء.'));
  const testsPresent = has(/(^|\/)(?:tests?\/.*\.(?:md|txt|js|mjs|cjs|ts|tsx)|__tests__\/.*\.(?:test|spec)\.[cm]?[jt]sx?|[^/]+\.(?:test|spec)\.[cm]?[jt]sx?)$/i);
  if (!testsPresent) report.warnings.push(issue('warning','tests_missing','لم يُعثر على ملف اختبار أو قائمة قبول.'));

  for (const file of files) {
    const ext = path.extname(file.path).toLowerCase();
    if (ext === '.json') {
      try { JSON.parse(await fs.readFile(file.absolute,'utf8')); report.checks.push({ code:'json_valid', file:file.path, status:'pass' }); }
      catch (error) { report.errors.push(issue('error','invalid_json',`JSON غير صالح: ${error.message}`,file.path)); }
    }
    if (JS_EXT.test(file.path)) {
      const result = spawnSync(process.execPath,['--check',file.absolute],{encoding:'utf8',timeout:10000,maxBuffer:1024*1024});
      if (result.status === 0) report.checks.push({ code:'javascript_syntax', file:file.path, status:'pass' });
      else report.errors.push(issue('error','javascript_syntax',String(result.stderr || result.error?.message || 'فشل فحص صياغة JavaScript').trim().slice(0,900),file.path));
    }
    if (ext === '.py') {
      const python = options.python || (process.platform === 'win32' ? 'py' : 'python3');
      const script = 'import ast,sys; ast.parse(open(sys.argv[1], encoding="utf-8").read())';
      const result = spawnSync(python,['-c',script,file.absolute],{encoding:'utf8',timeout:10000,maxBuffer:1024*1024});
      if (result.status === 0) report.checks.push({ code:'python_syntax', file:file.path, status:'pass' });
      else if (result.error?.code === 'ENOENT') report.warnings.push(issue('warning','python_unavailable','Python غير مثبت؛ لم يتم فحص صياغة ملف Python.',file.path));
      else report.errors.push(issue('error','python_syntax',String(result.stderr || result.error?.message || 'Python syntax error').trim().slice(0,900),file.path));
    }
  }

  for (const file of files) {
    const content = await fs.readFile(file.absolute,'utf8').catch(() => '');
    const ext = path.extname(file.path).toLowerCase();
    let refs = [];
    if (['.html','.htm'].includes(ext)) refs = [...content.matchAll(/(?:src|href|poster)=(["'])([^"']+)\1/gi)].map(match => match[2]);
    else if (ext === '.css') refs = [...content.matchAll(/url\(\s*(["']?)([^)'"\s]+)\1\s*\)/gi), ...content.matchAll(/@import\s+(?:url\()?\s*(["'])([^"']+)\1/gi)].map(match => match[2] || match[1]);
    else if (JS_EXT.test(file.path)) refs = [...content.matchAll(/(?:\bimport\s+(?:[^'"\n]*?\s+from\s+)?|\bexport\s+[^'"\n]*?\s+from\s+|\b(?:require|import)\s*\()(["'])(\.{1,2}\/[^"']+)\1/g)].map(match => match[2]);
    for (const ref of refs) {
      const resolved = resolveLocal(file.path,ref,byLower);
      if (resolved.unsafe) report.errors.push(issue('error','path_escape','مرجع محلي يحاول الخروج من مجلد المشروع.',file.path));
      else if (resolved.missing) report.errors.push(issue('error','missing_local_asset',`مرجع محلي غير موجود: ${ref}`,file.path));
      else if (resolved.external) report.warnings.push(issue('warning','external_asset',`اعتماد خارجي غير مشمول في المشروع: ${ref}`,file.path));
    }
  }

  if (report.kind === 'web' || report.kind === 'game-browser') {
    if (!has(/(^|\/)index\.html$/i)) report.errors.push(issue('error','entry_missing','ملف index.html مفقود.'));
    else report.checks.push({ code:'web_entry', status:'pass' });
  } else if (report.kind === 'godot') {
    for (const [rx,label] of [[/(^|\/)project\.godot$/i,'project.godot'],[/\.tscn$/i,'TSCN scene'],[/\.gd$/i,'GDScript']]) if (!has(rx)) report.errors.push(issue('error','native_entry_missing',`مشروع Godot يحتاج ${label}.`));
    if (options.runEngine) report.build = options.allowProjectCode ? runGodot(root) : { status:'blocked', message:'فتح مشروع Godot قد ينفذ إضافات أو سكربتات المشروع. راجع الملفات ثم أعد الطلب مع --run-engine --allow-project-code.' };
    else report.warnings.push(issue('warning','native_build_not_run','لم يتم تشغيل محرّك Godot؛ استخدم --run-engine إن كان مثبتاً.'));
  } else if (report.kind === 'unity') {
    for (const [rx,label] of [[/(^|\/)assets\/.*\.cs$/i,'C# scripts'],[/(^|\/)packages\/manifest\.json$/i,'Packages/manifest.json'],[/(^|\/)projectsettings\/projectversion\.txt$/i,'ProjectVersion.txt']]) if (!has(rx)) report.errors.push(issue('error','native_entry_missing',`مشروع Unity يحتاج ${label}.`));
    if (options.runEngine) report.build = options.allowProjectCode ? runUnity(root) : { status:'blocked', message:'فتح مشروع Unity قد ينفذ محررات وإضافات C#. راجع الملفات ثم أعد الطلب مع --run-engine --allow-project-code.' };
    else report.warnings.push(issue('warning','native_build_not_run','لم يتم تشغيل محرّك Unity؛ استخدم --run-engine إن كان مثبتاً.'));
  } else if (['node','nextjs','expo','electron','vite-react','game-three','game-phaser'].includes(report.kind)) {
    const pkgFile = findFile(files,/(^|\/)package\.json$/i);
    if (pkgFile) {
      let pkg = {}; try { pkg = JSON.parse(await fs.readFile(pkgFile.absolute,'utf8')); } catch { /* invalid JSON was already reported above */ }
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      if (!pkg.scripts?.start && !pkg.scripts?.dev && !pkg.scripts?.build) report.warnings.push(issue('warning','scripts_missing','package.json لا يوفّر start أو dev أو build.',pkgFile.path));
      if (report.kind === 'nextjs') {
        if (!(has(/(^|\/)app\/page\.(tsx|jsx|js|ts)$/) || has(/(^|\/)pages\/index\.(tsx|jsx|js|ts)$/)) || !deps.next) report.errors.push(issue('error','nextjs_contract','مشروع Next.js يحتاج اعتماد next وصفحة app/page أو pages/index.'));
      } else if (report.kind === 'expo') {
        if (!has(/(^|\/)app\.json$/) || !has(/(^|\/)app\.(js|jsx|tsx)$/) || !deps.expo) report.errors.push(issue('error','expo_contract','مشروع Expo يحتاج app.json وApp.js/tsx واعتماد expo.'));
      } else if (report.kind === 'electron') {
        if (!has(/(^|\/)(main|electron)\.(js|cjs|mjs)$/) || !has(/(^|\/)preload\.(js|cjs|mjs)$/)) report.errors.push(issue('error','electron_entrypoints','مشروع Electron يحتاج main وpreload.'));
        const combined = files.filter(file => /\.(?:js|cjs|mjs)$/i.test(file.path)).map(file => fs.readFile(file.absolute,'utf8'));
        const sources = (await Promise.all(combined)).join('\n');
        if (!/contextIsolation\s*:\s*true/.test(sources) || !/nodeIntegration\s*:\s*false/.test(sources)) report.errors.push(issue('error','electron_security','Electron يجب أن يضبط contextIsolation:true وnodeIntegration:false.'));
      } else if (report.kind === 'vite-react') {
        if (!has(/(^|\/)index\.html$/) || !has(/(^|\/)src\/main\.(jsx|tsx|js|ts)$/) || !deps.vite || !deps.react) report.errors.push(issue('error','vite_react_contract','Vite/React يحتاج index.html وsrc/main واعتمادي vite وreact.'));
      } else if (report.kind === 'game-three' || report.kind === 'game-phaser') {
        const expected = report.kind === 'game-three' ? 'three' : 'phaser';
        if (!has(/(^|\/)index\.html$/) || !has(/(^|\/)src\/main\.(js|ts)$/) || !deps[expected]) report.errors.push(issue('error','game_framework_contract',`لعبة ${expected} تحتاج index.html وsrc/main واعتماد ${expected}.`));
        if (!has(/(^|\/)src\/.*(game|scene|world|level).*(\.(js|ts))$/i)) report.warnings.push(issue('warning','game_logic_not_obvious','لم يُعثر على ملف منطق لعب واضح داخل src.'));
      }
      if (pkg.scripts?.build && options.runBuild) report.build = await runNpmBuild(root,options);
      else if (pkg.scripts?.build) report.warnings.push(issue('warning','build_not_run','أمر build موجود لكنه لم يُنفذ. استخدم --run-build --allow-project-code بعد مراجعة الملفات.',pkgFile.path));
    }
  } else if (report.kind === 'python') {
    if (!has(/(^|\/)(main|app)\.py$/)) report.errors.push(issue('error','python_entry_missing','مشروع Python يحتاج main.py أو app.py.'));
    if (!has(/(^|\/)(requirements\.txt|pyproject\.toml)$/)) report.warnings.push(issue('warning','python_dependencies_missing','لم يتم العثور على requirements.txt أو pyproject.toml.'));
  }

  if (options.browser) {
    if (report.kind === 'web' || report.kind === 'game-browser') report.runtime = await runBrowserSmoke(root, { ...options, kind: report.kind });
    else report.runtime = { status:'not_applicable', message:'فحص المتصفح مخصص للمواقع وألعاب المتصفح؛ لم يتم تشغيل مشروع أصلي.' };
    if (report.runtime.status === 'fail') report.errors.push(issue('error','browser_runtime_failed','فشل تشغيل المشروع في Chromium؛ راجع تقرير المتصفح.'));
    if (report.kind === 'game-browser' && report.runtime.status === 'pass') { const d=report.runtime.details||{}; if (!(d.canvasSurfaces>0 || d.svgSurfaces>0)) { report.runtime.status='fail'; report.runtime.errors=['لم تظهر مساحة رسم Canvas أو SVG للعبة بعد التشغيل.']; report.errors.push(issue('error','game_surface_missing','لم تظهر مساحة رسم Canvas أو SVG للعبة بعد التشغيل.')); } }
  }
  if (report.build.status === 'fail') report.errors.push(issue('error','build_failed','فشل البناء الأصلي؛ راجع سجل البناء.'));
  if (['blocked','not_available'].includes(report.build.status)) report.warnings.push(issue('warning','build_not_executed',report.build.message || 'لم يتم تنفيذ البناء الأصلي.'));
  report.status = report.errors.length ? 'fail' : report.warnings.length ? 'pass_with_warnings' : 'pass';
  return report;
}

function runGodot(root) {
  const command = process.env.GODOT_BIN || (process.platform === 'win32' ? 'godot.exe' : 'godot');
  const result = spawnSync(command,['--headless','--editor','--path',root,'--quit'],{encoding:'utf8',timeout:180000,maxBuffer:4*1024*1024});
  if (result.error?.code === 'ENOENT') return { status:'not_available', message:'Godot CLI غير مثبت أو غير موجود في PATH.' };
  return { status:result.status === 0 ? 'pass':'fail', check:'editor_import_or_project_compile', exitCode:result.status, output:String(result.stdout+'\n'+result.stderr).slice(-12000) };
}
function runUnity(root) {
  const command = process.env.UNITY_BIN || (process.platform === 'win32' ? 'Unity.exe' : 'Unity');
  const result = spawnSync(command,['-batchmode','-quit','-projectPath',root],{encoding:'utf8',timeout:300000,maxBuffer:4*1024*1024});
  if (result.error?.code === 'ENOENT') return { status:'not_available', message:'Unity Editor غير مثبت أو غير موجود في PATH.' };
  return { status:result.status === 0 ? 'pass':'fail', check:'editor_import_or_project_compile', exitCode:result.status, output:String(result.stdout+'\n'+result.stderr).slice(-12000) };
}

async function runNpmBuild(root, options) {
  if (!options.allowProjectCode) return { status:'blocked', message:'تشغيل build ينفذ شيفرة المشروع. أعد الطلب مع --allow-project-code بعد مراجعة الملفات.' };
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const install = spawnSync(npm,['ci','--ignore-scripts','--no-audit','--no-fund'],{cwd:root,encoding:'utf8',timeout:300000,maxBuffer:4*1024*1024});
  if (install.status !== 0) return { status:'fail', phase:'npm ci', exitCode:install.status, output:String(install.stdout+'\n'+install.stderr).slice(-12000) };
  const build = spawnSync(npm,['run','build'],{cwd:root,encoding:'utf8',timeout:300000,maxBuffer:4*1024*1024});
  return { status:build.status === 0 ? 'pass':'fail', phase:'npm run build', exitCode:build.status, output:String(build.stdout+'\n'+build.stderr).slice(-12000) };
}

async function findChromium() {
  const candidates = [process.env.CHROME_BIN, process.env.CHROMIUM_BIN,
    '/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA,'Google/Chrome/Application/chrome.exe'),
    process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES,'Google/Chrome/Application/chrome.exe'),
    process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'],'Microsoft/Edge/Application/msedge.exe')].filter(Boolean);
  for (const candidate of candidates) {
    try { await fs.access(candidate); return candidate; } catch { /* try next */ }
  }
  const commands = process.platform === 'win32' ? ['where.exe'] : ['which'];
  for (const name of ['chromium','chromium-browser','google-chrome','google-chrome-stable','microsoft-edge']) {
    const result = spawnSync(commands[0],[name],{encoding:'utf8'});
    if (result.status === 0 && result.stdout.trim()) return result.stdout.trim().split(/\r?\n/)[0];
  }
  return '';
}

export async function runBrowserSmoke(root, options = {}) {
  const chrome = await findChromium();
  if (!chrome) return { status:'not_available', message:'لم يتم العثور على Chromium/Chrome/Edge. يمكن إعادة الفحص بعد تثبيت متصفح مدعوم.' };
  let runtimeScript = `(() => { const errors=[]; const failedResources=[]; addEventListener('error',e=>{if(e instanceof ErrorEvent) errors.push(String(e.message||'runtime error').slice(0,240)); else {const el=e.target; if(el && (el.src||el.href)) failedResources.push(String(el.src||el.href).slice(0,240));}},true); addEventListener('unhandledrejection',e=>errors.push(String(e.reason?.stack||e.reason||'unhandled rejection').slice(0,240))); document.addEventListener('DOMContentLoaded',()=>setTimeout(()=>{const controls=[...document.querySelectorAll('button,a[href],input,select,textarea,[role=button]')];const report={readyState:document.readyState,title:document.title,bodyTextLength:(document.body?.innerText||'').trim().length,controls:controls.length,disabledControls:controls.filter(x=>x.disabled).length,canvas:document.querySelectorAll('canvas').length,canvasSurfaces:[...document.querySelectorAll('canvas')].filter(c=>c.width>0&&c.height>0).length,svgSurfaces:document.querySelectorAll('svg').length,images:document.images.length,errors,failedResources};document.documentElement.setAttribute('data-max-qa',encodeURIComponent(JSON.stringify(report)));},900),{once:true}); })();`;
  const server = createServer(async (req,res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (url.pathname === '/__max_qa__.js') { res.writeHead(200,{'content-type':'text/javascript; charset=utf-8','cache-control':'no-store'}); res.end(runtimeScript); return; }
      let rel = decodeURIComponent(url.pathname).replace(/^\/+/, ''); if (!rel) rel='index.html';
      const target = path.resolve(root,rel);
      if (!isInside(root,target)) { res.writeHead(403); res.end('Forbidden'); return; }
      const stat = await fs.stat(target);
      if (!stat.isFile()) { res.writeHead(404); res.end('Not found'); return; }
      let body = await fs.readFile(target);
      if (/\.html?$/i.test(target)) {
        let html = body.toString('utf8');
        const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'self">`;
        const injection = `${csp}<script defer src="/__max_qa__.js"></script>`;
        html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, match => match + injection.replace(' defer','')) : `<!doctype html><html><head>${injection}</head><body>${html}</body></html>`;
        body = Buffer.from(html);
      }
      const type = MIME[path.extname(target).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200,{'content-type':type,'content-length':body.length,'cache-control':'no-store','x-content-type-options':'nosniff'}); res.end(body);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/`;
  const args = ['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--disable-extensions','--no-first-run','--no-default-browser-check','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1','--virtual-time-budget=3500','--dump-dom',url];
  try {
    const child = spawn(chrome,args,{stdio:['ignore','pipe','pipe']});
    let stdout='',stderr='';
    child.stdout.on('data',chunk=>{stdout+=chunk.toString(); if(stdout.length>4*1024*1024) child.kill('SIGKILL');});
    child.stderr.on('data',chunk=>{stderr+=chunk.toString(); if(stderr.length>2*1024*1024) stderr=stderr.slice(-2*1024*1024);});
    const exit = await new Promise(resolve=>{const timer=setTimeout(()=>{child.kill('SIGKILL');resolve({code:null,timeout:true})},18000);child.on('close',(code)=>{clearTimeout(timer);resolve({code,timeout:false})});});
    const attr = stdout.match(/data-max-qa="([^"]+)"/);
    if (!attr) return { status:'not_run', message:'تعذر الحصول على تقرير من Chromium. قد تمنع سياسة CSP أداة القياس أو لم يكتمل تحميل الصفحة.', browserExitCode:exit.code, browserLog:stderr.slice(-2500) };
    let data;
    try { data=JSON.parse(decodeURIComponent(attr[1])); } catch { return { status:'fail', message:'تعذر تحليل تقرير تشغيل الصفحة.' }; }
    const errors = [...(data.errors||[]), ...(data.failedResources||[]).map(x=>`resource: ${x}`)];
    const passed = data.readyState === 'complete' && data.bodyTextLength > 0 && errors.length === 0;
    return { status:passed?'pass':'fail', browser:'Chromium', url, details:data, errors, browserExitCode:exit.code, browserLog:stderr.slice(-2500) };
  } finally { await new Promise(resolve=>server.close(resolve)); }
}

function parseArgs(argv) {
  const options={}; let dir='';
  for(let i=0;i<argv.length;i++){
    const arg=argv[i];
    if(arg==='--browser') options.browser=true;
    else if(arg==='--run-build') options.runBuild=true;
    else if(arg==='--allow-project-code') options.allowProjectCode=true;
    else if(arg==='--run-engine') options.runEngine=true;
    else if(arg==='--kind') options.kind=argv[++i];
    else if(arg==='--python') options.python=argv[++i];
    else if(arg==='--json') options.json=true;
    else if(!arg.startsWith('-')&&!dir) dir=arg;
  }
  return {dir,options};
}

async function main() {
  const {dir,options}=parseArgs(process.argv.slice(2));
  if(!dir){console.error('Usage: node tools/verify-generated-project.mjs <project-folder> [--browser] [--run-engine --allow-project-code] [--run-build --allow-project-code] [--json]');process.exitCode=2;return;}
  const report=await inspectProject(path.resolve(dir),options);
  if(options.json) console.log(JSON.stringify(report,null,2));
  else {
    console.log(`\nMAX PROJECT QUALITY · ${report.status.toUpperCase()} · ${report.kind}`);
    console.log(`Files: ${report.totals.files} · Size: ${(report.totals.bytes/1024).toFixed(1)} KB`);
    for(const check of report.checks) console.log(`PASS  ${check.code}${check.file?` · ${check.file}`:''}`);
    for(const warning of report.warnings) console.log(`WARN  ${warning.code} · ${warning.message}${warning.file?` · ${warning.file}`:''}`);
    for(const error of report.errors) console.log(`FAIL  ${error.code} · ${error.message}${error.file?` · ${error.file}`:''}`);
    if(report.runtime?.status) console.log(`BROWSER ${report.runtime.status}${report.runtime.message?` · ${report.runtime.message}`:''}`);
    if(report.build?.status) console.log(`BUILD ${report.build.status}${report.build.message?` · ${report.build.message}`:''}`);
  }
  process.exitCode=report.status==='fail'||report.runtime.status==='fail'||report.build.status==='fail'?1:0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main().catch(error=>{console.error(`MAX Project Quality failed: ${error.message}`);process.exitCode=1;});
