import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

test('manifest.json is valid MV3 and all referenced files exist', () => {
  const manifestPath = path.join(ROOT, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, 'VoiceNav');
  assert.ok(manifest.background?.service_worker);
  assert.ok(manifest.side_panel?.default_path);
  assert.ok(Array.isArray(manifest.content_scripts) && manifest.content_scripts.length > 0);

  const filesToCheck = [
    manifest.background.service_worker,
    manifest.side_panel.default_path,
    ...Object.values(manifest.icons || {}),
    ...manifest.content_scripts.flatMap((cs) => cs.js || [])
  ];

  for (const rel of filesToCheck) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing referenced file: ${rel}`);
  }
});
