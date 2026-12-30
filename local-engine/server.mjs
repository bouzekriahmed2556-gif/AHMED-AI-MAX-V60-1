import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { promises as fs, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
let playwrightModule;
async function getChromium() {
  if (!playwrightModule) playwrightModule = await import('playwright');
  return playwrightModule.chromium;
}

const PORT = Math.max(1, Math.min(65535, Number(process.env.AHMED_ENGINE_PORT || 8877)));
// Deliberately fixed to loopback: the local runner must never bind to a public/LAN interface.
const HOST = '127.0.0.1';
const WORKSPACE_ROOT = path.resolve(process.env.AHMED_ENGINE_WORKSPACE || path.join(os.homedir(), 'AHMED_AI_MAX_WORKSPACES'));
const STATE_DIR = path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'AHMED AI MAX');
const SECRET_FILE = path.join(STATE_DIR, 'local-engine.secret');
const MAX_BODY = 24 * 1024;
const MAX_QUEUE = 12;
const MAX_PARALLEL = 1;
const JOB_TTL_MS = 60 * 60 * 1000;
const MAX_JOB_MS = 10 * 60 * 1000;
const jobs = new Map();
const queue = [];
function nodeVersionSupported(value = process.versions.node) {
  const [major = 0, minor = 0, patch = 0] = String(value).split('.').map(Number);
  return major > 22 || (major === 22 && (minor > 19 || (minor === 19 && patch >= 0)));
}
const rateWindows = new Map();
let activeJobs = 0;
let sharedSecret = '';

const WIN_DEFAULTS = {
  ffmpeg: 'C:\\Users\\bouze\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.1-full_build\\bin\\ffmpeg.exe',
  blender: 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe',
  godot: 'C:\\Users\\bouze\\AppData\\Local\\Microsoft\\WinGet\\Packages\\GodotEngine.GodotEngine_Microsoft.Winget.Source_8wekyb3d8bbwe\\Godot_v4.8-stable_win64_console.exe',
  openscad: 'C:\\Program Files\\OpenSCAD\\openscad.exe',
  freecad: 'C:\\Users\\bouze\\AppData\\Local\\Programs\\FreeCAD 26.3\\bin\\freecadcmd.exe',
  cloudflared: 'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
};

const ENGINE_META = [
  ['ffmpeg', 'FFmpeg', ['فحص الوسائط وتحويل الفيديو والصوت وقصّه عبر presets محددة']],
  ['blender', 'Blender', ['تشغيل رندر ملفات Blend الموجودة']],
  ['godot', 'Godot', ['فحص مشاريع Godot وتصديرها عند وجود Export Preset والقوالب']],
  ['openscad', 'OpenSCAD', ['ترجمة SCAD إلى STL/3MF']],
  ['freecad', 'FreeCAD', ['تصدير FCStd إلى STEP/STL/OBJ']],
  ['playwright', 'Playwright', ['فحص صفحات الويب المحلية والتقاط صورة واكتشاف أخطاء JavaScript']],
];

function inside(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
}

function cleanText(value, max = 12000) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, max);
}

function send(res, status, payload) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  });
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('Request body too large.'), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw Object.assign(new Error('Invalid JSON body.'), { status: 400 }); }
}

function sameSecret(received) {
  const a = Buffer.from(String(received || ''));
  const b = Buffer.from(sharedSecret);
  return a.length === b.length && a.length >= 32 && timingSafeEqual(a, b);
}

function rateAllowed(key, limit = 120) {
  const now = Date.now();
  const item = rateWindows.get(key);
  if (!item || now - item.startedAt > 60_000) {
    if (rateWindows.size > 3000) {
      for (const [k, v] of rateWindows) if (now - v.startedAt > 60_000) rateWindows.delete(k);
    }
    rateWindows.set(key, { startedAt: now, count: 1 });
    return true;
  }
  item.count += 1;
  return item.count <= limit;
}

export function defaultExecutable(id, env = process.env, platform = process.platform) {
  const envKey = `AHMED_${id.toUpperCase()}_PATH`;
  if (String(env[envKey] || '').trim()) return String(env[envKey]).trim();
  if (platform === 'win32') return WIN_DEFAULTS[id] || id;
  return id === 'playwright' ? 'playwright' : id;
}

function executableExists(value) {
  if (path.isAbsolute(value)) return existsSync(value);
  return true; // PATH lookup is verified by the bounded --version probe.
}

export function probeExecutable(executable, args = ['--version']) {
  return new Promise(resolve => {
    if (!executableExists(executable)) return resolve({ available: false, version: '', reason: 'path_not_found' });
    let output = '';
    let settled = false;
    const finish = value => { if (!settled) { settled = true; resolve(value); } };
    let child;
    try { child = spawn(executable, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (error) { return finish({ available: false, version: '', reason: error.code || 'spawn_failed' }); }
    let timer;
    child.stdout.on('data', chunk => { output += chunk.toString(); });
    child.stderr.on('data', chunk => { output += chunk.toString(); });
    timer = setTimeout(() => { child.kill(); finish({ available: false, version: '', reason: 'probe_timeout' }); }, 3500);
    child.on('error', error => { clearTimeout(timer); finish({ available: false, version: '', reason: error.code || 'spawn_failed' }); });
    child.on('close', code => {
      clearTimeout(timer);
      const line = cleanText(output.split(/\r?\n/).find(Boolean) || '', 180);
      finish({ available: code === 0 || Boolean(line), version: line, reason: code === 0 || line ? '' : `exit_${code}` });
    });
  });
}

export function isAllowedLocalUrl(value, env = process.env) {
  try {
    const url = new URL(String(value || ''));
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return false;
    const host = url.hostname.toLowerCase();
    const allow = new Set(['localhost', '127.0.0.1', '[::1]']);
    for (const item of String(env.AHMED_PLAYWRIGHT_ALLOWED_HOSTS || '').split(',')) {
      const domain = item.trim().toLowerCase();
      if (domain) allow.add(domain);
    }
    return allow.has(host);
  } catch { return false; }
}

export function validateRelativePath(value) {
  const raw = String(value || '').trim();
  if (!raw || raw.includes('\0') || path.isAbsolute(raw) || /^[a-zA-Z]:[\\/]/.test(raw) || raw.startsWith('\\\\')) {
    throw new Error('يجب أن يكون المسار نسبياً داخل مجلد المشروع.');
  }
  const parts = raw.replaceAll('\\', '/').split('/');
  if (parts.some(part => !part || part === '.' || part === '..')) throw new Error('المسار يحتوي جزءاً غير مسموح.');
  return parts.join(path.sep);
}

async function resolveProject(projectValue) {
  const rel = validateRelativePath(projectValue);
  const candidate = path.resolve(WORKSPACE_ROOT, rel);
  if (!inside(WORKSPACE_ROOT, candidate)) throw new Error('المشروع خارج مجلد العمل المسموح.');
  const stat = await fs.lstat(candidate);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('مجلد المشروع غير صالح أو رابط رمزي.');
  const real = await fs.realpath(candidate);
  if (!inside(WORKSPACE_ROOT, real)) throw new Error('تم رفض مسار مشروع خارج مجلد العمل.');
  return real;
}

async function resolveProjectFile(projectRoot, relative, allowedExtensions, label = 'الملف') {
  const rel = validateRelativePath(relative);
  const candidate = path.resolve(projectRoot, rel);
  if (!inside(projectRoot, candidate)) throw new Error(`${label}: مسار خارج المشروع.`);
  const stat = await fs.lstat(candidate);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`${label}: الملف غير موجود أو غير صالح.`);
  const real = await fs.realpath(candidate);
  if (!inside(projectRoot, real)) throw new Error(`${label}: تم رفض مسار رمزي خارج المشروع.`);
  if (allowedExtensions?.length && !allowedExtensions.includes(path.extname(real).toLowerCase())) {
    throw new Error(`${label}: امتداد الملف غير مدعوم.`);
  }
  return real;
}

async function ensureSafeDirectory(projectRoot, relative) {
  const rel = validateRelativePath(relative);
  let cursor = projectRoot;
  for (const part of rel.split(path.sep)) {
    const next = path.join(cursor, part);
    try { await fs.mkdir(next); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    const info = await fs.lstat(next);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('تم رفض مجلد داخلي غير آمن أو رابط رمزي.');
    cursor = await fs.realpath(next);
    if (!inside(projectRoot, cursor)) throw new Error('المجلد الداخلي خارج المشروع.');
  }
  return cursor;
}

async function resolveOutput(projectRoot, relative, extensions) {
  const rel = validateRelativePath(relative);
  const parts = rel.split(path.sep);
  const fileName = parts.pop();
  if (!fileName) throw new Error('اسم ملف الإخراج غير صالح.');
  let safeParent = projectRoot;
  // Create each output directory only after checking it is a real directory,
  // so a project symlink cannot cause mkdir to write outside the workspace.
  for (const part of parts) {
    const next = path.join(safeParent, part);
    try { await fs.mkdir(next); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    const info = await fs.lstat(next);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('مجلد الإخراج يحتوي رابطاً رمزياً أو ليس مجلداً عادياً.');
    safeParent = await fs.realpath(next);
    if (!inside(projectRoot, safeParent)) throw new Error('مجلد الإخراج خارج المشروع.');
  }
  const output = path.join(safeParent, fileName);
  if (!inside(projectRoot, output)) throw new Error('ملف الإخراج خارج المشروع.');
  if (extensions?.length && !extensions.includes(path.extname(output).toLowerCase())) throw new Error('امتداد ملف الإخراج غير مدعوم لهذه العملية.');
  try {
    const info = await fs.lstat(output);
    if (info.isSymbolicLink() || !info.isFile()) throw new Error('ملف الإخراج الحالي غير صالح.');
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  return output;
}

function requireConsent(job) {
  if (job.confirmProjectCode !== true) throw new Error('هذه العملية قد تشغّل شيفرة المشروع أو إضافاته. راجع المشروع ثم فعّل تأكيد تشغيل شيفرة المشروع.');
}

export async function buildJobPlan(job, options = {}) {
  const workspaceRoot = path.resolve(options.workspaceRoot || WORKSPACE_ROOT);
  const env = options.env || process.env;
  const projectRel = validateRelativePath(job.project);
  const projectRoot = path.resolve(workspaceRoot, projectRel);
  if (!inside(workspaceRoot, projectRoot)) throw new Error('المشروع خارج مجلد العمل المسموح.');
  const projectStat = await fs.lstat(projectRoot);
  if (!projectStat.isDirectory() || projectStat.isSymbolicLink()) throw new Error('مجلد المشروع غير صالح أو رابط رمزي.');
  const projectReal = await fs.realpath(projectRoot);
  if (!inside(workspaceRoot, projectReal)) throw new Error('تم رفض مسار مشروع خارج مجلد العمل.');
  const root = projectReal;
  const action = String(job.action || '');
  const tool = id => defaultExecutable(id, env, options.platform || process.platform);

  if (action === 'video.probe') {
    const input = await resolveProjectFile(root, job.input, ['.mp4','.mov','.mkv','.webm','.avi','.m4v','.mpg','.mpeg','.wav','.mp3','.m4a','.flac','.ogg'], 'ملف الوسائط');
    const ffmpeg = tool('ffmpeg');
    const ffprobe = path.isAbsolute(ffmpeg) ? path.join(path.dirname(ffmpeg), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe') : 'ffprobe';
    return { action, executable: ffprobe, args: ['-v','error','-show_format','-show_streams','-of','json',input], cwd: root, timeoutMs: 30_000, outputName: path.basename(input) };
  }

  if (action === 'video.transcode') {
    const input = await resolveProjectFile(root, job.input, ['.mp4','.mov','.mkv','.webm','.avi','.m4v','.mpg','.mpeg','.wav','.mp3','.m4a','.flac','.ogg'], 'ملف الوسائط');
    const output = await resolveOutput(root, job.output, ['.mp4','.webm','.gif','.wav','.mp3','.m4a']);
    const ext = path.extname(output).toLowerCase();
    const startSeconds = job.startSeconds == null || job.startSeconds === '' ? 0 : Number(job.startSeconds);
    const durationSeconds = job.durationSeconds == null || job.durationSeconds === '' ? 0 : Number(job.durationSeconds);
    if (!Number.isFinite(startSeconds) || startSeconds < 0 || startSeconds > 86400) throw new Error('وقت بداية القص يجب أن يكون بين 0 و86400 ثانية.');
    if (!Number.isFinite(durationSeconds) || durationSeconds < 0 || durationSeconds > 21600 || (durationSeconds > 0 && durationSeconds < 0.1)) throw new Error('مدة المقطع يجب أن تكون 0 أو بين 0.1 و21600 ثانية.');
    let args = ['-y','-hide_banner'];
    if (startSeconds > 0) args.push('-ss', String(startSeconds));
    args.push('-i', input);
    if (durationSeconds > 0) args.push('-t', String(durationSeconds));
    if (ext === '.mp4') args.push('-c:v','libx264','-preset','medium','-crf','20','-c:a','aac','-b:a','192k','-movflags','+faststart');
    else if (ext === '.webm') args.push('-c:v','libvpx-vp9','-crf','30','-b:v','0','-c:a','libopus');
    else if (ext === '.gif') args.push('-vf','fps=12,scale=960:-1:flags=lanczos','-loop','0');
    else if (ext === '.wav') args.push('-vn','-c:a','pcm_s16le');
    else if (ext === '.mp3') args.push('-vn','-c:a','libmp3lame','-b:a','192k');
    else if (ext === '.m4a') args.push('-vn','-c:a','aac','-b:a','192k');
    args.push(output);
    return { action, executable: tool('ffmpeg'), args, cwd: root, timeoutMs: MAX_JOB_MS, outputName: path.relative(root, output) };
  }

  if (action === 'blender.render_animation') {
    const input = await resolveProjectFile(root, job.input, ['.blend'], 'ملف Blender');
    const output = await resolveOutput(root, job.output, ['.mp4']);
    const scriptDir = await ensureSafeDirectory(root, '.ahmed-engine-tmp');
    const script = path.join(scriptDir, `render-animation-${randomUUID()}.py`);
    const scriptText = [
      'import bpy',
      'scene = bpy.context.scene',
      'if scene is None or scene.camera is None: raise RuntimeError("Blend file has no active scene camera")',
      'scene.render.resolution_x = 1920',
      'scene.render.resolution_y = 1080',
      'scene.render.resolution_percentage = 100',
      "scene.render.image_settings.file_format = 'FFMPEG'",
      "scene.render.ffmpeg.format = 'MPEG4'",
      "scene.render.ffmpeg.codec = 'H264'",
      "scene.render.ffmpeg.audio_codec = 'AAC'",
      "scene.render.ffmpeg.constant_rate_factor = 'MEDIUM'",
      `scene.render.filepath = ${JSON.stringify(output.replaceAll('\\','/'))}`,
      'bpy.ops.render.render(animation=True)',
    ].join('\n');
    await fs.writeFile(script, scriptText, { encoding: 'utf8', mode: 0o600 });
    return { action, executable: tool('blender'), args: ['--disable-autoexec','--background',input,'--python',script], cwd: root, timeoutMs: MAX_JOB_MS, outputName: path.relative(root, output), cleanup: [script] };
  }

  if (action === 'blender.render') {
    const input = await resolveProjectFile(root, job.input, ['.blend'], 'ملف Blender');
    const output = await resolveOutput(root, job.output, ['.png']);
    const scriptDir = await ensureSafeDirectory(root, '.ahmed-engine-tmp');
    const script = path.join(scriptDir, `render-${randomUUID()}.py`);
    const scriptText = [
      'import bpy, os',
      'scene = bpy.context.scene',
      'if scene is None or scene.camera is None: raise RuntimeError("Blend file has no active scene camera")',
      'scene.render.resolution_x = 1920',
      'scene.render.resolution_y = 1080',
      'scene.render.resolution_percentage = 100',
      "scene.render.image_settings.file_format = 'PNG'",
      `scene.render.filepath = ${JSON.stringify(output.replaceAll('\\','/'))}`,
      'bpy.ops.render.render(write_still=True)',
    ].join('\n');
    await fs.writeFile(script, scriptText, { encoding: 'utf8', mode: 0o600 });
    return { action, executable: tool('blender'), args: ['--disable-autoexec','--background',input,'--python',script], cwd: root, timeoutMs: MAX_JOB_MS, outputName: path.relative(root, output), cleanup: [script] };
  }

  if (action === 'godot.validate') {
    requireConsent(job);
    await resolveProjectFile(root, 'project.godot', ['.godot'], 'ملف المشروع');
    return { action, executable: tool('godot'), args: ['--headless','--editor','--path',root,'--quit'], cwd: root, timeoutMs: MAX_JOB_MS, outputName: 'Godot import/editor scan' };
  }

  if (action === 'godot.export') {
    requireConsent(job);
    await resolveProjectFile(root, 'project.godot', ['.godot'], 'ملف المشروع');
    const config = await resolveProjectFile(root, 'export_presets.cfg', ['.cfg'], 'ملف Export Presets');
    const configText = await fs.readFile(config, 'utf8');
    const presets = [...configText.matchAll(/^name\s*=\s*"([^"]+)"/gm)].map(match => match[1]);
    const preset = cleanText(job.preset, 80).trim();
    if (!preset || !presets.includes(preset)) throw new Error('اسم Export Preset غير موجود في export_presets.cfg.');
    const output = await resolveOutput(root, job.output, ['.apk','.aab','.exe','.x86_64','.app','.pck','.zip']);
    return { action, executable: tool('godot'), args: ['--headless','--path',root,'--export-release',preset,output], cwd: root, timeoutMs: MAX_JOB_MS, outputName: path.relative(root, output) };
  }

  if (action === 'openscad.export') {
    const input = await resolveProjectFile(root, job.input, ['.scad'], 'ملف OpenSCAD');
    const output = await resolveOutput(root, job.output, ['.stl','.3mf','.off','.amf','.dxf','.csg']);
    return { action, executable: tool('openscad'), args: ['-o',output,input], cwd: root, timeoutMs: MAX_JOB_MS, outputName: path.relative(root, output) };
  }

  if (action === 'freecad.export') {
    requireConsent(job);
    const input = await resolveProjectFile(root, job.input, ['.fcstd'], 'ملف FreeCAD');
    const output = await resolveOutput(root, job.output, ['.step','.stp','.stl','.obj']);
    const scriptDir = await ensureSafeDirectory(root, '.ahmed-engine-tmp');
    const macro = path.join(scriptDir, `freecad-export-${randomUUID()}.FCMacro`);
    const macroText = [
      'import FreeCAD as App',
      'import os',
      `source = ${JSON.stringify(input)}`,
      `target = ${JSON.stringify(output)}`,
      'doc = App.openDocument(source)',
      'objects = [o for o in doc.Objects if hasattr(o, "Shape") and not o.Shape.isNull()]',
      'if not objects: raise RuntimeError("No exportable solid/shape objects in document")',
      'ext = os.path.splitext(target)[1].lower()',
      'if ext in (".step", ".stp"):',
      '    import Import',
      '    Import.export(objects, target)',
      'elif ext == ".stl":',
      '    import Mesh',
      '    import MeshPart',
      '    meshes = [MeshPart.meshFromShape(Shape=o.Shape, LinearDeflection=0.1, AngularDeflection=0.523599, Relative=False) for o in objects]',
      '    Mesh.export(meshes, target)',
      'elif ext == ".obj":',
      '    import Mesh',
      '    import MeshPart',
      '    meshes = [MeshPart.meshFromShape(Shape=o.Shape, LinearDeflection=0.1, AngularDeflection=0.523599, Relative=False) for o in objects]',
      '    Mesh.export(meshes, target)',
      'App.closeDocument(doc.Name)',
    ].join('\n');
    await fs.writeFile(macro, macroText, { encoding: 'utf8', mode: 0o600 });
    return { action, executable: tool('freecad'), args: [macro], cwd: root, timeoutMs: MAX_JOB_MS, outputName: path.relative(root, output), cleanup: [macro] };
  }

  if (action === 'web.playwright.check') {
    requireConsent(job);
    const url = String(job.url || '').trim();
    if (!isAllowedLocalUrl(url, env)) throw new Error('Playwright يسمح افتراضياً بعناوين localhost فقط. أضف نطاقاً موثوقاً إلى AHMED_PLAYWRIGHT_ALLOWED_HOSTS عند الحاجة.');
    const output = await resolveOutput(root, job.output || 'reports/playwright-check.png', ['.png']);
    return { action, browser: true, url, cwd: root, timeoutMs: 45_000, output, outputName: path.relative(root, output) };
  }

  if (action === 'project.node.build' || action === 'project.node.test') {
    requireConsent(job);
    const packageFile = await resolveProjectFile(root, 'package.json', ['.json'], 'package.json');
    const pkg = JSON.parse(await fs.readFile(packageFile, 'utf8'));
    const scriptName = action === 'project.node.build' ? 'build' : 'test';
    if (!pkg.scripts || typeof pkg.scripts[scriptName] !== 'string' || !pkg.scripts[scriptName].trim()) {
      throw new Error(`لا يوجد script باسم ${scriptName} في package.json.`);
    }
    const platform = options.platform || process.platform;
    const executable = platform === 'win32' ? (env.ComSpec || 'cmd.exe') : 'npm';
    const args = platform === 'win32' ? ['/d','/s','/c',`npm run ${scriptName}`] : ['run',scriptName];
    return { action, executable, args, cwd: root, timeoutMs: MAX_JOB_MS, outputName: `npm run ${scriptName}` };
  }

  throw new Error('عملية المحرك غير مدعومة. لا يسمح هذا الـRunner بأوامر shell أو أوامر عامة.');
}

function restrictedChildEnvironment() {
  const windowsKeys = ['PATH','PATHEXT','SYSTEMROOT','WINDIR','TEMP','TMP','USERPROFILE','APPDATA','LOCALAPPDATA','PROGRAMFILES','PROGRAMFILES(X86)','COMMONPROGRAMFILES','HOMEDRIVE','HOMEPATH','COMSPEC','USERNAME','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS'];
  const unixKeys = ['PATH','HOME','TMPDIR','LANG','LC_ALL','LC_CTYPE','DISPLAY','WAYLAND_DISPLAY','XDG_RUNTIME_DIR','XDG_CONFIG_HOME','XDG_DATA_HOME'];
  const allowed = new Set(process.platform === 'win32' ? windowsKeys : unixKeys);
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (allowed.has(key.toUpperCase()) && typeof value === 'string') env[key] = value;
  env.CI = '1';
  env.NO_COLOR = '1';
  return env;
}

async function runExternal(plan) {
  return new Promise(resolve => {
    let stdout = '';
    let stderr = '';
    let closed = false;
    let timer = null;
    const finish = result => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      resolve({ ...result, stdout: cleanText(stdout), stderr: cleanText(stderr) });
    };
    let child;
    try {
      child = spawn(plan.executable, plan.args, {
        cwd: plan.cwd,
        windowsHide: true,
        shell: false,
        stdio: ['ignore','pipe','pipe'],
        env: restrictedChildEnvironment(),
      });
    } catch (error) {
      return finish({ success: false, code: null, error: error.code || 'spawn_failed', timedOut: false });
    }
    child.stdout.on('data', chunk => { if (stdout.length < 16000) stdout += chunk.toString(); });
    child.stderr.on('data', chunk => { if (stderr.length < 10000) stderr += chunk.toString(); });
    timer = setTimeout(() => {
      child.kill();
      finish({ success: false, code: null, error: 'timeout', timedOut: true });
    }, Math.max(1000, Math.min(MAX_JOB_MS, plan.timeoutMs || 60_000)));
    child.on('error', error => finish({ success: false, code: null, error: error.code || 'spawn_failed', timedOut: false }));
    child.on('close', code => finish({ success: code === 0, code, error: code === 0 ? '' : 'process_failed', timedOut: false }));
  });
}

async function runPlaywright(plan) {
  let browser;
  const errors = [];
  try {
    const chromium = await getChromium();
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.route('**/*', route => isAllowedLocalUrl(route.request().url()) ? route.continue() : route.abort('blockedbyclient'));
    page.on('pageerror', error => errors.push(cleanText(error.message, 500)));
    page.on('console', message => { if (message.type() === 'error') errors.push(cleanText(message.text(), 500)); });
    const response = await page.goto(plan.url, { waitUntil: 'domcontentloaded', timeout: 25_000 });
    await page.waitForLoadState('networkidle', { timeout: 4500 }).catch(() => {});
    await page.screenshot({ path: plan.output, fullPage: true, animations: 'disabled' });
    return {
      success: Boolean(response && response.status() < 400 && errors.length === 0),
      code: response?.status() || null,
      stdout: `URL: ${plan.url}\nTitle: ${await page.title()}\nScreenshot: ${plan.outputName}`,
      stderr: errors.slice(0, 20).join('\n'),
      error: response && response.status() < 400 ? '' : `http_${response?.status() || 'no_response'}`,
      timedOut: false,
    };
  } catch (error) {
    return { success: false, code: null, stdout: '', stderr: cleanText(error?.message || 'Playwright failed'), error: 'playwright_failed', timedOut: /timeout/i.test(String(error?.message || '')) };
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

function publicJob(job) {
  return {
    id: job.id,
    action: job.action,
    status: job.status,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    startedAt: job.startedAt || null,
    finishedAt: job.finishedAt || null,
    durationMs: job.durationMs || 0,
    success: job.success ?? null,
    exitCode: job.exitCode ?? null,
    outputName: job.outputName || '',
    stdout: cleanText(job.stdout || '', 9000),
    stderr: cleanText(job.stderr || '', 6000),
    error: cleanText(job.error || '', 800),
    timedOut: job.timedOut === true,
  };
}

async function executeJob(jobRecord) {
  jobRecord.status = 'running';
  jobRecord.startedAt = Date.now();
  jobRecord.updatedAt = Date.now();
  let plan;
  try {
    plan = await buildJobPlan(jobRecord.request);
    jobRecord.outputName = plan.outputName || '';
    let result;
    if (plan.browser) result = await runPlaywright(plan);
    else result = await runExternal(plan);
    jobRecord.success = result.success;
    jobRecord.exitCode = result.code;
    jobRecord.stdout = result.stdout;
    jobRecord.stderr = result.stderr;
    jobRecord.error = result.error;
    jobRecord.timedOut = result.timedOut;
    jobRecord.status = result.success ? 'succeeded' : 'failed';
  } catch (error) {
    jobRecord.success = false;
    jobRecord.status = 'failed';
    jobRecord.error = cleanText(error?.message || 'Job failed', 800);
  } finally {
    if (plan?.cleanup) await Promise.all(plan.cleanup.map(file => fs.rm(file, { force: true }).catch(() => {})));
    jobRecord.finishedAt = Date.now();
    jobRecord.updatedAt = Date.now();
    jobRecord.durationMs = jobRecord.finishedAt - jobRecord.startedAt;
    activeJobs = Math.max(0, activeJobs - 1);
    pumpQueue();
  }
}

function pumpQueue() {
  while (activeJobs < MAX_PARALLEL && queue.length) {
    const id = queue.shift();
    const job = jobs.get(id);
    if (!job || job.status !== 'queued') continue;
    activeJobs += 1;
    void executeJob(job);
  }
}

function enqueueJob(request) {
  if (queue.length + activeJobs >= MAX_QUEUE) throw Object.assign(new Error('قائمة المحركات ممتلئة. انتظر انتهاء عملية ثم أعد المحاولة.'), { status: 429 });
  const id = randomUUID();
  const now = Date.now();
  const job = { id, request, action: cleanText(request.action, 80), status: 'queued', createdAt: now, updatedAt: now };
  jobs.set(id, job);
  queue.push(id);
  pumpQueue();
  return publicJob(job);
}

async function getEngineInventory() {
  const rows = await Promise.all(ENGINE_META.map(async ([id, name, capabilities]) => {
    if (id === 'playwright') {
      try {
        const chromium = await getChromium();
        const browserPath = chromium.executablePath();
        const browserReady = existsSync(browserPath);
        return { id, name, available: true, ready: browserReady, version: browserReady ? 'Playwright package + Chromium' : 'Playwright package installed; Chromium browser missing', capabilities, setup: browserReady ? '' : 'شغّل: npx playwright install chromium' };
      } catch {
        return { id, name, available: false, ready: false, version: '', capabilities, setup: 'ثبّت الاعتماديات: npm ci ثم npx playwright install chromium' };
      }
    }
    const executable = defaultExecutable(id);
    const result = await probeExecutable(executable, ['--version']);
    if (id === 'ffmpeg' && result.available) {
      const ffprobe = path.isAbsolute(executable) ? path.join(path.dirname(executable), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe') : 'ffprobe';
      const probeResult = await probeExecutable(ffprobe, ['-version']);
      return { id, name, available: true, ready: probeResult.available, version: result.version, capabilities, setup: probeResult.available ? '' : 'FFmpeg موجود لكن ffprobe غير موجود بجانبه أو في PATH.' };
    }
    return { id, name, available: result.available, ready: result.available, version: result.version, capabilities, setup: result.available ? '' : 'تحقق من مسار البرنامج أو متغير AHMED_*_PATH.' };
  }));
  return {
    checkedAt: new Date().toISOString(),
    platform: process.platform,
    nodeVersion: process.version,
    workspaceReady: existsSync(WORKSPACE_ROOT),
    workspaceLabel: path.basename(WORKSPACE_ROOT),
    queue: { waiting: queue.length, active: activeJobs, limit: MAX_QUEUE },
    engines: rows,
  };
}

async function loadSecret() {
  const fromEnv = String(process.env.LOCAL_ENGINE_SECRET || '').trim();
  if (fromEnv.length >= 32) return fromEnv;
  await fs.mkdir(STATE_DIR, { recursive: true });
  try {
    const existing = (await fs.readFile(SECRET_FILE, 'utf8')).trim();
    if (existing.length >= 32) return existing;
  } catch {}
  const created = randomBytes(48).toString('hex');
  await fs.writeFile(SECRET_FILE, `${created}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' }).catch(async error => {
    if (error.code !== 'EEXIST') throw error;
  });
  return (await fs.readFile(SECRET_FILE, 'utf8')).trim();
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, {
      ok: true,
      service: 'ahmed-ai-max-v57-local-engine',
      ready: sharedSecret.length >= 32 && nodeVersionSupported(),
      platform: process.platform,
      nodeVersion: process.version,
      queue: { waiting: queue.length, active: activeJobs },
    });
  }

  const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!sameSecret(auth)) return send(res, 401, { error: 'Unauthorized.' });
  const remote = String(req.socket.remoteAddress || 'local');
  if (!rateAllowed(remote)) return send(res, 429, { error: 'Rate limit exceeded.' });

  if (req.method === 'GET' && url.pathname === '/v1/engines') {
    return send(res, 200, await getEngineInventory());
  }

  if (req.method === 'POST' && url.pathname === '/v1/jobs') {
    let body;
    try { body = await readBody(req); }
    catch (error) { return send(res, error.status || 400, { error: cleanText(error.message, 300) }); }
    try {
      const accepted = enqueueJob(body || {});
      return send(res, 202, accepted);
    } catch (error) {
      return send(res, error.status || 400, { error: cleanText(error.message, 500) });
    }
  }

  const match = url.pathname.match(/^\/v1\/jobs\/([0-9a-f-]{36})$/i);
  if (req.method === 'GET' && match) {
    const job = jobs.get(match[1]);
    if (!job) return send(res, 404, { error: 'Job not found or expired.' });
    return send(res, 200, publicJob(job));
  }
  return send(res, 404, { error: 'Not found.' });
});

server.requestTimeout = 30_000;
server.headersTimeout = 15_000;
server.keepAliveTimeout = 5_000;

async function start() {
  if (!nodeVersionSupported()) throw new Error(`Node.js 22.19.0+ is required; current version is ${process.versions.node}.`);
  sharedSecret = await loadSecret();
  await fs.mkdir(WORKSPACE_ROOT, { recursive: true });
  setInterval(() => {
    const cutoff = Date.now() - JOB_TTL_MS;
    for (const [id, job] of jobs) if (job.finishedAt && job.finishedAt < cutoff) jobs.delete(id);
  }, 60_000).unref();
  server.listen(PORT, HOST, () => {
    console.log(`AHMED AI MAX V59 Local Engine (V57-compatible core) listening on http://${HOST}:${PORT}`);
    console.log(`Workspace: ${WORKSPACE_ROOT}`);
    console.log(`Secret file: ${SECRET_FILE}`);
    console.log('The shared secret is not printed. V59 Local Agent uses it locally; no manual Tunnel or Bridge setup is required.');
  });
}

const thisFile = fileURLToPath(import.meta.url);
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === pathToFileURL(thisFile).href) {
  start().catch(error => { console.error('Local Engine startup failed:', error.message); process.exitCode = 1; });
}
