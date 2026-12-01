import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import sharp from 'sharp';
import { FrameAnnotator, InvalidPayloadError, validateRedactionBox } from '../src/annotator.mjs';
import {
  ManifestStore,
  InvalidPathError,
  RecordingNotFoundError,
  StepNotFoundError
} from '../src/store.mjs';
import { EventBus } from '../src/events.mjs';

async function createSamplePng(width = 100, height = 80) {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 24, g: 32, b: 48, alpha: 1 }
    }
  })
    .png()
    .toBuffer();
}

describe('FrameAnnotator', () => {
  test('validates normalized redaction bounds and rejects violations', () => {
    const valid = validateRedactionBox({ x: 0.1, y: 0.2, w: 0.5, h: 0.4, blurRadius: 16 });
    assert.strictEqual(valid.target, 'action');
    assert.strictEqual(valid.blurRadius, 16);

    const invalidCases = [
      null,
      { x: -0.01, y: 0.1, w: 0.2, h: 0.2 },
      { x: 0.9, y: 0.1, w: 0.2, h: 0.2 },
      { x: 0.1, y: 0.8, w: 0.2, h: 0.3 },
      { x: 0.1, y: 0.1, w: 0, h: 0.2 },
      { x: 0.1, y: 0.1, w: 0.2, h: -0.2 },
      { x: Number.NaN, y: 0.1, w: 0.2, h: 0.2 }
    ];

    for (const bad of invalidCases) {
      assert.throws(() => validateRedactionBox(bad), InvalidPayloadError);
    }
  });

  test('renders redactions and highlight overlay onto PNG preserving dimensions', async () => {
    const annotator = new FrameAnnotator();
    const raw = await createSamplePng(120, 90);
    const rendered = await annotator.renderFrame(raw, {
      coords: { x: 10, y: 12, width: 40, height: 22, winW: 120, winH: 90 },
      stepNumber: 3,
      redactions: [{ x: 0.5, y: 0.5, w: 0.3, h: 0.3, blurRadius: 12 }]
    });

    const meta = await sharp(rendered).metadata();
    assert.strictEqual(meta.width, 120);
    assert.strictEqual(meta.height, 90);
    assert.notDeepEqual(rendered, raw);
  });
});

describe('ManifestStore', () => {
  let tempDir;
  let store;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flowsnap-store-test-'));
    store = new ManifestStore({ primaryRecDir: path.join(tempDir, 'recordings') });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  test('rejects unsafe recording identifiers and missing recordings', () => {
    for (const badId of ['', '.', '..', '../etc', 'a/b', 'a\\b', 'bad\0id']) {
      assert.throws(() => store.assertValidId(badId), InvalidPathError);
    }
    assert.throws(() => store.readSteps('does-not-exist'), RecordingNotFoundError);
  });

  test('appends, updates, reorders with contiguous reindexing, and deletes steps with orphan cleanup', async () => {
    const png = await createSamplePng(60, 40);
    const recDir = store.ensureRecordingDir('sop-one', { title: 'SOP One', source: 'extension' });

    for (let i = 1; i <= 3; i++) {
      fs.writeFileSync(path.join(recDir, `raw_step_${i}.png`), png);
      fs.writeFileSync(path.join(recDir, `step_${i}.png`), png);
      store.appendStep('sop-one', {
        id: `id_${i}`,
        source: 'extension',
        type: 'click',
        label: `Btn ${i}`,
        url: 'https://app.example.com',
        rawActionFile: `raw_step_${i}.png`,
        actionFile: `step_${i}.png`
      });
    }

    const updated = store.updateStep('sop-one', 'id_2', {
      aiTitle: 'Click Middle Button',
      redactions: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }]
    });
    assert.strictEqual(updated.step.aiTitle, 'Click Middle Button');
    assert.strictEqual(updated.step.isRedacted, true);

    assert.throws(
      () => store.reorderSteps('sop-one', ['id_1', 'id_1', 'id_3']),
      InvalidPayloadError
    );
    assert.throws(
      () => store.reorderSteps('sop-one', ['id_1', 'id_2']),
      InvalidPayloadError
    );

    const reordered = store.reorderSteps('sop-one', ['id_3', 'id_1', 'id_2']);
    assert.deepStrictEqual(
      reordered.steps.map((s) => [s.step, s.id]),
      [[1, 'id_3'], [2, 'id_1'], [3, 'id_2']]
    );

    const afterDelete = store.deleteStep('sop-one', 'id_1');
    assert.deepStrictEqual(
      afterDelete.steps.map((s) => [s.step, s.id]),
      [[1, 'id_3'], [2, 'id_2']]
    );
    assert.strictEqual(fs.existsSync(path.join(recDir, 'step_1.png')), false);
    assert.strictEqual(fs.existsSync(path.join(recDir, 'raw_step_1.png')), false);
    assert.throws(() => store.deleteStep('sop-one', 'missing'), StepNotFoundError);

    store.deleteRecording('sop-one');
    assert.strictEqual(fs.existsSync(recDir), false);
  });
});

describe('EventBus', () => {
  test('isolates failing subscribers and releases SSE listeners on close', () => {
    const bus = new EventBus({ heartbeatMs: 60000 });
    const received = [];

    const unsubGood = bus.subscribe((ev) => received.push(ev.type));
    const unsubBad = bus.subscribe(() => {
      throw new Error('broken listener');
    });

    bus.emit('step.captured', { step: 1 });
    assert.deepStrictEqual(received, ['step.captured']);

    unsubBad();
    unsubBad();
    unsubGood();
    assert.strictEqual(bus.subscriberCount, 0);

    const req = new EventEmitter();
    const res = new EventEmitter();
    const chunks = [];
    res.writableEnded = false;
    res.destroyed = false;
    res.writeHead = () => {};
    res.write = (chunk) => chunks.push(chunk);
    res.end = () => {
      res.writableEnded = true;
    };

    bus.attachSseResponse(req, res, { isRecording: false });
    assert.strictEqual(bus.subscriberCount, 1);
    assert.match(chunks[0], /event: connected/);

    bus.emit('session.state', { status: 'recording' });
    assert.ok(chunks.some((c) => c.includes('event: session.state')));

    req.emit('close');
    assert.strictEqual(bus.subscriberCount, 0);
    bus.closeAll();
  });
});
