(() => {
  if (window.__flowSnapExtLoaded) return;
  window.__flowSnapExtLoaded = true;

  let sessionState = {
    status: 'idle',
    folder: '',
    autoResult: true,
    autoRedact: true,
    stepCount: 0,
    minimized: false
  };

  function isSensitiveElement(el) {
    if (!el) return false;
    if ((el.type || '').toLowerCase() === 'password') return true;
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    if (ac.includes('password') || ac.includes('cc-')) return true;
    if (el.hasAttribute('data-flowsnap-redact') || el.classList?.contains('flowsnap-redact')) return true;
    const combined = `${el.name || ''} ${el.id || ''} ${el.getAttribute('placeholder') || ''}`.toLowerCase();
    return /password|token|secret|apikey|api_key|pin|cvv|rekening|card_number|credit_card/.test(combined);
  }

  function applyRedactionStyles(blurRadius = 10) {
    if (document.getElementById('flowsnap-ext-redact-style')) return;
    const style = document.createElement('style');
    style.id = 'flowsnap-ext-redact-style';
    style.textContent = `
      input[type="password"],
      input[autocomplete*="password"],
      input[autocomplete*="cc-"],
      [data-flowsnap-redact],
      .flowsnap-redact,
      input[name*="password" i],
      input[name*="token" i],
      input[name*="secret" i],
      input[name*="api_key" i],
      input[name*="apikey" i],
      input[name*="pin" i],
      input[name*="cvv" i],
      input[name*="rekening" i],
      input[id*="password" i],
      input[id*="token" i],
      input[id*="secret" i],
      textarea[name*="secret" i],
      textarea[name*="token" i] {
        filter: blur(${blurRadius}px) !important;
        background: repeating-linear-gradient(45deg, #0f172a, #0f172a 8px, #1e293b 8px, #1e293b 16px) !important;
        color: transparent !important;
        text-shadow: none !important;
        user-select: none !important;
        border: 1px dashed #64748b !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function clearRedactionStyles() {
    const style = document.getElementById('flowsnap-ext-redact-style');
    if (style) style.remove();
  }

  function getElementLabel(el) {
    if (!el) return 'element';
    if (isSensitiveElement(el)) {
      if (el.getAttribute('placeholder')) return el.getAttribute('placeholder');
      if (el.name) return el.name;
      if (el.id) return `#${el.id}`;
      return 'sensitive_field';
    }
    const text = (el.innerText || el.textContent || '').trim().split('\n')[0].slice(0, 40);
    if (text) return text;
    if (el.getAttribute('placeholder')) return el.getAttribute('placeholder');
    if (el.getAttribute('title')) return el.getAttribute('title');
    if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
    if (el.name) return el.name;
    if (el.id) return `#${el.id}`;
    return (el.tagName || 'element').toLowerCase();
  }

  function computeTopCoords(rect, clickX, clickY) {
    let offsetX = 0;
    let offsetY = 0;
    let topWin = window;
    try {
      let current = window;
      while (current !== current.top) {
        const frameEl = current.frameElement;
        if (!frameEl) break;
        const fRect = frameEl.getBoundingClientRect();
        offsetX += fRect.left;
        offsetY += fRect.top;
        current = current.parent;
      }
      topWin = window.top;
    } catch {}

    let winW = window.innerWidth;
    let winH = window.innerHeight;
    let dpr = window.devicePixelRatio || 1;
    try {
      winW = topWin.innerWidth;
      winH = topWin.innerHeight;
      dpr = topWin.devicePixelRatio || 1;
    } catch {}

    return {
      x: Math.round(rect.left + offsetX),
      y: Math.round(rect.top + offsetY),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      clickX: Math.round(clickX + offsetX),
      clickY: Math.round(clickY + offsetY),
      winW,
      winH,
      dpr
    };
  }

  function showRipple(clientX, clientY) {
    if (!document.body) return;
    const ripple = document.createElement('div');
    ripple.style.cssText = [
      'position:fixed',
      `left:${clientX - 12}px`,
      `top:${clientY - 12}px`,
      'width:24px',
      'height:24px',
      'border-radius:50%',
      'background:rgba(255,0,85,0.35)',
      'border:2px solid #ff0055',
      'pointer-events:none',
      'z-index:2147483647',
      'transition:transform 0.18s ease-out,opacity 0.18s ease-out'
    ].join(';');
    document.body.appendChild(ripple);
    requestAnimationFrame(() => {
      ripple.style.transform = 'scale(2.2)';
      ripple.style.opacity = '0';
      setTimeout(() => ripple.remove(), 200);
    });
  }

  function renderHud() {
    if (window !== window.top || !document.body) return;
    const active = sessionState.status === 'recording' || sessionState.status === 'paused';
    const existing = document.getElementById('flowsnap-ext-hud-host');

    if (!active) {
      if (existing) existing.remove();
      return;
    }

    let host = existing;
    if (!host) {
      host = document.createElement('div');
      host.id = 'flowsnap-ext-hud-host';
      host.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:2147483647;';
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `
        <style>
          .hud {
            display: flex;
            align-items: center;
            gap: 8px;
            background: rgba(9, 9, 11, 0.94);
            color: #f4f4f5;
            border: 1px solid #3f3f46;
            border-radius: 999px;
            padding: 6px 12px;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 11px;
            box-shadow: 0 12px 30px rgba(0,0,0,0.55);
            user-select: none;
          }
          .dot {
            width: 9px;
            height: 9px;
            border-radius: 50%;
            background: #ef4444;
          }
          .dot.paused {
            background: #f59e0b;
          }
          .pill {
            color: #a1a1aa;
            font-weight: 700;
          }
          button {
            border: 1px solid #3f3f46;
            background: #18181b;
            color: #f4f4f5;
            border-radius: 999px;
            padding: 3px 9px;
            font-family: inherit;
            font-size: 11px;
            font-weight: 700;
            cursor: pointer;
          }
          button:hover {
            background: #27272a;
          }
          .btn-snap {
            background: #2563eb;
            border-color: #3b82f6;
          }
          .btn-stop {
            background: #7f1d1d;
            border-color: #b91c1c;
          }
          .btn-result.on {
            background: #065f46;
            border-color: #10b981;
          }
          .redact-chip {
            padding: 2px 7px;
            border-radius: 999px;
            border: 1px solid #1e3a8a;
            background: rgba(37,99,235,0.18);
            color: #93c5fd;
          }
          .hidden {
            display: none;
          }
        </style>
        <div class="hud">
          <span class="dot" id="fs-dot"></span>
          <span id="fs-title">FLOWSNAP</span>
          <span class="pill" id="fs-count">0</span>
          <button id="fs-pause">Pause</button>
          <button class="btn-snap" id="fs-snap">Snap (F8)</button>
          <button class="btn-result on" id="fs-result">Result: ON</button>
          <span class="redact-chip" id="fs-redact">Redact</span>
          <button class="btn-stop" id="fs-stop">Stop</button>
        </div>
      `;

      shadow.getElementById('fs-pause').addEventListener('click', (e) => {
        e.stopPropagation();
        chrome.runtime.sendMessage({ type: 'FLOWSNAP_TOGGLE_PAUSE' }).catch(() => {});
      });
      shadow.getElementById('fs-snap').addEventListener('click', (e) => {
        e.stopPropagation();
        chrome.runtime.sendMessage({ type: 'FLOWSNAP_MANUAL_SNAP' }).catch(() => {});
      });
      shadow.getElementById('fs-result').addEventListener('click', (e) => {
        e.stopPropagation();
        chrome.runtime.sendMessage({ type: 'FLOWSNAP_TOGGLE_RESULT' }).catch(() => {});
      });
      shadow.getElementById('fs-stop').addEventListener('click', (e) => {
        e.stopPropagation();
        chrome.runtime.sendMessage({ type: 'FLOWSNAP_STOP_SESSION' }).catch(() => {});
      });

      document.body.appendChild(host);
    }

    const shadow = host.shadowRoot;
    const dot = shadow.getElementById('fs-dot');
    const countEl = shadow.getElementById('fs-count');
    const pauseBtn = shadow.getElementById('fs-pause');
    const resultBtn = shadow.getElementById('fs-result');
    const redactChip = shadow.getElementById('fs-redact');

    const isPaused = sessionState.status === 'paused';
    dot.className = isPaused ? 'dot paused' : 'dot';
    countEl.textContent = `#${sessionState.stepCount || 0}`;
    pauseBtn.textContent = isPaused ? 'Resume' : 'Pause';
    resultBtn.textContent = sessionState.autoResult ? 'Result: ON' : 'Result: OFF';
    resultBtn.className = sessionState.autoResult ? 'btn-result on' : 'btn-result';
    redactChip.className = sessionState.autoRedact ? 'redact-chip' : 'redact-chip hidden';
  }

  document.addEventListener('pointerdown', (e) => {
    if (sessionState.status !== 'recording') return;
    const target = e.target;
    if (!target) return;
    const hudHost = document.getElementById('flowsnap-ext-hud-host');
    if (hudHost && (target === hudHost || hudHost.contains(target))) return;

    const rect = target.getBoundingClientRect();
    const coords = computeTopCoords(rect, e.clientX, e.clientY);
    showRipple(e.clientX, e.clientY);

    chrome.runtime.sendMessage({
      type: 'FLOWSNAP_USER_EVENT',
      event: {
        type: 'click',
        label: getElementLabel(target),
        tag: (target.tagName || 'element').toLowerCase(),
        url: window.location.href,
        coords
      }
    }).catch(() => {});
  }, true);

  document.addEventListener('keydown', (e) => {
    if (sessionState.status !== 'recording') return;

    if (e.key === 'F8') {
      e.preventDefault();
      chrome.runtime.sendMessage({
        type: 'FLOWSNAP_USER_EVENT',
        event: {
          type: 'manual_screen',
          label: 'current_screen_view',
          tag: 'window',
          url: window.location.href
        }
      }).catch(() => {});
    } else if (e.key === 'F9') {
      e.preventDefault();
      chrome.runtime.sendMessage({
        type: 'FLOWSNAP_USER_EVENT',
        event: {
          type: 'modal_dialog',
          label: 'active_modal_view',
          tag: 'modal',
          url: window.location.href
        }
      }).catch(() => {});
    } else if (e.key === 'Enter' && e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
      const rawVal = e.target.value;
      if (!rawVal) return;
      const isSens = isSensitiveElement(e.target);
      const displayVal = isSens ? '••••••••' : rawVal;
      const rect = e.target.getBoundingClientRect();
      const coords = computeTopCoords(rect, rect.left + rect.width / 2, rect.top + rect.height / 2);

      setTimeout(() => {
        chrome.runtime.sendMessage({
          type: 'FLOWSNAP_USER_EVENT',
          event: {
            type: 'submit_input',
            label: `input_${getElementLabel(e.target)}_${displayVal.slice(0, 20)}`,
            tag: e.target.tagName.toLowerCase(),
            url: window.location.href,
            isRedacted: isSens,
            coords
          }
        }).catch(() => {});
      }, 60);
    }
  }, true);

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'FLOWSNAP_SYNC_STATE') {
      sessionState = { ...sessionState, ...msg.state };
      renderHud();
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'FLOWSNAP_PREPARE_CAPTURE') {
      const host = document.getElementById('flowsnap-ext-hud-host');
      if (host) host.style.display = 'none';
      if (msg.autoRedact !== false) {
        applyRedactionStyles(10);
      }
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          sendResponse({ ok: true });
        });
      });
      return true;
    }

    if (msg.type === 'FLOWSNAP_RESTORE_CAPTURE') {
      clearRedactionStyles();
      const host = document.getElementById('flowsnap-ext-hud-host');
      if (host) host.style.display = 'block';
      sendResponse({ ok: true });
    }
  });

  chrome.runtime.sendMessage({ type: 'FLOWSNAP_GET_STATE' })
    .then((res) => {
      if (res?.state) {
        sessionState = { ...sessionState, ...res.state };
        renderHud();
      }
    })
    .catch(() => {});

  if (window === window.top) {
    setInterval(() => {
      if (sessionState.status === 'recording' || sessionState.status === 'paused') {
        renderHud();
      }
    }, 800);
  }
})();
