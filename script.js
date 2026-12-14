(() => {
  'use strict';

  /* ========================================================================
     Event Configuration (Africa/Cairo Local Time)
     Wednesday, June 13, 2029 — 7:00 PM Cairo local time
     ======================================================================== */
  const EVENT_TIMEZONE = 'Africa/Cairo';
  const EVENT_LOCAL = {
    year: 2029,
    month: 6,
    day: 13,
    hour: 19,
    minute: 0,
    second: 0,
  };
  const EVENT_DURATION_MS = 6 * 60 * 60 * 1000;
  const SHARE_TEXT =
    'يسعدنا دعوتكم لمشاركتنا فرحتنا بحفل شبكة أحمد وجنى يوم الأربعاء 13 يونيو 2029 الساعة 7 مساءً.';

  /**
   * Computes exact UTC timestamp (ms) for a wall-clock datetime in Africa/Cairo,
   * independent of the visitor's own device timezone or DST settings.
   */
  function getZonedTimeUtcMs(local, timeZone) {
    const fallbackUtcMs = Date.parse('2029-06-13T19:00:00+03:00');
    try {
      const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      });

      const desiredUtcApprox = Date.UTC(
        local.year,
        local.month - 1,
        local.day,
        local.hour,
        local.minute,
        local.second
      );

      let guessMs = desiredUtcApprox;
      for (let i = 0; i < 3; i += 1) {
        const parts = formatter.formatToParts(new Date(guessMs));
        const map = {};
        for (const part of parts) {
          if (part.type !== 'literal') {
            map[part.type] = Number(part.value);
          }
        }
        const zonedAsUtc = Date.UTC(
          map.year,
          map.month - 1,
          map.day,
          map.hour === 24 ? 0 : map.hour,
          map.minute,
          map.second
        );
        const diff = desiredUtcApprox - zonedAsUtc;
        if (diff === 0) break;
        guessMs += diff;
      }

      return Number.isFinite(guessMs) ? guessMs : fallbackUtcMs;
    } catch {
      return fallbackUtcMs;
    }
  }

  const TARGET_UTC_MS = getZonedTimeUtcMs(EVENT_LOCAL, EVENT_TIMEZONE);

  function padTwo(num) {
    return String(num).padStart(2, '0');
  }

  /* ========================================================================
     DOM References
     ======================================================================== */
  const els = {
    invitationFrame: document.getElementById('invitationFrame'),
    welcomeCover: document.getElementById('welcomeCover'),
    openWithAudioBtn: document.getElementById('openWithAudioBtn'),
    openMutedBtn: document.getElementById('openMutedBtn'),
    bgAudio: document.getElementById('bgAudio'),
    audioToggleBtn: document.getElementById('audioToggleBtn'),
    grid: document.getElementById('countdownGrid'),
    started: document.getElementById('countdownStarted'),
    startedTitle: document.getElementById('countdownStartedTitle'),
    startedDesc: document.getElementById('countdownStartedDesc'),
    days: document.getElementById('cd-days'),
    hours: document.getElementById('cd-hours'),
    minutes: document.getElementById('cd-minutes'),
    seconds: document.getElementById('cd-seconds'),
    shareBtn: document.getElementById('shareInvitationBtn'),
    shareModal: document.getElementById('shareModal'),
    closeShareModalBtn: document.getElementById('closeShareModalBtn'),
    whatsappShareLink: document.getElementById('whatsappShareLink'),
    copyLinkBtn: document.getElementById('copyLinkBtn'),
    copyLinkLabel: document.getElementById('copyLinkLabel'),
    toast: document.getElementById('toast'),
  };

  /* ========================================================================
     Live Real-Time Countdown
     ======================================================================== */
  let countdownIntervalId = null;

  function updateCountdown() {
    const diffMs = TARGET_UTC_MS - Date.now();

    if (diffMs <= 0) {
      if (els.grid) els.grid.hidden = true;
      if (els.started) els.started.hidden = false;

      if (Math.abs(diffMs) > EVENT_DURATION_MS) {
        if (els.startedTitle) {
          els.startedTitle.textContent = 'الحمد لله الذي بنعمته تتم الصالحات';
        }
        if (els.startedDesc) {
          els.startedDesc.textContent =
            'شكراً من القلب لكل من شاركنا فرحتنا بحفل شبكة أحمد وجنى.';
        }
      } else {
        if (els.startedTitle) {
          els.startedTitle.textContent = 'حان موعد الفرحة!';
        }
        if (els.startedDesc) {
          els.startedDesc.textContent =
            'بدأ حفل شبكة أحمد وجنى الآن — أهلاً بكم لتكتمل فرحتنا بحضوركم.';
        }
      }

      if (countdownIntervalId !== null) {
        window.clearInterval(countdownIntervalId);
        countdownIntervalId = null;
      }
      return;
    }

    const totalSeconds = Math.floor(diffMs / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    function setDigit(el, value) {
      if (!el) return;
      if (el.textContent !== value) {
        el.textContent = value;
        el.classList.remove('is-ticking');
        void el.offsetWidth;
        el.classList.add('is-ticking');
      }
    }

    setDigit(els.days, String(days));
    setDigit(els.hours, padTwo(hours));
    setDigit(els.minutes, padTwo(minutes));
    setDigit(els.seconds, padTwo(seconds));
  }

  updateCountdown();
  countdownIntervalId = window.setInterval(updateCountdown, 1000);

  /* ========================================================================
     Tap-to-Open Royal Cover & Smooth Audio Player (iOS & Android Friendly)
     ======================================================================== */
  const TARGET_VOLUME = 0.72;
  let fadeIntervalId = null;
  let wasPlayingBeforeHide = false;

  if (els.invitationFrame && els.welcomeCover && !els.welcomeCover.hidden) {
    els.invitationFrame.classList.add('is-waiting');
  }

  function syncAudioUi(isPlaying) {
    if (!els.audioToggleBtn) return;
    els.audioToggleBtn.classList.toggle('is-playing', isPlaying);
    els.audioToggleBtn.setAttribute('aria-pressed', String(isPlaying));
    els.audioToggleBtn.setAttribute('aria-label', isPlaying ? 'إيقاف الصوت' : 'تشغيل الصوت');
  }

  function fadeVolumeTo(target, durationMs, onDone) {
    if (!els.bgAudio) return;
    if (fadeIntervalId !== null) {
      window.clearInterval(fadeIntervalId);
      fadeIntervalId = null;
    }

    const startVol = els.bgAudio.volume;
    const steps = Math.max(1, Math.round(durationMs / 40));
    let currentStep = 0;

    fadeIntervalId = window.setInterval(() => {
      currentStep += 1;
      const progress = Math.min(1, currentStep / steps);
      const nextVol = startVol + (target - startVol) * progress;
      try {
        els.bgAudio.volume = Math.max(0, Math.min(1, nextVol));
      } catch {
        // iOS Safari ignores programmatic volume changes cleanly; playback still works
      }
      if (progress >= 1) {
        window.clearInterval(fadeIntervalId);
        fadeIntervalId = null;
        if (typeof onDone === 'function') onDone();
      }
    }, 40);
  }

  function startAudio() {
    if (!els.bgAudio) return;
    try {
      els.bgAudio.volume = 0.05;
    } catch {
      // Ignore on iOS Safari
    }
    const playPromise = els.bgAudio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          syncAudioUi(true);
          fadeVolumeTo(TARGET_VOLUME, 1400);
        })
        .catch(() => {
          syncAudioUi(false);
        });
    } else {
      syncAudioUi(true);
      fadeVolumeTo(TARGET_VOLUME, 1400);
    }
  }

  function pauseAudio(immediate = false) {
    if (!els.bgAudio) return;
    if (immediate) {
      if (fadeIntervalId !== null) {
        window.clearInterval(fadeIntervalId);
        fadeIntervalId = null;
      }
      els.bgAudio.pause();
      syncAudioUi(false);
      return;
    }
    fadeVolumeTo(0.02, 260, () => {
      els.bgAudio.pause();
      syncAudioUi(false);
    });
  }

  function dismissCover(withSound) {
    if (withSound) {
      startAudio();
    } else {
      syncAudioUi(false);
    }

    if (els.invitationFrame) {
      els.invitationFrame.classList.remove('is-waiting');
    }

    if (els.welcomeCover) {
      els.welcomeCover.classList.add('is-closing');
      window.setTimeout(() => {
        els.welcomeCover.hidden = true;
      }, 620);
    }
  }

  if (els.openWithAudioBtn) {
    els.openWithAudioBtn.addEventListener('click', () => dismissCover(true));
  }

  if (els.openMutedBtn) {
    els.openMutedBtn.addEventListener('click', () => dismissCover(false));
  }

  if (els.audioToggleBtn) {
    els.audioToggleBtn.addEventListener('click', () => {
      if (!els.bgAudio) return;
      if (els.bgAudio.paused) {
        startAudio();
      } else {
        pauseAudio(false);
      }
    });
  }

  if (els.bgAudio) {
    els.bgAudio.addEventListener('play', () => syncAudioUi(true));
    els.bgAudio.addEventListener('pause', () => syncAudioUi(false));
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      updateCountdown();
      if (wasPlayingBeforeHide && els.bgAudio && els.bgAudio.paused) {
        wasPlayingBeforeHide = false;
        startAudio();
      }
    } else if (els.bgAudio && !els.bgAudio.paused) {
      wasPlayingBeforeHide = true;
      pauseAudio(true);
    }
  });

  /* ========================================================================
     Toast Feedback Helper
     ======================================================================== */
  let toastTimer = null;

  function showToast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.hidden = false;
    window.requestAnimationFrame(() => {
      els.toast.classList.add('is-visible');
    });

    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      els.toast.classList.remove('is-visible');
      window.setTimeout(() => {
        if (!els.toast.classList.contains('is-visible')) {
          els.toast.hidden = true;
        }
      }, 240);
    }, 3200);
  }

  /* ========================================================================
     Share Action (Web Share API + WhatsApp & Clipboard Fallback Sheet)
     ======================================================================== */
  function getInvitationUrl() {
    const { origin, pathname } = window.location;
    if (origin && origin !== 'null' && /^https?:\/\//i.test(origin)) {
      return `${origin}${pathname}`;
    }
    return 'https://ahmed-jana-invitation.vercel.app/';
  }

  function getFullShareMessage() {
    return `${SHARE_TEXT}\n${getInvitationUrl()}`;
  }

  if (els.whatsappShareLink) {
    els.whatsappShareLink.href = `https://wa.me/?text=${encodeURIComponent(getFullShareMessage())}`;
  }

  async function copyTextToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fallback below
      }
    }

    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }

  function openShareModal() {
    if (!els.shareModal) return;
    els.shareModal.hidden = false;
  }

  function closeShareModal() {
    if (!els.shareModal) return;
    els.shareModal.hidden = true;
  }

  if (els.shareBtn) {
    els.shareBtn.addEventListener('click', async () => {
      const url = getInvitationUrl();
      const isTouchMobile =
        window.matchMedia('(pointer: coarse)').matches ||
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

      // Use native Web Share sheet immediately on mobile/supported devices
      if (isTouchMobile && typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: 'التقدم لعِرس بإذن الله — أحمد وجنى',
            text: SHARE_TEXT,
            url,
          });
          showToast('تمت مشاركة الدعوة بنجاح!');
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }

      // On desktop or if Web Share API is unavailable, copy URL + open WhatsApp/Copy share sheet
      const copied = await copyTextToClipboard(getFullShareMessage());
      openShareModal();
      if (copied) {
        showToast('تم نسخ رابط ورسالة الدعوة بنجاح!');
      }
    });
  }

  if (els.copyLinkBtn) {
    els.copyLinkBtn.addEventListener('click', async () => {
      const ok = await copyTextToClipboard(getInvitationUrl());
      if (ok) {
        showToast('تم نسخ رابط الدعوة بنجاح!');
        if (els.copyLinkLabel) {
          els.copyLinkLabel.textContent = 'تم النسخ ✓';
          window.setTimeout(() => {
            els.copyLinkLabel.textContent = 'نسخ رابط الدعوة';
          }, 2200);
        }
      } else {
        showToast('تعذر النسخ التلقائي — يرجى نسخ الرابط من شريط العنوان.');
      }
    });
  }

  if (els.closeShareModalBtn) {
    els.closeShareModalBtn.addEventListener('click', closeShareModal);
  }

  if (els.shareModal) {
    els.shareModal.addEventListener('click', (event) => {
      if (event.target && event.target.dataset && event.target.dataset.closeModal === 'true') {
        closeShareModal();
      }
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && els.shareModal && !els.shareModal.hidden) {
      closeShareModal();
    }
  });

  /* ========================================================================
     Subtle Ambient Gold Dust Particles (Disabled if Reduced Motion)
     ======================================================================== */
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.getElementById('goldParticles');
  if (canvas && !prefersReducedMotion) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      let width = 0;
      let height = 0;
      let particles = [];
      let rafId = null;

      function resizeCanvas() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const count = width < 600 ? 16 : 26;
        particles = Array.from({ length: count }, () => ({
          x: Math.random() * width,
          y: Math.random() * height,
          r: Math.random() * 1.4 + 0.4,
          vx: (Math.random() - 0.5) * 0.14,
          vy: -(Math.random() * 0.2 + 0.06),
          alpha: Math.random() * 0.42 + 0.12,
          phase: Math.random() * Math.PI * 2,
        }));
      }

      function drawParticles() {
        ctx.clearRect(0, 0, width, height);
        for (const p of particles) {
          p.x += p.vx;
          p.y += p.vy;
          p.phase += 0.015;

          if (p.y < -8) {
            p.y = height + 8;
            p.x = Math.random() * width;
          }
          if (p.x < -8) p.x = width + 8;
          if (p.x > width + 8) p.x = -8;

          const twinkle = p.alpha * (0.65 + 0.35 * Math.sin(p.phase));
          const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 2.6);
          glow.addColorStop(0, `rgba(250, 232, 168, ${twinkle.toFixed(3)})`);
          glow.addColorStop(0.5, `rgba(216, 181, 102, ${(twinkle * 0.45).toFixed(3)})`);
          glow.addColorStop(1, 'rgba(216, 181, 102, 0)');
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 2.6, 0, Math.PI * 2);
          ctx.fillStyle = glow;
          ctx.fill();
        }
        rafId = window.requestAnimationFrame(drawParticles);
      }

      resizeCanvas();
      drawParticles();

      let resizeTimer = null;
      window.addEventListener('resize', () => {
        if (resizeTimer) window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(resizeCanvas, 200);
      });

      document.addEventListener('visibilitychange', () => {
        if (document.hidden && rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        } else if (!document.hidden && rafId === null) {
          drawParticles();
        }
      });
    }
  }
})();
