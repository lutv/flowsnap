import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { ExporterService, ExportError, buildZipBuffer } from '../src/exporters.mjs';

describe('ExporterService & ZIP Builder', () => {
  let tempDir;

  beforeEach(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flowsnap-export-test-'));
    const pngA = await sharp({
      create: { width: 40, height: 30, channels: 4, background: { r: 20, g: 80, b: 160, alpha: 1 } }
    })
      .png()
      .toBuffer();
    const pngB = await sharp({
      create: { width: 40, height: 30, channels: 4, background: { r: 16, g: 140, b: 90, alpha: 1 } }
    })
      .png()
      .toBuffer();

    fs.writeFileSync(path.join(tempDir, 'step_001_01_action_login.png'), pngA);
    fs.writeFileSync(path.join(tempDir, 'step_001_02_result_login.png'), pngB);
    fs.writeFileSync(
      path.join(tempDir, 'steps.json'),
      JSON.stringify([
        {
          id: 'st_1',
          step: 1,
          source: 'extension',
          type: 'click',
          label: 'Login',
          tag: 'button',
          url: 'https://example.com/login',
          actionFile: 'step_001_01_action_login.png',
          resultFile: 'step_001_02_result_login.png',
          aiTitle: 'Masuk ke Akun',
          aiDescription: 'Klik tombol Login untuk masuk.',
          aiValidation: 'Dashboard tampil.'
        }
      ]),
      'utf-8'
    );
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  test('exportSingleHtml embeds local screenshots as data URIs with zero external step_* src links', async () => {
    const exporter = new ExporterService();
    const htmlBuf = await exporter.exportSingleHtml(tempDir, { title: 'Login SOP' });
    const html = htmlBuf.toString('utf-8');

    assert.match(html, /<title>Login SOP<\/title>/);
    assert.match(html, /Validasi:/);
    assert.match(html, /data:image\/webp;base64,/);
    assert.doesNotMatch(html, /src="step_/);
  });

  test('exportZip produces a valid ZIP archive containing Markdown, HTML, JSON, and images', async () => {
    const exporter = new ExporterService();
    const zipBuf = await exporter.exportZip(tempDir, { title: 'Zip SOP' });

    assert.strictEqual(zipBuf.readUInt32LE(0), 0x04034b50);

    const zipPath = path.join(tempDir, 'bundle.zip');
    fs.writeFileSync(zipPath, zipBuf);

    const namesJson = execFileSync(
      'python3',
      ['-c', 'import zipfile, json, sys; z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps(sorted(z.namelist())))', zipPath],
      { encoding: 'utf-8' }
    );
    const names = JSON.parse(namesJson);
    assert.deepStrictEqual(names, [
      'GUIDE.md',
      'index.html',
      'step_001_01_action_login.png',
      'step_001_02_result_login.png',
      'steps.json'
    ]);
  });

  test('buildZipBuffer handles zero-byte and compressible entries cleanly', () => {
    const buf = buildZipBuffer([
      { name: 'empty.txt', data: Buffer.alloc(0) },
      { name: 'repeat.txt', data: Buffer.from('flowsnap '.repeat(40), 'utf-8') }
    ]);
    assert.strictEqual(buf.readUInt32LE(0), 0x04034b50);
  });

  test('exportMarkdown returns generated Markdown guide', () => {
    const exporter = new ExporterService();
    const md = exporter.exportMarkdown(tempDir, { title: 'MD SOP' }).toString('utf-8');
    assert.match(md, /^# MD SOP/);
    assert.match(md, /Masuk ke Akun/);
  });

  test('exportPdf closes browser in finally and surfaces ExportError when Playwright is missing', async () => {
    let closed = false;
    let capturedHtml = '';
    const fakePlaywright = {
      chromium: {
        launch: async () => ({
          newPage: async () => ({
            setContent: async (html) => {
              capturedHtml = html;
            },
            pdf: async () => Buffer.from('%PDF-1.4\n')
          }),
          close: async () => {
            closed = true;
          }
        })
      }
    };

    const exporter = new ExporterService({ playwrightLoader: async () => fakePlaywright });
    const pdf = await exporter.exportPdf(tempDir, { title: 'PDF SOP' });
    assert.strictEqual(closed, true);
    assert.match(capturedHtml, /data:image\/webp;base64,/);
    assert.match(pdf.toString('utf-8'), /^%PDF-1\.4/);

    let closedOnFail = false;
    const failingPlaywright = {
      chromium: {
        launch: async () => ({
          newPage: async () => ({
            setContent: async () => {},
            pdf: async () => {
              throw new Error('render crashed');
            }
          }),
          close: async () => {
            closedOnFail = true;
          }
        })
      }
    };

    const failingExporter = new ExporterService({ playwrightLoader: async () => failingPlaywright });
    await assert.rejects(() => failingExporter.exportPdf(tempDir), ExportError);
    assert.strictEqual(closedOnFail, true);

    const missingExporter = new ExporterService({
      playwrightLoader: async () => {
        throw new Error('Cannot find package playwright');
      }
    });
    await assert.rejects(() => missingExporter.exportPdf(tempDir), ExportError);
  });
});
