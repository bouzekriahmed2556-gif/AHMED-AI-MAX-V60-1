(() => {
  'use strict';
  const VERSION_URL = './version.json';
  const DRAFT_KEY = 'ahmed-ai-update-draft-v1';
  let currentVersion = { version: '59.0.0', release: 'V59.0.0 — HYBRID ONE-CLICK DEPLOY', summary: 'إلغاء Quick Tunnel وBridge اليدويين عبر Windows Local Agent باتصال HTTPS صادر، مع إبقاء Game Studio وForge وملفات المشاريع على الحاسوب.', changes: [] };
  let isRefreshing = false;

  const $ = (selector) => document.querySelector(selector);
  const safeText = (value) => String(value ?? '');

  function openReleaseNotes() {
    const overlay = $('#releaseNotesOverlay');
    if (!overlay) return;
    overlay.hidden = false;
    $('#closeReleaseNotes')?.focus();
  }
  function closeReleaseNotes() {
    const overlay = $('#releaseNotesOverlay');
    if (overlay) overlay.hidden = true;
    $('#releaseNotesButton')?.focus();
  }
  function renderReleaseNotes() {
    const button = $('#releaseNotesButton');
    if (button) button.textContent = `V${currentVersion.version}`;
    const title = $('#releaseNotesTitle');
    const summary = $('#releaseNotesSummary');
    const list = $('#releaseNotesList');
    const stamp = $('#releaseVersionStamp');
    if (title) title.textContent = safeText(currentVersion.release || 'سجل التحديثات');
    if (summary) summary.textContent = safeText(currentVersion.summary || 'تفاصيل الإصدار الحالي.');
    if (stamp) stamp.textContent = `الإصدار ${currentVersion.version} · ${currentVersion.date || ''}`;
    if (list) {
      list.replaceChildren();
      for (const item of Array.isArray(currentVersion.changes) ? currentVersion.changes : []) {
        const li = document.createElement('li');
        li.textContent = safeText(item);
        list.append(li);
      }
    }
  }

  function showUpdateBanner(registration) {
    const worker = registration.waiting;
    if (!worker || !navigator.serviceWorker.controller || $('#appUpdateBanner')) return;
    const banner = document.createElement('aside');
    banner.id = 'appUpdateBanner';
    banner.className = 'app-update-banner';
    banner.setAttribute('role', 'status');
    const message = document.createElement('div');
    const heading = document.createElement('b');
    heading.textContent = 'تحديث جديد جاهز';
    const detail = document.createElement('small');
    detail.textContent = `الإصدار ${currentVersion.version} — سيتم الاحتفاظ بحسابك ومحادثاتك المحفوظة.`;
    message.append(heading, detail);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'تحديث الآن';
    button.addEventListener('click', () => {
      const draft = $('#chatInput')?.value || '';
      try { sessionStorage.setItem(DRAFT_KEY, draft); } catch {}
      button.disabled = true;
      button.textContent = 'جارٍ تطبيق التحديث…';
      worker.postMessage({ type: 'AHMED_AI_SKIP_WAITING' });
    });
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.className = 'app-update-dismiss';
    dismiss.textContent = 'لاحقاً';
    dismiss.setAttribute('aria-label', 'تأجيل التحديث');
    dismiss.addEventListener('click', () => banner.remove());
    banner.append(message, button, dismiss);
    document.body.append(banner);
  }

  async function loadVersion() {
    try {
      const response = await fetch(`${VERSION_URL}?t=${Date.now()}`, { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) throw new Error(`version ${response.status}`);
      const data = await response.json();
      if (data && typeof data.version === 'string') currentVersion = data;
    } catch (error) {
      console.warn('Could not read release metadata:', error.message);
    }
    renderReleaseNotes();
  }

  async function setupServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    try {
      const registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateBanner(registration);
          }
        });
      });
      await registration.update().catch(() => {});
      if (registration.waiting) showUpdateBanner(registration);
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (isRefreshing) return;
        isRefreshing = true;
        window.location.reload();
      });
      // Browser checks also happen on navigation; this is an additional same-session check.
      window.setInterval(() => registration.update().catch(() => {}), 60 * 60 * 1000);
    } catch (error) {
      console.warn('Service worker registration failed:', error.message);
    }
  }

  function restoreDraft() {
    try {
      const draft = sessionStorage.getItem(DRAFT_KEY);
      if (draft !== null) {
        const input = $('#chatInput');
        if (input) input.value = draft;
        sessionStorage.removeItem(DRAFT_KEY);
      }
    } catch {}
  }

  function bindDialog() {
    $('#releaseNotesButton')?.addEventListener('click', openReleaseNotes);
    $('#closeReleaseNotes')?.addEventListener('click', closeReleaseNotes);
    $('#closeReleaseNotesBottom')?.addEventListener('click', closeReleaseNotes);
    $('#releaseNotesOverlay')?.addEventListener('click', (event) => {
      if (event.target?.id === 'releaseNotesOverlay') closeReleaseNotes();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !$('#releaseNotesOverlay')?.hidden) closeReleaseNotes();
    });
  }

  loadVersion();
  bindDialog();
  restoreDraft();
  window.addEventListener('load', setupServiceWorker, { once: true });
})();
