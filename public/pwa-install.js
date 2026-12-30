(() => {
  'use strict';
  const button = document.getElementById('pwaInstallButton');
  if (!button) return;

  let installPrompt = null;
  const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
  const isAppleMobile = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  if (isInstalled()) return;

  if (isAppleMobile()) {
    button.hidden = false;
    button.textContent = 'طريقة التثبيت';
    button.addEventListener('click', () => {
      window.alert(
        'لتثبيت AHMED AI MAX على iPhone أو iPad:\n\n' +
        '1) افتح هذا الموقع في Safari.\n' +
        '2) اضغط زر المشاركة.\n' +
        '3) اختر «إضافة إلى الشاشة الرئيسية».\n' +
        '4) فعّل «فتح كتطبيق ويب» إن ظهر الخيار، ثم اضغط «إضافة».\n\n' +
        'سيظهر رمز AHMED AI MAX على الشاشة الرئيسية.'
      );
    });
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    if (isInstalled()) return;
    button.hidden = false;
    button.textContent = 'تثبيت التطبيق';
  });

  button.addEventListener('click', async () => {
    if (!installPrompt) return;
    button.disabled = true;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice?.outcome === 'accepted') button.hidden = true;
    } catch (error) {
      console.warn('PWA install prompt failed:', error?.message || error);
    } finally {
      installPrompt = null;
      button.disabled = false;
    }
  });

  window.addEventListener('appinstalled', () => {
    button.hidden = true;
    installPrompt = null;
  });
})();
