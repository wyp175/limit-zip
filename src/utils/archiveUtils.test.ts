import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBatchRenameRules,
  buildDirectoryTree,
  computeCompressionRatio,
  computeSavingsPercent,
  detectFileCategory,
  filterArchiveEntries,
  formatBytes,
  getEntriesAtPath,
  sortEntries,
  validateArchiveFilename,
} from './archiveUtils';
import type { ArchiveEntry } from '../types/archive';

const sampleEntries: ArchiveEntry[] = [
  {
    path: 'docs/README.md',
    name: 'README.md',
    parentPath: 'docs',
    isFolder: false,
    size: 4096,
    packedSize: 1024,
    modified: '2026-12-10 09:00:00',
    crc: 'A1B2C3D4',
    method: 'LZMA2',
    encrypted: false,
    category: 'document',
    typeLabel: 'Markdown 文档',
  },
  {
    path: 'images/hero.jpg',
    name: 'hero.jpg',
    parentPath: 'images',
    isFolder: false,
    size: 204800,
    packedSize: 198000,
    modified: '2026-12-11 14:30:00',
    crc: '11223344',
    method: 'LZMA2',
    encrypted: false,
    category: 'image',
    typeLabel: 'JPEG 图像',
  },
  {
    path: 'images/logo.png',
    name: 'logo.png',
    parentPath: 'images',
    isFolder: false,
    size: 51200,
    packedSize: 40960,
    modified: '2026-12-12 18:15:00',
    crc: '55667788',
    method: 'LZMA2',
    encrypted: false,
    category: 'image',
    typeLabel: 'PNG 图像',
  },
  {
    path: 'package.json',
    name: 'package.json',
    parentPath: '',
    isFolder: false,
    size: 1000,
    packedSize: 400,
    modified: '2026-12-09 10:00:00',
    crc: '99AABBCC',
    method: 'LZMA2',
    encrypted: false,
    category: 'code',
    typeLabel: 'JSON 配置',
  },
];

test('formatBytes formats sizes accurately', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1024), '1.00 KB');
  assert.equal(formatBytes(1536 * 1024), '1.50 MB');
});

test('compression ratio and savings calculations handle normal and zero sizes', () => {
  assert.equal(computeCompressionRatio(1000, 250), 25);
  assert.equal(computeSavingsPercent(1000, 250), 75);
  assert.equal(computeCompressionRatio(0, 0), 0);
});

test('detectFileCategory recognizes compound archive extensions and media types', () => {
  assert.equal(detectFileCategory('backup.tar.gz', false), 'archive');
  assert.equal(detectFileCategory('photo.webp', false), 'image');
  assert.equal(detectFileCategory('src/App.tsx', false), 'code');
  assert.equal(detectFileCategory('assets', true), 'folder');
});

test('getEntriesAtPath synthesizes implicit folders and computes subtree sizes', () => {
  const rootEntries = getEntriesAtPath(sampleEntries, '');
  const names = rootEntries.map((e) => e.name).sort();
  assert.deepEqual(names, ['docs', 'images', 'package.json']);

  const imagesFolder = rootEntries.find((e) => e.name === 'images');
  assert.ok(imagesFolder?.isFolder);
  assert.equal(imagesFolder?.size, 204800 + 51200);

  const imageChildren = getEntriesAtPath(sampleEntries, 'images');
  assert.equal(imageChildren.length, 2);
});

test('buildDirectoryTree constructs nested tree with file counts', () => {
  const tree = buildDirectoryTree(sampleEntries, 'demo.7z');
  assert.equal(tree.name, 'demo.7z');
  assert.equal(tree.fileCount, 4);
  assert.equal(tree.children.length, 2);
  assert.equal(tree.children[0].name, 'docs');
  assert.equal(tree.children[1].name, 'images');
  assert.equal(tree.children[1].fileCount, 2);
});

test('filterArchiveEntries searches across nested paths and categories', () => {
  const byQuery = filterArchiveEntries(sampleEntries, 'hero');
  assert.equal(byQuery.length, 1);
  assert.equal(byQuery[0].path, 'images/hero.jpg');

  const byCat = filterArchiveEntries(sampleEntries, '', 'image');
  assert.equal(byCat.length, 2);
});

test('sortEntries keeps folders above files and sorts numerically', () => {
  const rootEntries = getEntriesAtPath(sampleEntries, '');
  const sorted = sortEntries(rootEntries, 'size', 'desc');
  assert.equal(sorted[0].isFolder, true);
  assert.equal(sorted[0].name, 'images');
  assert.equal(sorted[2].isFolder, false);
});

test('applyBatchRenameRules supports prefix, replace, numbering, and conflict detection', () => {
  const renamed = applyBatchRenameRules(sampleEntries.slice(1, 3), {
    prefix: 'release_',
    suffix: '',
    findText: 'hero',
    replaceText: 'banner',
    useNumbering: true,
    startNumber: 1,
    padDigits: 3,
    caseMode: 'lower',
  });
  assert.equal(renamed[0].newName, 'release_banner_001.jpg');
  assert.equal(renamed[1].newName, 'release_logo_002.png');
  assert.equal(renamed[0].conflict, false);
});

test('validateArchiveFilename rejects path traversal and leading hyphens', () => {
  assert.equal(validateArchiveFilename('project_v2').valid, true);
  assert.equal(validateArchiveFilename('').valid, false);
  assert.equal(validateArchiveFilename('../evil').valid, false);
  assert.equal(validateArchiveFilename('-pSecret').valid, false);
});
