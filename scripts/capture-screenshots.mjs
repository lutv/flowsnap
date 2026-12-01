import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import playwright from 'playwright';
import { ActionRecorder } from '../src/recorder.mjs';
import { GuideGenerator } from '../src/generator.mjs';
import { ManifestStore } from '../src/store.mjs';
import { createFlowSnapServer } from '../src/server.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(rootDir, 'docs', 'screenshots');
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flowsnap-shots-'));
const recDir = path.join(workDir, 'recordings');
const folder = 'create-invoice-demo';

const demoHtml = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Acme ERP</title>
<style>
body{margin:0;font-family:system-ui,sans-serif;background:#f1f5f9;color:#0f172a}
nav{background:#0f172a;color:#fff;padding:14px 28px;font-weight:700;display:flex;gap:24px}
nav span{opacity:.7;font-weight:500}
main{max-width:760px;margin:36px auto;background:#fff;border-radius:12px;padding:28px;box-shadow:0 4px 18px rgba(0,0,0,.08)}
h1{margin:0 0 18px;font-size:22px}
label{display:block;font-size:13px;margin:14px 0 6px;color:#475569}
input,select{width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font-size:15px;box-sizing:border-box}
button{margin-top:22px;padding:10px 22px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-size:15px;cursor:pointer}
#toast{margin-top:16px;color:#15803d;font-weight:700}
</style></head>
<body>
<nav>Acme ERP <span>Sales</span><span>Invoices</span><span>Reports</span></nav>
<main>
<h1>New Customer Invoice</h1>
<label>Customer</label><input id="customer" name="customer" placeholder="Customer name">
<label>Amount (USD)</label><input id="amount" name="amount" placeholder="0.00">
<label>API Token</label><input id="token" name="api_token" type="password" value="sk-live-super-secret-9981">
<button id="create" onclick="document.getElementById('toast').textContent='Invoice INV-2026-0142 saved successfully'">Save Invoice</button>
<div id="toast"></div>
</main></body></html>`;

async function recordDemo() {
  const appServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(demoHtml);
  });
  await new Promise((r) => appServer.listen(0, '127.0.0.1', r));
  const appUrl = `http://127.0.0.1:${appServer.address().port}`;

  const browser = await playwright.chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 760 } });
  const page = await context.newPage();
  const stepsDir = path.join(recDir, folder);
  const generator = new GuideGenerator(stepsDir, { title: 'Create a Customer Invoice' });
  const recorder = new ActionRecorder(page, {
    outDir: stepsDir,
    autoResult: true,
    postWaitMs: 250,
    onStepCaptured: (_step, all) => generator.generate(all)
  });
  await recorder.attach();
  await page.goto(appUrl);
  await page.waitForLoadState('networkidle');

  await page.click('#customer');
  await recorder.waitForIdle();
  await page.fill('#customer', 'Globex Corporation');
  await page.click('#amount');
  await recorder.waitForIdle();
  await page.fill('#amount', '12,500.00');
  await page.click('#token');
  await recorder.waitForIdle();
  await page.click('#create');
  await recorder.waitForIdle();

  await browser.close();
  appServer.close();

  const store = new ManifestStore({ primaryRecDir: recDir });
  const steps = store.readSteps(folder);
  const titles = [
    ['Open the Customer field', 'Click the Customer input to start a new invoice.', 'The field is focused and ready for input.'],
    ['Enter the invoice amount', 'Select the Amount field and type the invoice total.', 'The amount field is focused.'],
    ['Secure API token is masked', 'Sensitive fields are blurred automatically before capture.', 'The token value is never visible.'],
    ['Save the invoice', 'Click Save Invoice to confirm the document.', 'A success message confirms the invoice was saved.']
  ];
  steps.forEach((s, idx) => {
    const [aiTitle, aiDescription, aiValidation] = titles[idx] || [s.label, '', ''];
    store.updateStep(folder, s.id, { aiTitle, aiDescription, aiValidation });
  });
  const finalSteps = store.readSteps(folder);
  generator.generate(finalSteps);
  return finalSteps;
}

async function shoot() {
  fs.mkdirSync(outDir, { recursive: true });
  const steps = await recordDemo();

  const server = createFlowSnapServer({
    rootDir,
    dataDir: workDir,
    searchDirs: [recDir],
    globalConfigFile: path.join(workDir, 'global.json')
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const studioUrl = `http://127.0.0.1:${server.address().port}`;

  const browser = await playwright.chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await context.addInitScript(() => {
    localStorage.setItem('flowsnap_theme', 'dark');
    localStorage.setItem('flowsnap_engine_url', location.origin);
  });
  const page = await context.newPage();
  const snap = (name) => page.screenshot({ path: path.join(outDir, name) });

  await page.goto(studioUrl);
  await page.waitForTimeout(1200);
  await snap('01-recorder.png');

  await page.getByText('[2] LIBRARY', { exact: false }).click();
  await page.waitForTimeout(800);
  await snap('02-library.png');

  await page.getByRole('button', { name: /EDIT_SOP/ }).first().click();
  await page.waitForTimeout(1200);
  await snap('03-step-editor.png');

  await page.getByRole('button', { name: /BLUR_AKSI/ }).first().click();
  await page.waitForTimeout(800);
  const canvas = page.locator('img[alt="Redaction Target"]');
  const box = await canvas.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.35);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5, { steps: 8 });
    await page.mouse.up();
  }
  await page.waitForTimeout(400);
  await snap('04-redaction-canvas.png');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  await page.getByRole('button', { name: /HTML_VIEWER/ }).click();
  await page.waitForTimeout(1200);
  await snap('05-sop-viewer.png');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  await page.getByText('[3] CONFIG', { exact: false }).click();
  await page.waitForTimeout(800);
  await snap('06-config.png');

  await browser.close();
  await new Promise((r) => server.close(r));
  fs.rmSync(workDir, { recursive: true, force: true });
  console.log(`Captured ${fs.readdirSync(outDir).length} screenshots for ${steps.length}-step demo in ${outDir}`);
}

shoot().catch((err) => {
  console.error(err);
  process.exit(1);
});
