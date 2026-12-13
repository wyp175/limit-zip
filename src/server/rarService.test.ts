import test from 'node:test';
import assert from 'node:assert/strict';
import { hasRarMagicBytes } from './rarService';

test('hasRarMagicBytes accurately detects RAR4 and RAR5 signatures and rejects ZIP', () => {
  const rar4 = Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00, 0xaa]);
  const rar5 = Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00, 0xbb]);
  const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);

  assert.equal(hasRarMagicBytes(rar4), true);
  assert.equal(hasRarMagicBytes(rar5), true);
  assert.equal(hasRarMagicBytes(zip), false);
});
