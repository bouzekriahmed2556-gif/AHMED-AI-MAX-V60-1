import { buildPosterSvg, buildWavFile, buildObjPackage, buildStoredZip, normaliseScenes } from './media-engine.js';

const $ = selector => document.querySelector(selector);
const state = { urls: [], busy: false, recorder: null, raf: 0, sourceVideoUrl: '', outputVideoUrl: '', outputAudioUrl: '' };
const studio = $('#mediaProductionOverlay');
const status = $('#mediaProductionStatus');
const output = $('#mediaProductionOutput');

function setStatus(message, isError = false) {
  if (!status) return;
  status.textContent = message;
  status.dataset.state = isError ? 'error' : 'normal';
}
function releaseUrl(key) { if (state[key]) { URL.revokeObjectURL(state[key]); state[key] = ''; } }
function rememberUrl(blob) { const url = URL.createObjectURL(blob); state.urls.push(url); return url; }
function safeName(value, fallback) { return String(value || fallback).normalize('NFKC').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 48) || fallback; }
function downloadBlob(blob, filename) {
  const url = rememberUrl(blob), anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; anchor.rel = 'noopener'; document.body.append(anchor); anchor.click(); anchor.remove();
}
function setBusy(value) {
  state.busy = value;
  for (const id of ['mediaRenderVideo', 'mediaRenderAudio', 'mediaRenderDesign', 'mediaRender3D']) { const button = document.getElementById(id); if (button) button.disabled = value; }
}
function clearOutput() {
  output.querySelectorAll('video,audio').forEach(media => { try { media.pause(); media.removeAttribute('src'); media.load(); } catch {} });
  for (const url of state.urls) URL.revokeObjectURL(url);
  state.urls = [];
  output.replaceChildren();
}
function renderOutput({ title, description, blob, filename, previewType = '' }) {
  output.replaceChildren();
  const card = document.createElement('section'); card.className = 'media-output-card';
  const heading = document.createElement('b'); heading.textContent = title;
  const note = document.createElement('p'); note.textContent = description;
  card.append(heading, note);
  const url = rememberUrl(blob);
  if (previewType === 'video') { const video = document.createElement('video'); video.controls = true; video.playsInline = true; video.src = url; video.className = 'media-output-preview'; card.append(video); }
  if (previewType === 'audio') { const audio = document.createElement('audio'); audio.controls = true; audio.src = url; audio.className = 'media-output-preview'; card.append(audio); }
  if (previewType === 'image') { const image = document.createElement('img'); image.src = url; image.alt = title; image.className = 'media-output-image'; card.append(image); }
  const link = document.createElement('a'); link.href = url; link.download = filename; link.className = 'btn secondary media-download'; link.textContent = `تنزيل ${filename}`; card.append(link);
  output.append(card);
}
function currentDetails() {
  const studioType = $('#creativeType')?.value || 'video';
  const title = $('#mediaProductionTitleInput')?.value.trim() || $('#creativePrompt')?.value.trim().slice(0, 90) || 'MAX ORIGINAL PRODUCTION';
  const prompt = $('#mediaProductionBrief')?.value.trim() || $('#creativePrompt')?.value.trim() || title;
  const scenes = normaliseScenes(prompt, title);
  const ratio = $('#mediaAspectRatio')?.value || (['tiktok-reels'].includes($('#creativePlatform')?.value) ? 'portrait' : 'landscape');
  const duration = Math.max(6, Math.min(35, Number($('#mediaDuration')?.value) || 12));
  return { studioType, title, prompt, scenes, ratio, duration };
}
function openStudio() {
  if (state.busy) return;
  const title = $('#creativePrompt')?.value.trim();
  if ($('#mediaProductionBrief') && !$('#mediaProductionBrief').value.trim()) $('#mediaProductionBrief').value = title || '';
  if ($('#mediaProductionTitleInput') && !$('#mediaProductionTitleInput').value.trim()) $('#mediaProductionTitleInput').value = title?.split(/[\n.!؟]/)[0]?.slice(0, 90) || 'MAX ORIGINAL PRODUCTION';
  if ($('#creativePlatform')?.value === 'tiktok-reels') $('#mediaAspectRatio').value = 'portrait';
  studio.hidden = false; document.body.classList.add('modal-open'); setStatus('اختر مخرجاً. تتم المعالجة محلياً داخل متصفحك ولا تُرسل الملفات إلى خدمة خارجية.');
}
function closeStudio() {
  if (state.busy) { setStatus('انتظر انتهاء التصدير قبل إغلاق الاستوديو.'); return; }
  studio.hidden = true; document.body.classList.remove('modal-open');
}

function chooseMime() {
  if (!window.MediaRecorder) throw new Error('هذا المتصفح لا يدعم MediaRecorder. جرّب Chrome أو Edge على الكمبيوتر.');
  const options = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  return options.find(type => MediaRecorder.isTypeSupported(type)) || '';
}
function drawCover(ctx, width, height, details, time, sceneIndex, sourceFrame = null) {
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, '#07172b'); gradient.addColorStop(.55, '#123d59'); gradient.addColorStop(1, '#050b17');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
  const glowX = width * (.72 + Math.sin(time * .38) * .08), glowY = height * (.28 + Math.cos(time * .31) * .06);
  const glow = ctx.createRadialGradient(glowX, glowY, 5, glowX, glowY, width * .48);
  glow.addColorStop(0, 'rgba(71,205,255,.34)'); glow.addColorStop(1, 'rgba(71,205,255,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, width, height);
  if (sourceFrame) {
    ctx.save(); ctx.globalAlpha = .28;
    const scale = Math.max(width / sourceFrame.videoWidth, height / sourceFrame.videoHeight);
    const sw = sourceFrame.videoWidth * scale, sh = sourceFrame.videoHeight * scale;
    ctx.drawImage(sourceFrame, (width - sw) / 2, (height - sh) / 2, sw, sh);
    ctx.restore();
    ctx.fillStyle = 'rgba(3,12,24,.56)'; ctx.fillRect(0, 0, width, height);
  }
  ctx.strokeStyle = 'rgba(174,237,255,.12)'; ctx.lineWidth = 1;
  const grid = Math.max(32, Math.round(width / 24));
  for (let x = 0; x < width; x += grid) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke(); }
  for (let y = 0; y < height; y += grid) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke(); }
  const scene = details.scenes[Math.min(sceneIndex, details.scenes.length - 1)];
  const portrait = height > width;
  const left = width * .085, top = height * (portrait ? .34 : .36);
  ctx.textAlign = 'left'; ctx.direction = /[\u0600-\u06ff]/.test(scene.title) ? 'rtl' : 'ltr';
  ctx.fillStyle = '#8ce7ff'; ctx.font = `600 ${Math.round(width * .019)}px Arial, sans-serif`;
  ctx.fillText(`AHMED AI MAX  /  ${String(sceneIndex + 1).padStart(2, '0')} — ${String(details.scenes.length).padStart(2, '0')}`, left, height * .12);
  ctx.fillStyle = '#f4fbff'; ctx.font = `800 ${Math.round(width * (portrait ? .075 : .062))}px Arial, sans-serif`;
  const words = scene.title.split(/\s+/); let row = '', rows = [];
  for (const word of words) { const next = row ? `${row} ${word}` : word; if (ctx.measureText(next).width > width * .82 && row) { rows.push(row); row = word; } else row = next; }
  if (row) rows.push(row);
  rows.slice(0, 4).forEach((value, index) => ctx.fillText(value, left, top + index * height * .09));
  ctx.fillStyle = '#bddce9'; ctx.font = `400 ${Math.round(width * .022)}px Arial, sans-serif`;
  ctx.fillText(details.title.slice(0, 75), left, height * .80);
  ctx.fillStyle = 'rgba(132,225,255,.8)'; ctx.fillRect(left, height * .86, width * .82, 3);
  ctx.fillStyle = '#a9c9d7'; ctx.font = `500 ${Math.round(width * .014)}px Arial, sans-serif`;
  ctx.fillText('ORIGINAL ANIMATIC · NOT LIVE-ACTION FOOTAGE', left, height * .91);
  const progress = (time % Math.max(details.duration, 1)) / details.duration;
  ctx.fillStyle = '#6de0ff'; ctx.fillRect(left, height * .86, width * .82 * progress, 3);
}

async function renderAnimatic() {
  const details = currentDetails();
  const mime = chooseMime();
  const portrait = details.ratio === 'portrait', square = details.ratio === 'square';
  const width = portrait ? 720 : square ? 900 : 1280, height = portrait ? 1280 : square ? 900 : 720;
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('تعذر تهيئة Canvas للرندر.');
  const videoStream = canvas.captureStream(30);
  const chunks = [];
  let audioContext = null, oscillator = null, audioGain = null, recorder = null;
  let raf = 0, completed = false;
  try {
    // A small locally synthesized ambient bed is mixed into the video; it is not presented as a human soundtrack.
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    let mixedStream = new MediaStream(videoStream.getVideoTracks());
    if (AudioContextCtor && window.MediaStream) {
      try {
        audioContext = new AudioContextCtor();
        await audioContext.resume();
        const destination = audioContext.createMediaStreamDestination();
        oscillator = audioContext.createOscillator();
        const lfo = audioContext.createOscillator();
        const lfoGain = audioContext.createGain();
        audioGain = audioContext.createGain();
        oscillator.type = 'sine'; oscillator.frequency.value = 110;
        lfo.type = 'sine'; lfo.frequency.value = 0.12;
        lfoGain.gain.value = 7; audioGain.gain.value = 0.025;
        lfo.connect(lfoGain); lfoGain.connect(oscillator.frequency);
        oscillator.connect(audioGain); audioGain.connect(destination);
        oscillator.start(); lfo.start();
        for (const track of destination.stream.getAudioTracks()) mixedStream.addTrack(track);
      } catch { /* Keep the animatic silent if Web Audio is restricted. */ }
    }
    recorder = new MediaRecorder(mixedStream, mime ? { mimeType: mime, videoBitsPerSecond: 4_000_000, audioBitsPerSecond: 96_000 } : { videoBitsPerSecond: 4_000_000 });
    state.recorder = recorder;
    const done = new Promise((resolve, reject) => {
      recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
      recorder.onerror = () => reject(new Error('تعطل تسجيل الفيديو في المتصفح.'));
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || 'video/webm' }));
    });
    const started = performance.now();
    setStatus('جارٍ رندر Animatic متحرك محلياً مع خلفية نغمية تركيبية اختيارية… لا تغلق الصفحة حتى يكتمل التصدير.');
    recorder.start(500);
    const draw = now => {
      try {
        const elapsed = (now - started) / 1000;
        const sceneIndex = Math.min(details.scenes.length - 1, Math.floor(elapsed / (details.duration / details.scenes.length)));
        drawCover(ctx, width, height, details, elapsed, sceneIndex);
        if (elapsed >= details.duration) { if (recorder.state !== 'inactive') recorder.stop(); return; }
        raf = requestAnimationFrame(draw); state.raf = raf;
      } catch (error) {
        if (!completed) { completed = true; if (recorder.state !== 'inactive') recorder.stop(); }
        setStatus(`تعذر رسم أحد إطارات الفيديو: ${error?.message || error}`, true);
      }
    };
    raf = requestAnimationFrame(draw); state.raf = raf;
    const blob = await done;
    if (blob.size < 20_000) throw new Error('نتج فيديو أصغر من الحد المتوقع؛ لم نعتمد الملف.');
    const extension = /mp4/i.test(blob.type) ? 'mp4' : 'webm';
    const filename = `${safeName(details.title, 'max-animatic')}.${extension}`;
    renderOutput({ title: 'تم رندر فيديو Animatic', description: `${Math.round(details.duration)} ثانية · ${width}×${height} · ${blob.size.toLocaleString()} bytes. فيديو موشن غرافيك/لوحات مشاهد؛ ليس تصويراً حياً. قد يحتوي خلفية نغمية تركيبية إذا سمح المتصفح بالصوت.`, blob, filename, previewType: 'video' });
    setStatus('اكتمل الرندر المحلي للفيديو. تم إنشاء ملف قابل للمعاينة والتنزيل.');
  } finally {
    if (raf) cancelAnimationFrame(raf);
    if (recorder && recorder.state !== 'inactive') { try { recorder.stop(); } catch {} }
    for (const track of videoStream.getTracks()) track.stop();
    if (recorder?.stream && recorder.stream !== videoStream) for (const track of recorder.stream.getTracks()) track.stop();
    try { oscillator?.stop(); } catch {}
    if (audioContext && audioContext.state !== 'closed') { try { await audioContext.close(); } catch {} }
    state.recorder = null; state.raf = 0;
  }
}

async function renderTrimmedVideo() {
  const file = $('#mediaSourceVideo')?.files?.[0];
  if (!file) return renderAnimatic();
  if (!file.type.startsWith('video/') && !/\.(mp4|m4v|mov|webm|ogv|avi|mkv)$/i.test(file.name)) throw new Error('اختر ملف فيديو صالحاً.');
  if (file.size > 150 * 1024 * 1024) throw new Error('الحد الأقصى 150MB لتقليل خطر نفاد ذاكرة المتصفح.');
  const details = currentDetails(), mime = chooseMime();
  const videoUrl = URL.createObjectURL(file), video = document.createElement('video');
  video.src = videoUrl; video.muted = false; video.playsInline = true; video.preload = 'auto';
  let canvasStream = null, recorder = null, audioContext = null, raf = 0, watchdog = 0;
  try {
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = () => reject(new Error('تعذر فتح ملف الفيديو المصدر. قد يكون ترميزه غير مدعوم في هذا المتصفح.'));
    });
    if (!Number.isFinite(video.duration) || !video.videoWidth || !video.videoHeight) throw new Error('خصائص الفيديو المصدر غير صالحة.');
    const startAt = Math.max(0, Math.min(Math.max(0, video.duration - .25), Number($('#mediaTrimStart')?.value) || 0));
    const rawEnd = Number($('#mediaTrimEnd')?.value);
    const endAt = Number.isFinite(rawEnd) && rawEnd > 0 ? Math.min(video.duration, rawEnd) : video.duration;
    if (!(endAt > startAt + .25)) throw new Error('وقت نهاية القص يجب أن يكون بعد وقت البداية بما لا يقل عن ربع ثانية.');
    if (endAt - startAt > 300) throw new Error('الحد الأقصى للمقطع المصدر 5 دقائق في المحرر المحلي؛ قصّ الملف إلى أجزاء أصغر.');
    const portrait = details.ratio === 'portrait', width = portrait ? 720 : 1280, height = portrait ? 1280 : 720;
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('تعذر تهيئة Canvas للمونتاج.');
    canvasStream = canvas.captureStream(30);
    let silentNote = '';
    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioContextCtor && video.mozCaptureStream === undefined && video.captureStream === undefined) throw new Error('Audio capture API is unavailable.');
      if (AudioContextCtor) {
        audioContext = new AudioContextCtor(); await audioContext.resume();
        const source = audioContext.createMediaElementSource(video);
        const destination = audioContext.createMediaStreamDestination();
        source.connect(destination);
        for (const track of destination.stream.getAudioTracks()) canvasStream.addTrack(track);
      } else {
        const sourceStream = video.captureStream?.() || video.mozCaptureStream?.();
        const audioTracks = sourceStream?.getAudioTracks?.() || [];
        audioTracks.forEach(track => canvasStream.addTrack(track));
        if (!audioTracks.length) silentNote = 'تعذر التقاط صوت المصدر في هذا المتصفح؛ الملف الناتج قد يكون صامتاً.';
      }
    } catch {
      // Fallback to native element capture when Web Audio routing is unavailable.
      try {
        const sourceStream = video.captureStream?.() || video.mozCaptureStream?.();
        const audioTracks = sourceStream?.getAudioTracks?.() || [];
        audioTracks.forEach(track => canvasStream.addTrack(track));
        if (!audioTracks.length) silentNote = 'تعذر التقاط صوت المصدر في هذا المتصفح؛ الملف الناتج قد يكون صامتاً.';
        else silentNote = 'تم تضمين الصوت عبر التقاط المتصفح الأصلي.';
      } catch { silentNote = 'تعذر التقاط صوت المصدر في هذا المتصفح؛ الملف الناتج قد يكون صامتاً.'; }
    }
    recorder = new MediaRecorder(canvasStream, mime ? { mimeType: mime, videoBitsPerSecond: 5_000_000, audioBitsPerSecond: 128_000 } : {});
    state.recorder = recorder;
    const chunks = [];
    const done = new Promise((resolve, reject) => {
      recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
      recorder.onerror = () => reject(new Error('فشل تسجيل النسخة المقصوصة.'));
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || 'video/webm' }));
    });
    video.pause();
    if (Math.abs(video.currentTime - startAt) > .01) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('انتهت مهلة تحديد موضع بداية القص.')), 10000);
        video.addEventListener('seeked', () => { clearTimeout(timer); resolve(); }, { once: true });
        video.addEventListener('error', () => { clearTimeout(timer); reject(new Error('فشل الانتقال إلى بداية المقطع.')); }, { once: true });
        video.currentTime = startAt;
      });
    }
    await video.play();
    recorder.start(500);
    setStatus('جارٍ قص الفيديو وإعادة ترميزه داخل المتصفح…');
    const draw = () => {
      try {
        if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
          const scale = Math.max(width / video.videoWidth, height / video.videoHeight), dw = video.videoWidth * scale, dh = video.videoHeight * scale;
          ctx.fillStyle = '#050b17'; ctx.fillRect(0, 0, width, height); ctx.drawImage(video, (width - dw) / 2, (height - dh) / 2, dw, dh);
          ctx.fillStyle = 'rgba(2,10,20,.55)'; ctx.fillRect(0, height - 46, width, 46);
          ctx.fillStyle = '#fff'; ctx.font = '20px Arial'; ctx.fillText(details.title.slice(0, 80), 24, height - 17);
        }
        if (video.currentTime >= endAt || video.ended) { if (recorder.state !== 'inactive') recorder.stop(); return; }
        raf = requestAnimationFrame(draw); state.raf = raf;
      } catch (error) {
        setStatus(`خطأ في إطار المونتاج: ${error?.message || error}`, true);
        if (recorder.state !== 'inactive') recorder.stop();
      }
    };
    raf = requestAnimationFrame(draw); state.raf = raf;
    watchdog = setTimeout(() => { if (recorder.state !== 'inactive') { setStatus('انتهت مهلة إعادة الترميز؛ يتم إيقاف المقطع لتجنب استمرار استهلاك الموارد.', true); recorder.stop(); } }, Math.min(700000, (endAt - startAt) * 3000 + 30000));
    const blob = await done;
    if (blob.size < 10_000) throw new Error('فشل رندر الفيديو أو كان الناتج فارغاً.');
    const extension = /mp4/i.test(blob.type) ? 'mp4' : 'webm';
    const filename = `${safeName(details.title, 'max-edited-video')}-edited.${extension}`;
    renderOutput({ title: 'تم تصدير المقطع', description: `${(endAt - startAt).toFixed(1)} ثانية · ${extension.toUpperCase()} · ${silentNote || 'تم تضمين مسار الصوت إذا سمح المتصفح بذلك.'}`, blob, filename, previewType: 'video' });
    setStatus(silentNote || 'اكتمل قص الفيديو وإعادة ترميزه.');
  } finally {
    if (raf) cancelAnimationFrame(raf);
    if (watchdog) clearTimeout(watchdog);
    if (recorder && recorder.state !== 'inactive') { try { recorder.stop(); } catch {} }
    video.pause(); video.removeAttribute('src'); video.load();
    if (canvasStream) canvasStream.getTracks().forEach(track => track.stop());
    if (audioContext && audioContext.state !== 'closed') { try { await audioContext.close(); } catch {} }
    URL.revokeObjectURL(videoUrl);
    state.recorder = null; state.raf = 0;
  }
}

function renderSound() {
  const details = currentDetails(), style = $('#mediaSoundMood')?.value || 'cinematic';
  const bytes = buildWavFile({ durationSeconds: Math.min(30, details.duration * 1.5), mood: style });
  const blob = new Blob([bytes], { type: 'audio/wav' });
  const filename = `${safeName(details.title, 'max-soundscape')}-soundscape.wav`;
  renderOutput({ title: 'تم إنشاء ملف صوت WAV', description: `مقطع صوتي تركيبي أصلي مولّد حسابياً دون عينات خارجية · ${blob.size.toLocaleString()} bytes. هذا خلفية نغمية تجريبية وليس أداءً موسيقياً أو غناءً بشرياً.`, blob, filename, previewType: 'audio' });
  setStatus('اكتمل إنشاء ملف WAV ويمكن تشغيله وتنزيله.');
}

async function renderDesign() {
  const details = currentDetails();
  const svg = buildPosterSvg({ title: details.title, subtitle: details.studioType.toUpperCase().replace('-', ' '), description: details.prompt.slice(0, 160) });
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  renderOutput({ title: 'تم إنشاء تصميم متجهي SVG', description: 'ملصق قابل للتحرير في برامج التصميم. يجري كذلك إنشاء نسخة PNG.', blob: svgBlob, filename: `${safeName(details.title, 'max-poster')}.svg`, previewType: 'image' });
  const image = new Image(), url = URL.createObjectURL(svgBlob);
  try {
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('تعذر تحويل SVG إلى PNG.')); image.src = url; });
    const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1350;
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('تعذر تهيئة Canvas لتصدير PNG.');
    ctx.drawImage(image, 0, 0);
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('المتصفح لم يتمكن من إخراج PNG.');
    downloadBlob(png, `${safeName(details.title, 'max-poster')}.png`);
    setStatus('اكتمل التصميم: SVG قابل للتحرير وPNG جاهز للاستخدام.');
  } finally { URL.revokeObjectURL(url); }
}

function render3D() {
  const details = currentDetails(), model = buildObjPackage({ prompt: details.prompt });
  const zip = buildStoredZip([
    ['model.obj', model.obj], ['model.mtl', model.mtl], ['model.stl', model.stl], ['model.scad', model.scad], ['import-and-render.py', model.blender], ['build-parametric-stl.bat', '@echo off\r\nwhere openscad >nul 2>nul || (echo Install OpenSCAD and add it to PATH.& exit /b 1)\r\nopenscad -o model-parametric-export.stl model.scad\r\nif errorlevel 1 exit /b 1\r\necho Parametric STL exported. Review dimensions and mesh before use.\r\n'], ['build-parametric-stl.sh', '#!/usr/bin/env sh\nset -eu\ncommand -v openscad >/dev/null 2>&1 || { echo "Install OpenSCAD first." >&2; exit 1; }\nopenscad -o model-parametric-export.stl model.scad\necho "Parametric STL exported. Review dimensions and mesh before use."\n'], ['README.md', model.readme],
    ['MAX_3D_MANIFEST.json', JSON.stringify({ version: '59.0.0', formats: ['Wavefront OBJ', 'MTL', 'ASCII STL', 'OpenSCAD source', 'Blender Python'], kind: model.kind, vertices: model.vertexCount, faces: model.faceCount, triangles: model.triangleCount, units: 'arbitrary', manufacturingCertified: false, generatedLocally: true }, null, 2)],
  ]);
  const blob = new Blob([zip], { type: 'application/zip' });
  renderOutput({ title: 'تم إنشاء حزمة مجسم 3D بصيغ OBJ/STL/SCAD', description: `${model.vertexCount} vertex · ${model.faceCount} faces · ${model.triangleCount} STL triangles · ${model.kind}. تتضمن الحزمة OBJ/MTL وSTL وOpenSCAD parametric source. هذه شبكة مفهوم منخفضة التفاصيل وليست CAD معتمداً أو STL مضموناً للطباعة؛ افحصها وأصلحها في Blender قبل التصنيع.`, blob, filename: `${safeName(details.title, 'max-3d-model')}-3d.zip` });
  setStatus('اكتمل إنشاء شبكة OBJ/STL مع مصدر OpenSCAD بارامتري وسكربت Blender. الرندر النهائي يتم داخل Blender؛ النموذج تصوري وليس CAD معتمداً.');
}

async function runAction(action) {
  if (state.busy) return;
  setBusy(true); clearOutput();
  try { await action(); }
  catch (error) { setStatus(error?.message || 'فشل إنشاء الوسيط.', true); }
  finally { setBusy(false); }
}

$('#openMediaProduction')?.addEventListener('click', openStudio);
$('#closeMediaProduction')?.addEventListener('click', closeStudio);
studio?.addEventListener('click', event => { if (event.target === studio) closeStudio(); });
$('#mediaRenderVideo')?.addEventListener('click', () => runAction(renderTrimmedVideo));
$('#mediaRenderAudio')?.addEventListener('click', () => runAction(renderSound));
$('#mediaRenderDesign')?.addEventListener('click', () => runAction(renderDesign));
$('#mediaRender3D')?.addEventListener('click', () => runAction(render3D));
$('#mediaSourceVideo')?.addEventListener('change', event => {
  const file = event.target.files?.[0];
  if (file) setStatus(`تم اختيار ${file.name}. عند تصدير الفيديو سيُستخدم قصّ البداية والنهاية. إذا لم تختر ملفاً سينشئ النظام Animatic من النص.`);
});
window.addEventListener('beforeunload', () => { if (state.raf) cancelAnimationFrame(state.raf); if (state.recorder?.state !== 'inactive') state.recorder.stop(); for (const url of state.urls) URL.revokeObjectURL(url); if (state.sourceVideoUrl) URL.revokeObjectURL(state.sourceVideoUrl); });
