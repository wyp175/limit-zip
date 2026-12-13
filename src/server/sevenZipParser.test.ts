import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeRelativeEntryPath,
  parse7zTechnicalListing,
  sanitizeArchiveId,
  sanitizeUploadFilename,
} from './sevenZipParser';

const SAMPLE_7Z_OUTPUT = `
7-Zip (a) [64] 16.02 : Copyright (c) 1999-2016 Igor Pavlov

Listing archive: /tmp/demo.7z

--
Path = /tmp/demo.7z
Type = 7z
Physical Size = 18240
Headers Size = 312
Method = LZMA2:12
Solid = +
Blocks = 1

----------
Path = docs
Folder = +
Size = 0
Packed Size = 0
Modified = 2026-12-10 09:00:00
Attributes = D

Path = docs/guide.md
Folder = -
Size = 2048
Packed Size = 620
Modified = 2026-12-10 09:05:12
CRC = 89ABCDEF
Encrypted = -
Method = LZMA2:12

Path = ../evil.sh
Folder = -
Size = 100
Packed Size = 50
`;

test('parse7zTechnicalListing parses metadata, entries, and filters unsafe traversal paths', () => {
  const parsed = parse7zTechnicalListing(SAMPLE_7Z_OUTPUT);
  assert.equal(parsed.archiveType, '7z');
  assert.equal(parsed.physicalSize, 18240);
  assert.equal(parsed.solid, true);
  assert.equal(parsed.method, 'LZMA2:12');
  assert.equal(parsed.entries.length, 2);
  assert.equal(parsed.entries[0].isFolder, true);
  assert.equal(parsed.entries[1].path, 'docs/guide.md');
  assert.equal(parsed.entries[1].size, 2048);
  assert.equal(parsed.entries[1].packedSize, 620);
  assert.equal(parsed.entries[1].crc, '89ABCDEF');
});

test('isSafeRelativeEntryPath blocks traversal, absolute paths, and null bytes', () => {
  assert.equal(isSafeRelativeEntryPath('images/photo.jpg'), true);
  assert.equal(isSafeRelativeEntryPath('../secret.txt'), false);
  assert.equal(isSafeRelativeEntryPath('/etc/passwd'), false);
  assert.equal(isSafeRelativeEntryPath('C:\\Windows\\win.ini'), false);
  assert.equal(isSafeRelativeEntryPath('a/b\0c.txt'), false);
});

test('sanitizeArchiveId and sanitizeUploadFilename strip dangerous characters', () => {
  assert.equal(sanitizeArchiveId('arc_123456'), 'arc_123456');
  assert.equal(sanitizeArchiveId('../bad'), null);
  assert.equal(sanitizeUploadFilename('-pFlag.txt'), 'pFlag.txt');
  assert.equal(sanitizeUploadFilename('folder/report:2026.zip'), 'report_2026.zip');
});
