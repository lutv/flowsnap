import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isRestrictedUrl,
  sanitizeFolderSlug,
  translateFrameRectToTop,
  isSensitiveFieldMeta
} from '../extension/shared.js';

const EXT_DIR = path.resolve(process.cwd(), 'extension');

describe('MV3 Browser Extension Contract & Helpers', () => {
  test('manifest.json declares valid MV3 permissions, scripts, and existing assets', () => {
    const manifestPath = path.join(EXT_DIR, 'manifest.json');
    assert.ok(fs.existsSync(manifestPath));
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

    assert.strictEqual(manifest.manifest_version, 3);
    assert.ok(manifest.permissions.includes('activeTab'));
    assert.ok(manifest.permissions.includes('tabs'));
    assert.ok(manifest.permissions.includes('scripting'));
    assert.ok(manifest.permissions.includes('storage'));
    assert.ok(manifest.host_permissions.includes('http://127.0.0.1:3456/*'));

    assert.ok(fs.existsSync(path.join(EXT_DIR, manifest.background.service_worker)));
    assert.ok(fs.existsSync(path.join(EXT_DIR, manifest.action.default_popup)));

    for (const cs of manifest.content_scripts) {
      assert.strictEqual(cs.all_frames, true);
      for (const jsFile of cs.js) {
        assert.ok(fs.existsSync(path.join(EXT_DIR, jsFile)));
      }
    }

    for (const iconPath of Object.values(manifest.icons)) {
      assert.ok(fs.existsSync(path.join(EXT_DIR, iconPath)));
    }
  });

  test('isRestrictedUrl blocks browser internal pages and allows http/https', () => {
    assert.strictEqual(isRestrictedUrl('https://demo.odoo.com/web'), false);
    assert.strictEqual(isRestrictedUrl('http://127.0.0.1:3000/app'), false);

    for (const blocked of [
      '',
      null,
      'chrome://settings',
      'chrome-extension://abc/popup.html',
      'edge://extensions',
      'about:blank',
      'devtools://devtools/bundled/inspector.html',
      'https://chromewebstore.google.com/detail/xyz'
    ]) {
      assert.strictEqual(isRestrictedUrl(blocked), true);
    }
  });

  test('sanitizeFolderSlug produces safe filesystem slugs', () => {
    assert.strictEqual(sanitizeFolderSlug('SOP Invoice #1'), 'sop-invoice-1');
    assert.strictEqual(sanitizeFolderSlug('../../../etc/passwd'), 'etc-passwd');
    assert.match(sanitizeFolderSlug('...'), /^sop-\d+$/);
  });

  test('translateFrameRectToTop shifts nested iframe coordinates cleanly', () => {
    const shifted = translateFrameRectToTop(
      { x: 10, y: 20, width: 80, height: 30, clickX: 40, clickY: 35, winW: 400, winH: 300, dpr: 1 },
      [{ left: 100, top: 50 }, { left: 25, top: 15 }],
      { winW: 1440, winH: 900, dpr: 2 }
    );
    assert.deepStrictEqual(shifted, {
      x: 135,
      y: 85,
      width: 80,
      height: 30,
      clickX: 165,
      clickY: 100,
      winW: 1440,
      winH: 900,
      dpr: 2
    });
  });

  test('isSensitiveFieldMeta detects passwords, tokens, and custom redaction markers', () => {
    assert.strictEqual(isSensitiveFieldMeta({ type: 'password' }), true);
    assert.strictEqual(isSensitiveFieldMeta({ autocomplete: 'cc-number' }), true);
    assert.strictEqual(isSensitiveFieldMeta({ name: 'api_key' }), true);
    assert.strictEqual(isSensitiveFieldMeta({ hasRedactAttr: true }), true);
    assert.strictEqual(isSensitiveFieldMeta({ type: 'text', name: 'customer_name' }), false);
  });
});
