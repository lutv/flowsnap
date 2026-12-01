import fs from 'node:fs';
import path from 'node:path';
import { FrameAnnotator } from './annotator.mjs';
import { generateStepId, normalizeStepRecord } from './store.mjs';

export class ActionRecorder {
  constructor(page, options = {}) {
    this.page = page;
    this.outDir = path.resolve(process.cwd(), options.outDir || './recordings');
    this.autoResult = options.autoResult !== false;
    this.postWaitMs = options.postWaitMs || 800;
    this.redaction = options.redaction || { enabled: true, blurRadius: 10 };
    this.onStepCaptured = options.onStepCaptured || (() => {});
    this.annotator = options.annotator || new FrameAnnotator();

    this.stepCounter = 0;
    this.recordedSteps = [];
    this.isCapturing = false;
    this.eventQueue = [];
    this.resume = !!options.resume;

    fs.mkdirSync(this.outDir, { recursive: true });

    if (this.resume) {
      const manifestPath = path.join(this.outDir, 'steps.json');
      if (fs.existsSync(manifestPath)) {
        try {
          const loaded = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
          this.recordedSteps = Array.isArray(loaded)
            ? loaded.map((item, idx) => normalizeStepRecord(item, idx + 1))
            : [];
          this.stepCounter = this.recordedSteps.length;
          console.log(`\x1b[35m[FlowSnap Resume]\x1b[0m Melanjutkan sesi "${path.basename(this.outDir)}" dari langkah #${this.stepCounter}...`);
        } catch (e) {
          console.error('[ActionRecorder] Gagal membaca steps.json untuk resume:', e.message);
        }
      }
    }
  }

  async attach() {
    await this.page.exposeFunction('onFlowSnapEvent', async (eventData) => {
      this.eventQueue.push(eventData);
      this.processQueue();
    });

    await this.page.exposeFunction('onFlowSnapToggleResult', async (state) => {
      this.autoResult = state;
      console.log(`\x1b[36m[FlowSnap Settings]\x1b[0m Auto Result Capture: \x1b[1m${this.autoResult ? 'ON' : 'OFF'}\x1b[0m`);
    });

    await this.page.addInitScript(this.getClientScript());

    try {
      await this.page.evaluate(this.getClientScript());
    } catch {}
  }

  async processQueue() {
    if (this.isCapturing || this.eventQueue.length === 0) return;
    this.isCapturing = true;

    while (this.eventQueue.length > 0) {
      const data = this.eventQueue.shift();
      try {
        await this.handleBrowserEvent(data);
      } catch (err) {
        console.error('Error saat capture action:', err.message);
      }
    }

    this.isCapturing = false;
  }

  async waitForIdle(timeoutMs = 15000) {
    const start = Date.now();
    while (this.isCapturing || this.eventQueue.length > 0) {
      if (Date.now() - start > timeoutMs) {
        throw new Error(`Timeout menunggu ActionRecorder idle (${timeoutMs}ms)`);
      }
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  async handleBrowserEvent(data) {
    try {
      this.stepCounter++;
      const stepPad = String(this.stepCounter).padStart(3, '0');
      const safeLabel = (data.label || 'action')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 32) || 'action';

      const actionFilename = `step_${stepPad}_01_action_${safeLabel}.png`;
      const rawActionFilename = `raw_${actionFilename}`;
      const actionFilePath = path.join(this.outDir, actionFilename);
      const rawActionFilePath = path.join(this.outDir, rawActionFilename);

      const cleanBuffer = await this.captureCleanBuffer();
      const shouldHighlight = Boolean(data.coords && data.type !== 'manual_screen');

      await this.annotator.writeRawAndAnnotated({
        rawBuffer: cleanBuffer,
        rawPath: rawActionFilePath,
        outputPath: actionFilePath,
        coords: shouldHighlight ? data.coords : null,
        stepNumber: shouldHighlight ? this.stepCounter : null,
        includeHighlight: shouldHighlight,
        fallbackToRaw: true
      });

      console.log(`\x1b[33m[Step ${this.stepCounter}.1 ACTION]\x1b[0m ${data.type.toUpperCase()}: "${data.label}" -> \x1b[34m${actionFilename}\x1b[0m`);

      let resultFilename = null;
      let rawResultFilename = null;
      if (this.autoResult && data.type !== 'manual_screen') {
        await this.page.waitForTimeout(this.postWaitMs);

        const resPad = String(this.stepCounter).padStart(3, '0');
        resultFilename = `step_${resPad}_02_result_${safeLabel}.png`;
        rawResultFilename = `raw_${resultFilename}`;
        const resultFilePath = path.join(this.outDir, resultFilename);
        const rawResultFilePath = path.join(this.outDir, rawResultFilename);

        const resultBuffer = await this.captureCleanBuffer();
        fs.writeFileSync(rawResultFilePath, resultBuffer);
        fs.writeFileSync(resultFilePath, resultBuffer);
        console.log(`\x1b[32m[Step ${this.stepCounter}.2 RESULT]\x1b[0m Hasil -> \x1b[34m${resultFilename}\x1b[0m`);
      }

      const stepRecord = {
        id: generateStepId(),
        step: this.stepCounter,
        source: 'playwright',
        type: data.type,
        label: data.label,
        tag: data.tag,
        url: data.url,
        coords: data.coords || null,
        rawActionFile: rawActionFilename,
        actionFile: actionFilename,
        rawResultFile: rawResultFilename,
        resultFile: resultFilename,
        isRedacted: !!data.isRedacted,
        redactions: [],
        timestamp: new Date().toISOString()
      };

      this.recordedSteps.push(stepRecord);
      this.saveManifest();
      this.onStepCaptured(stepRecord, this.recordedSteps);
    } catch (err) {
      console.error('Error saat capture action:', err.message);
    }
  }

  async captureCleanBuffer() {
    await this.page.evaluate((redactionCfg) => {
      const hud = document.getElementById('flowsnap-floating-hud');
      if (hud) hud.style.display = 'none';

      const ripple = document.getElementById('flowsnap-user-ripple');
      if (ripple) ripple.style.display = 'none';

      if (redactionCfg?.enabled !== false && window.__flowSnapApplyRedaction) {
        window.__flowSnapApplyRedaction(redactionCfg?.blurRadius || 10);
      }
    }, this.redaction).catch(() => {});

    await this.page.waitForTimeout(30);
    const buffer = await this.page.screenshot({ fullPage: false });

    await this.page.evaluate(() => {
      const hud = document.getElementById('flowsnap-floating-hud');
      if (hud) hud.style.display = 'flex';

      if (window.__flowSnapClearRedaction) {
        window.__flowSnapClearRedaction();
      }
    }).catch(() => {});

    return buffer;
  }

  saveManifest() {
    const target = path.join(this.outDir, 'steps.json');
    const tmp = `${target}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(this.recordedSteps, null, 2), 'utf-8');
    fs.renameSync(tmp, target);
  }

  getClientScript() {
    return () => {
      if (window.__flowSnapInjected) {
        if (typeof injectHUD === 'function') injectHUD();
        return;
      }
      window.__flowSnapInjected = true;

      function isSensitiveElement(el) {
        if (!el) return false;
        if (el.type === 'password') return true;
        const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
        if (ac.includes('password') || ac.includes('cc-')) return true;
        if (el.hasAttribute('data-flowsnap-redact') || el.classList?.contains('flowsnap-redact')) return true;
        const nameAndId = `${el.name || ''} ${el.id || ''} ${el.getAttribute('placeholder') || ''}`.toLowerCase();
        return /password|token|secret|apikey|api_key|pin|cvv|rekening|card_number|credit_card/.test(nameAndId);
      }

      window.__flowSnapApplyRedaction = (blurRadius = 10) => {
        if (document.getElementById('flowsnap-redaction-styles')) return;
        const style = document.createElement('style');
        style.id = 'flowsnap-redaction-styles';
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
        document.head.appendChild(style);
      };

      window.__flowSnapClearRedaction = () => {
        const style = document.getElementById('flowsnap-redaction-styles');
        if (style) style.remove();
      };

      function getDesc(el) {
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
        return el.tagName.toLowerCase();
      }

      function showInstantRipple(clientX, clientY) {
        const ripple = document.createElement('div');
        ripple.id = 'flowsnap-user-ripple';
        ripple.style.position = 'fixed';
        ripple.style.left = `${clientX - 12}px`;
        ripple.style.top = `${clientY - 12}px`;
        ripple.style.width = '24px';
        ripple.style.height = '24px';
        ripple.style.borderRadius = '50%';
        ripple.style.backgroundColor = 'rgba(255, 0, 85, 0.35)';
        ripple.style.border = '2px solid #ff0055';
        ripple.style.pointerEvents = 'none';
        ripple.style.zIndex = '2147483647';
        ripple.style.transition = 'transform 0.18s ease-out, opacity 0.18s ease-out';
        document.body.appendChild(ripple);

        requestAnimationFrame(() => {
          ripple.style.transform = 'scale(2.2)';
          ripple.style.opacity = '0';
          setTimeout(() => ripple.remove(), 200);
        });
      }

      document.addEventListener('pointerdown', (e) => {
        const target = e.target;
        if (!target) return;
        if (target.closest('#flowsnap-floating-hud')) return;

        const rect = target.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;

        const coords = {
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          clickX: Math.round(e.clientX),
          clickY: Math.round(e.clientY),
          winW: window.innerWidth,
          winH: window.innerHeight,
          dpr
        };

        showInstantRipple(e.clientX, e.clientY);

        if (window.onFlowSnapEvent) {
          window.onFlowSnapEvent({
            type: 'click',
            label: getDesc(target),
            tag: target.tagName.toLowerCase(),
            url: window.location.href,
            coords
          });
        }
      }, true);

      document.addEventListener('keydown', (e) => {
        if (e.key === 'F8') {
          e.preventDefault();
          window.onFlowSnapEvent && window.onFlowSnapEvent({
            type: 'manual_screen',
            label: 'current_screen_view',
            tag: 'window',
            url: window.location.href
          });
        } else if (e.key === 'F9') {
          e.preventDefault();
          window.onFlowSnapEvent && window.onFlowSnapEvent({
            type: 'modal_dialog',
            label: 'active_modal_view',
            tag: 'modal',
            url: window.location.href
          });
        } else if (e.key === 'Enter' && e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
          const isSens = isSensitiveElement(e.target);
          const rawVal = e.target.value;
          const displayVal = isSens ? '••••••••' : rawVal;
          const rect = e.target.getBoundingClientRect();
          const dpr = window.devicePixelRatio || 1;

          const coords = {
            x: Math.round(rect.left),
            y: Math.round(rect.top),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            clickX: Math.round(rect.left + rect.width / 2),
            clickY: Math.round(rect.top + rect.height / 2),
            winW: window.innerWidth,
            winH: window.innerHeight,
            dpr
          };

          if (rawVal) {
            setTimeout(() => {
              window.onFlowSnapEvent && window.onFlowSnapEvent({
                type: 'submit_input',
                label: `input_${getDesc(e.target)}_${displayVal.slice(0, 20)}`,
                tag: e.target.tagName.toLowerCase(),
                url: window.location.href,
                isRedacted: isSens,
                coords
              });
            }, 60);
          }
        }
      }, true);

      function injectHUD() {
        if (document.getElementById('flowsnap-floating-hud')) return;

        const hud = document.createElement('div');
        hud.id = 'flowsnap-floating-hud';
        hud.style.position = 'fixed';
        hud.style.bottom = '16px';
        hud.style.right = '16px';
        hud.style.backgroundColor = 'rgba(15, 23, 42, 0.94)';
        hud.style.backdropFilter = 'blur(8px)';
        hud.style.border = '1px solid rgba(255, 255, 255, 0.2)';
        hud.style.borderRadius = '30px';
        hud.style.padding = '6px 14px';
        hud.style.display = 'flex';
        hud.style.alignItems = 'center';
        hud.style.gap = '8px';
        hud.style.zIndex = '2147483647';
        hud.style.boxShadow = '0 10px 25px rgba(0,0,0,0.5)';
        hud.style.userSelect = 'none';
        hud.style.fontFamily = 'system-ui, -apple-system, sans-serif';

        hud.innerHTML = `
          <div style="display:flex; align-items:center; gap:6px;">
            <span style="width:10px; height:10px; border-radius:50%; background:#ef4444; box-shadow:0 0 8px #ef4444;"></span>
            <span style="color:#ffffff; font-size:12px; font-weight:700;">FLOWSNAP</span>
          </div>
          <div style="width:1px; height:18px; background:rgba(255,255,255,0.2);"></div>
          <button id="fs-btn-snap" style="background:#2563eb; color:#fff; border:none; border-radius:20px; padding:4px 10px; font-size:11px; font-weight:600; cursor:pointer;" title="Capture Layar (F8)">📸 Snap (F8)</button>
          <button id="fs-btn-toggle" style="background:#10b981; color:#fff; border:none; border-radius:20px; padding:4px 10px; font-size:11px; font-weight:600; cursor:pointer;" title="Toggle Auto Result">Result: ON</button>
          <span style="background:rgba(56, 189, 248, 0.15); color:#38bdf8; border:1px solid rgba(56, 189, 248, 0.3); border-radius:20px; padding:3px 8px; font-size:11px; font-weight:600;" title="Auto Redaction Password & Data Sensitif Aktif">🛡️ Redact</span>
        `;

        document.body.appendChild(hud);

        document.getElementById('fs-btn-snap').onclick = (e) => {
          e.stopPropagation();
          window.onFlowSnapEvent && window.onFlowSnapEvent({
            type: 'manual_screen',
            label: 'current_screen_view',
            tag: 'window',
            url: window.location.href
          });
        };

        let resultOn = true;
        const toggleBtn = document.getElementById('fs-btn-toggle');
        toggleBtn.onclick = (e) => {
          e.stopPropagation();
          resultOn = !resultOn;
          toggleBtn.textContent = resultOn ? 'Result: ON' : 'Result: OFF';
          toggleBtn.style.backgroundColor = resultOn ? '#10b981' : '#64748b';
          window.onFlowSnapToggleResult && window.onFlowSnapToggleResult(resultOn);
        };
      }

      function ensureHUD() {
        if (document.getElementById('flowsnap-floating-hud')) return;
        if (document.body) {
          injectHUD();
        }
      }

      ensureHUD();

      if (!document.getElementById('flowsnap-floating-hud')) {
        const obs = new MutationObserver(() => {
          if (document.body) {
            injectHUD();
            obs.disconnect();
          }
        });
        if (document.documentElement) {
          obs.observe(document.documentElement, { childList: true });
        }
        document.addEventListener('DOMContentLoaded', ensureHUD, { once: true });
      }

      if (!window.__flowSnapHudInterval) {
        window.__flowSnapHudInterval = setInterval(() => {
          if (!document.getElementById('flowsnap-floating-hud') && document.body) {
            injectHUD();
          }
        }, 500);
      }
    };
  }
}
