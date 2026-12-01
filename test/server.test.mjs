import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import sharp from 'sharp';
import { createFlowSnapServer, resolveDataDir } from '../src/server.mjs';

describe('FlowSnap Engine HTTP Server', () => {
  let tempDir;
  let server;
  let baseUrl;
  let port;
  let samplePngDataUri;

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flowsnap-server-test-'));
    const demoDir = path.join(tempDir, 'recordings', 'demo-sop');
    fs.mkdirSync(demoDir, { recursive: true });

    const pngBuf = await sharp({
      create: { width: 120, height: 80, channels: 4, background: { r: 30, g: 60, b: 120, alpha: 1 } }
    })
      .png()
      .toBuffer();
    samplePngDataUri = `data:image/png;base64,${pngBuf.toString('base64')}`;

    fs.writeFileSync(
      path.join(demoDir, 'steps.json'),
      JSON.stringify([
        {
          id: 'st_demo_1',
          step: 1,
          source: 'playwright',
          type: 'click',
          label: 'Save',
          tag: 'button',
          url: 'https://example.com',
          rawActionFile: 'step_001.png',
          actionFile: 'step_001.png',
          redactions: []
        }
      ]),
      'utf-8'
    );
    fs.writeFileSync(path.join(demoDir, 'GUIDE.md'), '# Demo SOP\n\nStep 1', 'utf-8');
    fs.writeFileSync(path.join(demoDir, 'index.html'), '<html><body>Demo</body></html>', 'utf-8');
    fs.writeFileSync(path.join(demoDir, 'step_001.png'), pngBuf);
    fs.writeFileSync(path.join(tempDir, 'secret.txt'), 'TOP_SECRET', 'utf-8');

    server = createFlowSnapServer({
      rootDir: tempDir,
      dataDir: tempDir,
      searchDirs: [path.join(tempDir, 'recordings')],
      globalConfigFile: path.join(tempDir, 'global-config.json')
    });
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        port = addr.port;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  test('GET /api/status and /api/profiles respond with valid JSON', async () => {
    const statusRes = await fetch(`${baseUrl}/api/status`);
    assert.strictEqual(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.strictEqual(statusJson.status, 'online');
    assert.strictEqual(statusJson.recordingMode, 'idle');

    const profilesRes = await fetch(`${baseUrl}/api/profiles`);
    assert.strictEqual(profilesRes.status, 200);
    const profilesJson = await profilesRes.json();
    assert.ok(Array.isArray(profilesJson.profiles));
    assert.ok(profilesJson.profiles.length > 0);
  });

  test('GET /api/recording/:id returns markdown, markdownContent, and files with ext & size', async () => {
    const res = await fetch(`${baseUrl}/api/recording/demo-sop`);
    assert.strictEqual(res.status, 200);
    const data = await res.json();

    assert.strictEqual(data.markdownContent, '# Demo SOP\n\nStep 1');
    assert.strictEqual(data.markdown, '# Demo SOP\n\nStep 1');
    assert.ok(Array.isArray(data.files) && data.files.length >= 4);

    const mdFile = data.files.find((f) => f.name === 'GUIDE.md');
    assert.ok(mdFile);
    assert.strictEqual(mdFile.ext, '.md');
    assert.strictEqual(typeof mdFile.size, 'number');
    assert.ok(mdFile.size > 0);
  });

  test('rejects path traversal across /recordings, /api/recording, /api/save-markdown, and /api/open-folder', async () => {
    const staticTraversal = await fetch(`${baseUrl}/recordings/..%2F..%2Fsecret.txt`);
    assert.strictEqual(staticTraversal.status, 403);

    const recTraversal = await fetch(`${baseUrl}/api/recording/..%2F..`);
    assert.ok(recTraversal.status === 400 || recTraversal.status === 403);

    const saveTraversal = await fetch(`${baseUrl}/api/save-markdown`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder: '../evil', content: 'pwn' })
    });
    assert.ok(saveTraversal.status === 400 || saveTraversal.status === 403);

    const openTraversal = await fetch(`${baseUrl}/api/open-folder?folder=/etc`);
    assert.strictEqual(openTraversal.status, 403);
  });

  test('CORS allows local/Tauri/extension origins and rejects untrusted external origins', async () => {
    const allowedLocal = await fetch(`${baseUrl}/api/status`, {
      headers: { Origin: 'http://127.0.0.1:5173' }
    });
    assert.strictEqual(allowedLocal.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173');

    const allowedTauri = await fetch(`${baseUrl}/api/status`, {
      headers: { Origin: 'tauri://localhost' }
    });
    assert.strictEqual(allowedTauri.headers.get('access-control-allow-origin'), 'tauri://localhost');

    const allowedExt = await fetch(`${baseUrl}/api/status`, {
      headers: { Origin: 'chrome-extension://abcdefghijklmnop' }
    });
    assert.strictEqual(allowedExt.headers.get('access-control-allow-origin'), 'chrome-extension://abcdefghijklmnop');

    const evilOrigin = await fetch(`${baseUrl}/api/status`, {
      headers: { Origin: 'https://evil.example.com' }
    });
    assert.strictEqual(evilOrigin.headers.get('access-control-allow-origin'), null);
  });

  test('resolveDataDir caches directory without leaving .write_perm_test files', () => {
    const first = resolveDataDir(tempDir);
    const second = resolveDataDir(tempDir);
    assert.strictEqual(first, tempDir);
    assert.strictEqual(second, tempDir);

    const leftover = fs.readdirSync(tempDir).filter((f) => f.startsWith('.write_perm_test_'));
    assert.strictEqual(leftover.length, 0);
  });

  test('handles extension ingest, SSE streaming, Step CRUD, AI enhance, and portable exports', async () => {
    const sseChunks = [];
    const sseReq = http.get(`http://127.0.0.1:${port}/api/events`, (sseRes) => {
      sseRes.on('data', (chunk) => sseChunks.push(chunk.toString('utf-8')));
    });

    await new Promise((r) => setTimeout(r, 60));

    const startRes = await fetch(`${baseUrl}/api/extension/session/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folder: 'ext-flow',
        title: 'Extension Flow SOP',
        url: 'https://demo.odoo.com'
      })
    });
    assert.strictEqual(startRes.status, 200);

    const step1Res = await fetch(`${baseUrl}/api/extension/step`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folder: 'ext-flow',
        type: 'click',
        label: 'Create Invoice',
        tag: 'button',
        url: 'https://demo.odoo.com/invoices',
        coords: { x: 10, y: 12, width: 40, height: 20, clickX: 25, clickY: 22, winW: 120, winH: 80, dpr: 1 },
        actionImageBase64: samplePngDataUri,
        resultImageBase64: samplePngDataUri
      })
    });
    assert.strictEqual(step1Res.status, 201);
    const step1Json = await step1Res.json();
    assert.strictEqual(step1Json.step.source, 'extension');

    const step2Res = await fetch(`${baseUrl}/api/extension/step`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folder: 'ext-flow',
        type: 'click',
        label: 'Save Invoice',
        tag: 'button',
        url: 'https://demo.odoo.com/invoices/1',
        coords: { x: 20, y: 20, width: 30, height: 18, clickX: 30, clickY: 28, winW: 120, winH: 80, dpr: 1 },
        actionImageBase64: samplePngDataUri
      })
    });
    assert.strictEqual(step2Res.status, 201);
    const step2Json = await step2Res.json();

    const stateRes = await fetch(`${baseUrl}/api/extension/session/state`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'paused' })
    });
    assert.strictEqual(stateRes.status, 200);
    assert.strictEqual((await stateRes.json()).session.status, 'paused');

    const stopRes = await fetch(`${baseUrl}/api/extension/session/stop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.strictEqual(stopRes.status, 200);

    const sseJoined = sseChunks.join('');
    assert.match(sseJoined, /event: connected/);
    assert.match(sseJoined, /event: step\.captured/);
    sseReq.destroy();

    const patchRes = await fetch(`${baseUrl}/api/recording/ext-flow/steps/${step1Json.step.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        aiTitle: 'Buat Faktur Baru',
        redactions: [{ x: 0.1, y: 0.1, w: 0.4, h: 0.3, target: 'action', blurRadius: 12 }]
      })
    });
    assert.strictEqual(patchRes.status, 200);
    const patchJson = await patchRes.json();
    assert.strictEqual(patchJson.step.aiTitle, 'Buat Faktur Baru');
    assert.strictEqual(patchJson.step.isRedacted, true);

    const badReorder = await fetch(`${baseUrl}/api/recording/ext-flow/reorder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedStepIds: [step1Json.step.id] })
    });
    assert.strictEqual(badReorder.status, 400);

    const reorderRes = await fetch(`${baseUrl}/api/recording/ext-flow/reorder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedStepIds: [step2Json.step.id, step1Json.step.id] })
    });
    assert.strictEqual(reorderRes.status, 200);
    const reorderJson = await reorderRes.json();
    assert.deepStrictEqual(
      reorderJson.steps.map((s) => s.id),
      [step2Json.step.id, step1Json.step.id]
    );

    const aiRes = await fetch(`${baseUrl}/api/recording/ext-flow/ai-enhance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'gemini', apiKey: '' })
    });
    assert.strictEqual(aiRes.status, 200);

    const htmlExport = await fetch(`${baseUrl}/api/recording/ext-flow/export?format=html-single`);
    assert.strictEqual(htmlExport.status, 200);
    const htmlBody = await htmlExport.text();
    assert.match(htmlBody, /data:image\/webp;base64,/);

    const zipExport = await fetch(`${baseUrl}/api/recording/ext-flow/export?format=zip`);
    assert.strictEqual(zipExport.status, 200);
    const zipBuf = Buffer.from(await zipExport.arrayBuffer());
    assert.strictEqual(zipBuf.readUInt32LE(0), 0x04034b50);

    const mdExport = await fetch(`${baseUrl}/api/recording/ext-flow/export?format=markdown`);
    assert.strictEqual(mdExport.status, 200);
    assert.match(await mdExport.text(), /Extension Flow SOP/);

    const delStepRes = await fetch(`${baseUrl}/api/recording/ext-flow/steps/${step2Json.step.id}`, {
      method: 'DELETE'
    });
    assert.strictEqual(delStepRes.status, 200);
    assert.strictEqual((await delStepRes.json()).steps.length, 1);

    const delRecRes = await fetch(`${baseUrl}/api/recording/ext-flow`, {
      method: 'DELETE'
    });
    assert.strictEqual(delRecRes.status, 200);

    const afterDel = await fetch(`${baseUrl}/api/recording/ext-flow`);
    assert.strictEqual(afterDel.status, 404);
  });

  test('supports Profile CRUD and masked AI settings API', async () => {
    const createRes = await fetch(`${baseUrl}/api/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'staging_odoo', url: 'https://staging.odoo.example.com' })
    });
    assert.strictEqual(createRes.status, 200);
    const createJson = await createRes.json();
    assert.ok(createJson.profiles.some((p) => p.name === 'staging_odoo'));

    const updateAiRes = await fetch(`${baseUrl}/api/settings/ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'openai',
        model: 'gpt-4o-mini',
        apiKey: 'sk-secret-key-12345678'
      })
    });
    assert.strictEqual(updateAiRes.status, 200);
    const aiBody = await updateAiRes.json();
    assert.strictEqual(aiBody.ai.provider, 'openai');
    assert.strictEqual(aiBody.ai.hasApiKey, true);
    assert.ok(!aiBody.ai.apiKeyMasked.includes('secret-key-1234'));

    const delDefault = await fetch(`${baseUrl}/api/profiles/default`, { method: 'DELETE' });
    assert.strictEqual(delDefault.status, 400);

    const delCustom = await fetch(`${baseUrl}/api/profiles/staging_odoo`, { method: 'DELETE' });
    assert.strictEqual(delCustom.status, 200);
  });
});
