import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { buildJobPlan, defaultExecutable, isAllowedLocalUrl, validateRelativePath, probeExecutable } from './local-engine/server.mjs';
import { localEngineSecretPath, readLocalEngineSecret, verifyLocalEngineTunnel } from './tools/v57-bridge-config.mjs';
import { isLocalEngineConfigured } from './src/index.js';

const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ahmed-v57-engine-'));
const project = path.join(temp, 'demo');
await fs.mkdir(project, { recursive: true });
await fs.writeFile(path.join(project, 'clip.mp4'), 'fake-video');
await fs.writeFile(path.join(project, 'model.scad'), 'cube([10, 10, 10]);');
await fs.writeFile(path.join(project, 'scene.blend'), 'fake-blend');
await fs.writeFile(path.join(project, 'model.FCStd'), 'fake-freecad');
await fs.writeFile(path.join(project, 'project.godot'), 'config_version=5\n');
await fs.writeFile(path.join(project, 'export_presets.cfg'), '[preset.0]\nname="Windows Desktop"\n');
await fs.writeFile(path.join(project, 'package.json'), JSON.stringify({ scripts: { build: 'vite build', test: 'node --test' } }));

try {
  assert.equal(validateRelativePath('games/demo'), path.join('games', 'demo'));
  assert.throws(() => validateRelativePath('../outside'), /غير مسموح|نسبياً/);
  assert.throws(() => validateRelativePath('C:\\Users\\someone\\Desktop'), /نسبياً/);
  assert.equal(isAllowedLocalUrl('http://127.0.0.1:3000'), true);
  assert.equal(isAllowedLocalUrl('http://localhost:5173'), true);
  assert.equal(isAllowedLocalUrl('https://example.com'), false);
  assert.equal(isAllowedLocalUrl('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(isAllowedLocalUrl('https://preview.example.test', { AHMED_PLAYWRIGHT_ALLOWED_HOSTS: 'preview.example.test' }), true);
  assert.equal(defaultExecutable('blender', { AHMED_BLENDER_PATH: '/custom/blender' }, 'linux'), '/custom/blender');
  assert.equal(isLocalEngineConfigured({ LOCAL_ENGINE_URL: 'https://tunnel.example.test', LOCAL_ENGINE_SECRET: 'x'.repeat(48) }), true);
  assert.equal(isLocalEngineConfigured({ LOCAL_ENGINE_URL: 'http://tunnel.example.test', LOCAL_ENGINE_SECRET: 'x'.repeat(48) }), false);
  assert.equal(isLocalEngineConfigured({ LOCAL_ENGINE_URL: 'https://tunnel.example.test', LOCAL_ENGINE_SECRET: 'short' }), false);

  const stateRoot = path.join(temp, 'roaming');
  const bridgeEnv = { APPDATA: stateRoot, AHMED_ENGINE_PORT: '8877' };
  const secretFile = localEngineSecretPath(bridgeEnv, temp);
  const readyFetch = async () => ({ ok: true, json: async () => ({ service: 'ahmed-ai-max-v57-local-engine', ready: true }) });
  await assert.rejects(() => readLocalEngineSecret({ env: bridgeEnv, fetchImpl: readyFetch, secretFile }), /لم ينشئ Runner السر بعد/);
  await fs.mkdir(path.dirname(secretFile), { recursive: true });
  const localSecret = 'v57-test-secret-'.padEnd(48, 's');
  await fs.writeFile(secretFile, `${localSecret}\n`, 'utf8');
  assert.equal(await readLocalEngineSecret({ env: bridgeEnv, fetchImpl: readyFetch, secretFile }), localSecret);
  await assert.rejects(() => readLocalEngineSecret({ env: bridgeEnv, fetchImpl: async () => { throw new Error('offline'); }, secretFile }), /Local Runner غير متصل/);
  await assert.rejects(() => readLocalEngineSecret({ env: bridgeEnv, fetchImpl: async () => ({ ok: true, json: async () => ({ service: 'ahmed-ai-max-v57-local-engine', ready: false }) }), secretFile }), /غير جاهز/);
  await assert.rejects(() => readLocalEngineSecret({ env: bridgeEnv, fetchImpl: async () => ({ ok: true, json: async () => ({ service: 'other-service', ready: true }) }), secretFile }), /لا يشير إلى AHMED AI MAX V57/);

  const tunnelSecret = 'v57-local-tunnel-secret-'.padEnd(48, 't');
  const tunnelFetch = async (url, options = {}) => {
    assert.equal(new URL(url).hostname, 'tunnel.example.test');
    if (new URL(url).pathname === '/health') return new Response(JSON.stringify({ service: 'ahmed-ai-max-v57-local-engine', ready: true }), { status: 200, headers: { 'content-type': 'application/json' } });
    assert.equal(options.headers.authorization, `Bearer ${tunnelSecret}`);
    return new Response(JSON.stringify({ engines: [{ id: 'ffmpeg', ready: true }, { id: 'blender', ready: false }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  assert.deepEqual(await verifyLocalEngineTunnel('https://tunnel.example.test', tunnelSecret, { fetchImpl: tunnelFetch }), { engineCount: 2, readyCount: 1 });
  await assert.rejects(() => verifyLocalEngineTunnel('https://tunnel.example.test', tunnelSecret, { fetchImpl: async () => new Response('denied', { status: 403 }) }), /HTTP 403.*Tunnel\/Access/);
  await assert.rejects(() => verifyLocalEngineTunnel('https://tunnel.example.test', tunnelSecret, { fetchImpl: async () => new Response('<html><h1>Error 1033</h1>Cloudflare Tunnel error</html>', { status: 530 }) }), /Error 1033.*جلسة Tunnel نشطة.*لم يتم تغيير أسرار Worker/);
  await assert.rejects(() => verifyLocalEngineTunnel('https://tunnel.example.test', tunnelSecret, { fetchImpl: async () => new Response('<html><h1>Error 1016</h1></html>', { status: 530 }) }), /HTTP 530/);
  await assert.rejects(() => verifyLocalEngineTunnel('https://tunnel.example.test', tunnelSecret, { fetchImpl: async (url) => new URL(url).pathname === '/health' ? new Response(JSON.stringify({ service: 'ahmed-ai-max-v57-local-engine', ready: true }), { status: 200 }) : new Response('forbidden', { status: 403 }) }), /مسار \/v1\/engines.*HTTP 403/);
  await assert.rejects(() => verifyLocalEngineTunnel('https://tunnel.example.test', tunnelSecret, { fetchImpl: async (url) => new URL(url).pathname === '/health' ? new Response(JSON.stringify({ service: 'ahmed-ai-max-v57-local-engine', ready: true }), { status: 200 }) : new Response('unauthorized', { status: 401 }) }), /HTTP 401.*السر المحفوظ/);
  await assert.rejects(() => verifyLocalEngineTunnel('https://tunnel.example.test', tunnelSecret, { fetchImpl: async () => { throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('dns failure'), { code: 'ENOTFOUND' }) }); } }), /ENOTFOUND.*تعذر حل اسم النطاق/);
  const dnsFallbackPaths = [];
  const dnsFallback = await verifyLocalEngineTunnel('https://tunnel.example.test', tunnelSecret, {
    fetchImpl: async () => { throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('system DNS NXDOMAIN cache'), { code: 'ENOTFOUND' }) }); },
    allowPublicDnsFallback: true,
    publicDnsRequestImpl: async (url, options) => {
      const pathname = new URL(url).pathname;
      dnsFallbackPaths.push(pathname);
      if (pathname === '/health') return new Response(JSON.stringify({ service: 'ahmed-ai-max-v57-local-engine', ready: true }), { status: 200, headers: { 'content-type': 'application/json' } });
      assert.equal(options.headers.authorization, `Bearer ${tunnelSecret}`);
      return new Response(JSON.stringify({ engines: [{ id: 'ffmpeg', ready: true }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  assert.deepEqual(dnsFallback, { engineCount: 1, readyCount: 1 });
  assert.deepEqual(dnsFallbackPaths, ['/health', '/v1/engines'], 'public DNS fallback must verify both public health and protected engine route');
  let redirectMessage = '';
  try { await verifyLocalEngineTunnel('https://tunnel.example.test', tunnelSecret, { fetchImpl: async () => new Response('', { status: 302, headers: { location: 'https://access.example.test/login?secret=must-not-appear' } }) }); } catch (error) { redirectMessage = error.message; }
  assert.match(redirectMessage, /HTTP 302.*access\.example\.test/);
  assert.equal(redirectMessage.includes('must-not-appear'), false, 'redirect diagnostics must not leak query parameters');

  const probe = await probeExecutable(process.execPath, ['--version']);
  assert.equal(probe.available, true);
  assert.match(probe.version, /^v\d+\./);

  const env = { AHMED_FFMPEG_PATH: '/fake/ffmpeg' };
  const videoPlan = await buildJobPlan({ action: 'video.transcode', project: 'demo', input: 'clip.mp4', output: 'exports/out.mp4', startSeconds: 3.5, durationSeconds: 12 }, { workspaceRoot: temp, env, platform: 'linux' });
  assert.equal(videoPlan.executable, '/fake/ffmpeg');
  assert.equal(videoPlan.args[0], '-y');
  assert.equal(videoPlan.args.at(-1), path.join(project, 'exports', 'out.mp4'));
  assert.equal(videoPlan.args.includes('libx264'), true);
  assert.equal(videoPlan.args.includes('-ss'), true);
  assert.equal(videoPlan.args.includes('3.5'), true);
  assert.equal(videoPlan.args.includes('-t'), true);
  assert.equal(videoPlan.args.includes('12'), true);
  await assert.rejects(() => buildJobPlan({ action: 'video.transcode', project: 'demo', input: 'clip.mp4', output: 'exports/bad.mp4', durationSeconds: 999999 }, { workspaceRoot: temp, env, platform: 'linux' }), /مدة المقطع/);
  assert.equal(videoPlan.args.includes('shell'), false);

  const scadPlan = await buildJobPlan({ action: 'openscad.export', project: 'demo', input: 'model.scad', output: 'exports/model.stl' }, { workspaceRoot: temp, env: { AHMED_OPENSCAD_PATH: '/fake/openscad' }, platform: 'linux' });
  assert.equal(scadPlan.executable, '/fake/openscad');
  assert.deepEqual(scadPlan.args.slice(0, 1), ['-o']);

  const blenderPlan = await buildJobPlan({ action: 'blender.render', project: 'demo', input: 'scene.blend', output: 'renders/scene.png' }, { workspaceRoot: temp, env: { AHMED_BLENDER_PATH: '/fake/blender' }, platform: 'linux' });
  assert.equal(blenderPlan.args.includes('--disable-autoexec'), true);
  assert.equal(blenderPlan.args.includes('--background'), true);
  assert.equal(blenderPlan.args.includes('--python'), true);
  assert.equal(blenderPlan.cleanup.length, 1);
  await fs.rm(path.join(project, '.ahmed-engine-tmp'), { recursive: true, force: true });
  const externalTemp = path.join(temp, 'external-temp');
  await fs.mkdir(externalTemp, { recursive: true });
  const tempLink = path.join(project, '.ahmed-engine-tmp');
  try {
    await fs.symlink(externalTemp, tempLink, 'dir');
    await assert.rejects(() => buildJobPlan({ action: 'blender.render', project: 'demo', input: 'scene.blend', output: 'renders/blocked.png' }, { workspaceRoot: temp, env: { AHMED_BLENDER_PATH: '/fake/blender' }, platform: 'linux' }), /رابط رمزي|غير آمن/);
    assert.equal(await fs.readdir(externalTemp).then(items => items.length), 0);
  } catch (error) { if (error.code !== 'EPERM' && error.code !== 'EACCES') throw error; }
  await fs.rm(tempLink, { force: true, recursive: true });
  const animationPlan = await buildJobPlan({ action: 'blender.render_animation', project: 'demo', input: 'scene.blend', output: 'renders/scene.mp4' }, { workspaceRoot: temp, env: { AHMED_BLENDER_PATH: '/fake/blender' }, platform: 'linux' });
  assert.equal(animationPlan.args.includes('--disable-autoexec'), true);
  const animationScript = await fs.readFile(animationPlan.cleanup[0], 'utf8');
  assert.match(animationScript, /render\.ffmpeg\.codec = 'H264'/);
  await fs.rm(animationPlan.cleanup[0], { force: true });

  await assert.rejects(() => buildJobPlan({ action: 'godot.validate', project: 'demo' }, { workspaceRoot: temp, env: { AHMED_GODOT_PATH: '/fake/godot' }, platform: 'linux' }), /تأكيد/);
  const godotPlan = await buildJobPlan({ action: 'godot.validate', project: 'demo', confirmProjectCode: true }, { workspaceRoot: temp, env: { AHMED_GODOT_PATH: '/fake/godot' }, platform: 'linux' });
  assert.deepEqual(godotPlan.args.slice(0, 3), ['--headless', '--editor', '--path']);

  await assert.rejects(() => buildJobPlan({ action: 'godot.export', project: 'demo', output: 'build/game.exe', preset: 'Android', confirmProjectCode: true }, { workspaceRoot: temp, env: { AHMED_GODOT_PATH: '/fake/godot' }, platform: 'linux' }), /Preset/);
  const godotExport = await buildJobPlan({ action: 'godot.export', project: 'demo', output: 'build/game.exe', preset: 'Windows Desktop', confirmProjectCode: true }, { workspaceRoot: temp, env: { AHMED_GODOT_PATH: '/fake/godot' }, platform: 'linux' });
  assert.equal(godotExport.args.includes('--export-release'), true);

  await assert.rejects(() => buildJobPlan({ action: 'freecad.export', project: 'demo', input: 'model.FCStd', output: 'exports/model.step' }, { workspaceRoot: temp, env: { AHMED_FREECAD_PATH: '/fake/freecad' }, platform: 'linux' }), /تأكيد/);

  const freecadPlan = await buildJobPlan({ action: 'freecad.export', project: 'demo', input: 'model.FCStd', output: 'exports/model.stl', confirmProjectCode: true }, { workspaceRoot: temp, env: { AHMED_FREECAD_PATH: '/fake/freecad' }, platform: 'linux' });
  const freecadMacro = await fs.readFile(freecadPlan.args[0], 'utf8');
  assert.match(freecadMacro, /MeshPart\.meshFromShape/);
  await fs.rm(freecadPlan.args[0], { force: true });


  await assert.rejects(() => buildJobPlan({ action: 'project.node.build', project: 'demo' }, { workspaceRoot: temp, env: {}, platform: 'linux' }), /تأكيد/);
  const npmPlan = await buildJobPlan({ action: 'project.node.build', project: 'demo', confirmProjectCode: true }, { workspaceRoot: temp, env: {}, platform: 'linux' });
  assert.deepEqual(npmPlan.args, ['run', 'build']);
  const windowsNpmPlan = await buildJobPlan({ action: 'project.node.build', project: 'demo', confirmProjectCode: true }, { workspaceRoot: temp, env: { ComSpec: 'C:\\Windows\\System32\\cmd.exe' }, platform: 'win32' });
  assert.equal(windowsNpmPlan.executable, 'C:\\Windows\\System32\\cmd.exe');
  assert.deepEqual(windowsNpmPlan.args, ['/d', '/s', '/c', 'npm run build']);
  await assert.rejects(() => buildJobPlan({ action: 'shell.exec', project: 'demo', command: 'whoami' }, { workspaceRoot: temp, env: {}, platform: 'linux' }), /غير مدعومة/);
  await assert.rejects(() => buildJobPlan({ action: 'openscad.export', project: 'demo', input: '../outside.scad', output: 'x.stl' }, { workspaceRoot: temp, env: {}, platform: 'linux' }), /غير مسموح|نسبياً/);
  const outside = path.join(temp, 'outside');
  await fs.mkdir(outside, { recursive: true });
  try {
    await fs.symlink(outside, path.join(project, 'linked-output'), 'dir');
    await assert.rejects(() => buildJobPlan({ action: 'video.transcode', project: 'demo', input: 'clip.mp4', output: 'linked-output/out.mp4' }, { workspaceRoot: temp, env: {}, platform: 'linux' }), /رابطاً رمزياً|خارج المشروع/);
    assert.equal(await fs.readdir(outside).then(items => items.length), 0);
  } catch (error) { if (error.code !== 'EPERM' && error.code !== 'EACCES') throw error; }

  console.log('PASS: V57 local engine path and symlink containment, local-only browser URL policy, Worker secret validation, bridge runner-health/secret-file checks, Tunnel target/auth preflight (including Cloudflare 530/Error 1033, 401/403, DNS transport and redirect diagnosis), engine version probe, fixed FFmpeg/Blender-animation/Godot/OpenSCAD plans, code-execution consent gates, and generic-shell rejection.');
} finally {
  await fs.rm(temp, { recursive: true, force: true });
}
