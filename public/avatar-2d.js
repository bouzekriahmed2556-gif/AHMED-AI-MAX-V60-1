/* AHMED AI MAX V27 — local robot interaction + MAX Atelier. No remote runtime required. */
(() => {
  'use strict';
  const host = document.getElementById('maxCompanion');
  const figure = host?.querySelector('.max-avatar-figure');
  const button = document.getElementById('robotCompanionButton');
  if (!host || !figure || !button) return;
  host.dataset.avatarEngine = 'svg2d';
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
  if (reduced) host.dataset.reducedMotion = 'true';

  const phrases = {
    head: ['أوه! لمسة على رأسي؟ أحب الفضول الذكي!', 'تم تشغيل وضع التركيز… أنا معك!', 'رادارات MAX ترصد لمستك. مرحباً!'],
    chest: ['نواة الطاقة تعمل بكامل قوتها!', 'قلب MAX الرقمي ينبض بالطاقة!', 'تم شحن الحماس إلى مئة بالمئة!'],
    'left-arm': ['هذه يدي اليسرى! ألوّح لك بكل سرور.', 'مصافحة افتراضية؟ تمّت!', 'الذراع اليسرى جاهزة للمساعدة!'],
    'right-arm': ['هذه يدي اليمنى! أعطني المهمة القادمة.', 'تحية MAX الخاصة لك!', 'تم تفعيل إشارة التعاون!'],
    legs: ['خطوة للأمام؟ أنا جاهز للانطلاق!', 'وضع الحركة نشط… لننجز شيئاً!', 'قدماي الرقميتان جاهزتان للمهمة!']
  };
  const phrasesEn = {
    head:['A tap on my head? Curiosity detected!','Focus mode activated. I am with you!','MAX radar detected your touch. Hello!'],
    chest:['Core power is running at full strength!','My digital heart is glowing!','Enthusiasm charged to one hundred percent!'],
    'left-arm':['My left hand waves hello!','Virtual handshake accepted!','Left arm ready to help!'],
    'right-arm':['Right hand ready for your next mission!','A special MAX salute for you!','Cooperation signal activated!'],
    legs:['Ready to move forward!','Motion mode activated. Let’s build something!','My digital feet are mission-ready!']
  };
  const phrasesFr = {
    head:['Une touche sur ma tête ? Curiosité détectée !','Mode concentration activé. Je suis là !','MAX a détecté votre toucher. Bonjour !'],
    chest:['Le cœur énergétique fonctionne à plein régime !','Mon noyau numérique brille !','Énergie chargée à cent pour cent !'],
    'left-arm':['Ma main gauche vous salue !','Poignée de main virtuelle acceptée !','Mon bras gauche est prêt !'],
    'right-arm':['Ma main droite attend votre prochaine mission !','Salut spécial de MAX !','Signal de coopération activé !'],
    legs:['Prêt à avancer !','Mode mouvement activé !','Mes jambes numériques sont prêtes !']
  };
  let lastLine = '';
  const speak = (line) => {
    lastLine = line;
    try {
      if (typeof setRobotMood === 'function') setRobotMood('happy', line);
      const ttsEnabled = (() => { try { return typeof authConfig !== 'undefined' && authConfig?.robotTtsAvailable === true; } catch { return false; } })();
      if (ttsEnabled) {
        fetch('/api/voice', {method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({text:line,voice:'Charon'})})
          .then(response => { if (!response.ok) throw new Error('Cloud voice unavailable'); return response.json(); })
          .then(data => {
            if (!data.audioBase64) throw new Error('No audio payload');
            const mime = String(data.mimeType || 'audio/wav').split(';')[0];
            const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
            if (typeof setRobotMood === 'function') setRobotMood('speaking', line);
            audio.onended = () => { if (typeof setRobotMood === 'function') setRobotMood('idle'); };
            audio.onerror = () => { if (typeof requestRobotSpeech === 'function') requestRobotSpeech(line,{status:'صوت الجهاز الاحتياطي'}); };
            return audio.play().catch(() => { if (typeof requestRobotSpeech === 'function') requestRobotSpeech(line,{status:'صوت الجهاز الاحتياطي'}); });
          }).catch(() => { if (typeof requestRobotSpeech === 'function') requestRobotSpeech(line,{status:'صوت الجهاز الاحتياطي'}); });
      } else if (typeof requestRobotSpeech === 'function') {
        requestRobotSpeech(line, {status:'MAX يتفاعل مع لمستك'});
      } else if ('speechSynthesis' in window) {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(line);
        u.lang = document.documentElement.lang || 'ar';
        u.rate = .94; u.pitch = 1.08; speechSynthesis.speak(u);
      }
    } catch {}
  };
  const lang = () => document.getElementById('language')?.value || 'ar';
  const pick = (key) => {
    const bank = lang()==='en' ? phrasesEn : lang()==='fr' ? phrasesFr : phrases;
    const list = bank[key] || phrases[key] || phrases.chest;
    let line = list[Math.floor(Math.random()*list.length)];
    if (line === lastLine && list.length > 1) line = list[(list.indexOf(line)+1)%list.length];
    return line;
  };
  const interact = (zone, target) => {
    if (!phrases[zone]) return;
    host.dataset.reaction = zone;
    target?.classList.add('robot-touch-flash');
    window.setTimeout(() => target?.classList.remove('robot-touch-flash'), 650);
    speak(pick(zone));
    if (!reduced) {
      host.classList.remove('robot-react');
      void host.offsetWidth;
      host.classList.add('robot-react');
      window.setTimeout(() => host.classList.remove('robot-react'), 900);
    }
  };
  figure.addEventListener('click', (event) => {
    const hit = event.target.closest('[data-robot-hit]');
    if (!hit) return;
    event.preventDefault();
    event.stopPropagation();
    interact(hit.dataset.robotHit, hit);
  });
  figure.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const hit = event.target.closest('[data-robot-hit]');
    if (!hit) return;
    event.preventDefault(); event.stopPropagation();
    interact(hit.dataset.robotHit, hit);
  });
  const observer = new MutationObserver(() => {
    const mood = host.dataset.mood || 'idle';
    host.dataset.avatarState = mood === 'speaking' || host.dataset.mouth === 'open' ? 'talking' : mood;
  });
  observer.observe(host, {attributes:true,attributeFilter:['data-mood','data-mouth']});
  host.dataset.avatarState = host.dataset.mood || 'idle';

  // MAX Atelier V60: expanded cosmetic catalog; all listed items are locally equipable for every account.
  const catalog = [
    {id:'halo-violet',name:'هالة بنفسجية',kind:'effect',icon:'✧'},
    {id:'halo-cyan',name:'هالة نيون',kind:'effect',icon:'◉'},
    {id:'crown',name:'تاج القائد',kind:'accessory',icon:'♛'},
    {id:'headphones',name:'سماعات MAX',kind:'accessory',icon:'◖'},
    {id:'visor',name:'قناع سايبري',kind:'accessory',icon:'▰'},
    {id:'gold-shell',name:'درع ذهبي',kind:'outfit',icon:'✦'},
    {id:'royal-shell',name:'درع ملكي',kind:'outfit',icon:'◆'},
    {id:'blue-hair',name:'شعر أزرق',kind:'hair',icon:'〰'},
    {id:'silver-hair',name:'شعر فضي',kind:'hair',icon:'✴'},
    {id:'classic',name:'المظهر الأصلي',kind:'base',icon:'●'},
    {id:'halo-ice',name:'هالة جليدية',kind:'effect',icon:'❄'},
    {id:'halo-solar',name:'هالة شمسية',kind:'effect',icon:'☼'},
    {id:'halo-emerald',name:'هالة زمردية',kind:'effect',icon:'✺'},
    {id:'halo-rose',name:'هالة وردية',kind:'effect',icon:'✿'},
    {id:'visor-gold',name:'قناع ذهبي',kind:'accessory',icon:'⬡'},
    {id:'visor-ice',name:'قناع ثلجي',kind:'accessory',icon:'◇'},
    {id:'headset-neon',name:'سماعات نيون',kind:'accessory',icon:'◉'},
    {id:'shell-carbon',name:'درع كربوني',kind:'outfit',icon:'▧'},
    {id:'shell-crystal',name:'درع كريستالي',kind:'outfit',icon:'✧'},
    {id:'hair-crimson',name:'شعر قرمزي',kind:'hair',icon:'〰'},
    {id:'hair-mint',name:'شعر نعناعي',kind:'hair',icon:'〰'},
    {id:'halo-rainbow',name:'هالة طيفية',kind:'effect',icon:'🌈'},
    {id:'halo-starlight',name:'هالة النجوم',kind:'effect',icon:'✦'}
  ];
  const grid = document.getElementById('maxShopGrid');
  const toggle = document.getElementById('maxShopToggle');
  const note = document.getElementById('maxShopNote');
  const readState = () => { try { return JSON.parse(localStorage.getItem('ahmed-max-atelier-v27')||'{}'); } catch { return {}; } };
  const saveState = (state) => { try { localStorage.setItem('ahmed-max-atelier-v27',JSON.stringify(state)); } catch {} };
  const state = readState();
  const applyLook = (id) => {
    host.dataset.look = id;
    figure.dataset.look = id;
    figure.style.filter = id==='halo-violet' ? 'drop-shadow(0 0 18px rgba(170,100,255,.7))' :
      id==='halo-cyan' || id==='halo-ice' || id==='visor-ice' ? 'drop-shadow(0 0 18px rgba(70,220,255,.75))' :
      id==='halo-solar' || id==='visor-gold' ? 'drop-shadow(0 0 18px rgba(255,190,70,.8))' :
      id==='halo-emerald' || id==='hair-mint' ? 'drop-shadow(0 0 18px rgba(50,235,165,.75))' :
      id==='halo-rose' || id==='hair-crimson' ? 'drop-shadow(0 0 18px rgba(255,90,155,.75))' :
      id==='halo-rainbow' || id==='halo-starlight' ? 'drop-shadow(0 0 20px rgba(150,140,255,.9))' :
      id==='shell-carbon' ? 'drop-shadow(0 0 14px rgba(110,135,155,.7))' :
      id==='shell-crystal' ? 'drop-shadow(0 0 18px rgba(180,245,255,.85))' : ''; 
  };
  const renderShop = () => {
    if (!grid) return;
    grid.innerHTML = catalog.map(item => {
      const equipped = state.equipped===item.id;
      return `<button type="button" class="max-shop-item ${equipped?'equipped':''}" data-cosmetic="${item.id}" aria-label="${item.name} — مجاني"><span class="shop-icon">${item.icon}</span><b>${item.name}</b><small>${equipped?'مُجهّز':'مجاني'}</small><span class="shop-lock">${equipped?'✓':'تجهيز'}</span></button>`;
    }).join('');
    if (note) note.textContent = 'جميع عناصر MAX Atelier مجانية ومتاحة لكل الحسابات؛ اختر أي عنصر لتجهيزه فوراً دون اشتراك أو دفع.';
  };
  if (toggle && grid) {
    toggle.addEventListener('click', () => {
      const open = grid.hidden;
      grid.hidden = !open;
      toggle.setAttribute('aria-expanded',String(open));
      toggle.textContent = open ? 'إغلاق المتجر' : 'المتجر ✦';
      host.classList.toggle('max-shop-open', open);
      document.getElementById('workspaceMainGrid')?.classList.toggle('shop-open', open);
      if (open) renderShop();
    });
    grid.addEventListener('click', event => {
      const itemButton = event.target.closest('[data-cosmetic]');
      if (!itemButton) return;
      const item = catalog.find(x=>x.id===itemButton.dataset.cosmetic);
      if (!item) return;
      state.equipped = item.id; saveState(state); applyLook(item.id); renderShop();
      if (typeof toast==='function') toast(`تم تجهيز ${item.name} على MAX.`);
    });
  }
  if (state.equipped && catalog.some(x=>x.id===state.equipped)) applyLook(state.equipped);
  // The robot remains a clean visual; speech is available from its body interactions and main controls.
})();
