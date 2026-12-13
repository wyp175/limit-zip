import fs from 'node:fs';
import path from 'node:path';
import { createExtractorFromData, UnrarError } from 'node-unrar-js';
import type { ArchiveDetails, ArchiveEntry, IntegrityTestResult, WorkspaceArchive } from '../types/archive';
import { detectFileCategory, getBaseName, getParentPath, getTypeLabel, normalizeEntryPath } from '../utils/archiveUtils';
import { isSafeRelativeEntryPath } from './sevenZipParser';

export interface StoredRarMeta {
  id: string;
  name: string;
  fileName: string;
  comment: string;
  createdAt: string;
}

const RAR4_SIGNATURE = Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00]);
const RAR5_SIGNATURE = Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00]);

export function hasRarMagicBytes(buffer: Buffer): boolean {
  if (buffer.length >= RAR5_SIGNATURE.length && buffer.subarray(0, RAR5_SIGNATURE.length).equals(RAR5_SIGNATURE)) {
    return true;
  }
  if (buffer.length >= RAR4_SIGNATURE.length && buffer.subarray(0, RAR4_SIGNATURE.length).equals(RAR4_SIGNATURE)) {
    return true;
  }
  return false;
}

export function isRarArchiveFile(filePath: string, displayName?: string): boolean {
  const lower = (displayName || filePath).toLowerCase();
  if (lower.endsWith('.rar')) return true;
  try {
    const fd = fs.openSync(filePath, 'r');
    try {
      const header = Buffer.alloc(8);
      const bytesRead = fs.readSync(fd, header, 0, 8, 0);
      return hasRarMagicBytes(header.subarray(0, bytesRead));
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

function isRarPasswordError(err: unknown): boolean {
  if (err instanceof UnrarError) {
    return err.reason === 'ERAR_MISSING_PASSWORD' || err.reason === 'ERAR_BAD_PASSWORD';
  }
  const msg = String((err as Error)?.message ?? '');
  return /password/i.test(msg);
}

function formatIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function toArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

function resolveConfinedPath(baseDir: string, relPath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relPath);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('检测到非法解压路径，已自动拦截');
  }
  return resolvedTarget;
}

export async function inspectRarArchive(
  meta: StoredRarMeta,
  filePath: string,
  password?: string
): Promise<ArchiveDetails> {
  const stat = fs.statSync(filePath);
  const data = toArrayBuffer(fs.readFileSync(filePath));

  try {
    const extractor = await createExtractorFromData({ data, password: password || undefined });
    const list = extractor.getFileList();
    const entries: ArchiveEntry[] = [];
    let uncompressedSize = 0;
    let fileCount = 0;
    let folderCount = 0;
    let anyEncrypted = Boolean(list.arcHeader.flags.headerEncrypted);
    let solid = Boolean(list.arcHeader.flags.solid);
    let detectedMethod = 'RAR';

    for (const fh of list.fileHeaders) {
      const normPath = normalizeEntryPath(fh.name);
      if (!normPath || !isSafeRelativeEntryPath(normPath)) continue;

      const isFolder = Boolean(fh.flags.directory);
      const name = getBaseName(normPath);
      if (fh.flags.encrypted) anyEncrypted = true;
      if (fh.flags.solid) solid = true;
      if (fh.method) detectedMethod = `RAR (${fh.method})`;

      if (isFolder) {
        folderCount += 1;
      } else {
        fileCount += 1;
        uncompressedSize += fh.unpSize || 0;
      }

      entries.push({
        path: normPath,
        name,
        parentPath: getParentPath(normPath),
        isFolder,
        size: isFolder ? 0 : fh.unpSize || 0,
        packedSize: isFolder ? 0 : fh.packSize || 0,
        modified: fh.time ? fh.time.replace('T', ' ').slice(0, 19) : formatIsoDate(stat.mtime),
        crc: fh.crc ? (fh.crc >>> 0).toString(16).toUpperCase().padStart(8, '0') : '',
        method: fh.method || 'RAR',
        encrypted: Boolean(fh.flags.encrypted),
        category: detectFileCategory(name, isFolder),
        typeLabel: getTypeLabel(name, isFolder),
      });
    }

    const archive: WorkspaceArchive = {
      id: meta.id,
      name: meta.name,
      format: 'RAR',
      size: stat.size,
      uncompressedSize,
      fileCount,
      folderCount,
      modified: formatIsoDate(stat.mtime),
      encrypted: anyEncrypted,
      solid,
      method: detectedMethod,
      comment: meta.comment || list.arcHeader.comment || '',
    };

    return {
      archive,
      entries,
      headersEncrypted: Boolean(list.arcHeader.flags.headerEncrypted),
      requiresPassword: false,
    };
  } catch (err) {
    if (isRarPasswordError(err)) {
      return {
        archive: {
          id: meta.id,
          name: meta.name,
          format: 'RAR',
          size: stat.size,
          uncompressedSize: 0,
          fileCount: 0,
          folderCount: 0,
          modified: formatIsoDate(stat.mtime),
          encrypted: true,
          solid: false,
          method: 'RAR (加密)',
          comment: meta.comment || '',
        },
        entries: [],
        headersEncrypted: true,
        requiresPassword: true,
      };
    }
    throw new Error('无法解析该 RAR 压缩包，请确认文件完整或密码正确');
  }
}

export async function extractSingleRarEntry(
  filePath: string,
  entryPath: string,
  password?: string
): Promise<{ buffer: Buffer; filename: string }> {
  const targetNorm = normalizeEntryPath(entryPath);
  if (!isSafeRelativeEntryPath(targetNorm)) {
    throw new Error('文件路径不合法');
  }

  const data = toArrayBuffer(fs.readFileSync(filePath));
  try {
    const extractor = await createExtractorFromData({ data, password: password || undefined });
    const extracted = extractor.extract({
      files: (fh) => normalizeEntryPath(fh.name) === targetNorm,
    });

    for (const file of extracted.files) {
      if (file.fileHeader.flags.directory) continue;
      if (!file.extraction) continue;
      if (file.extraction.byteLength > 20 * 1024 * 1024) {
        throw new Error('单个预览文件超过 20 MB 限制，请直接解压下载查看');
      }
      return {
        buffer: Buffer.from(file.extraction),
        filename: getBaseName(targetNorm),
      };
    }
    throw new Error('未在 RAR 压缩包中找到指定文件');
  } catch (err) {
    if (isRarPasswordError(err)) {
      throw new Error('RAR 解压密码错误或缺失，请输入正确密码');
    }
    throw err;
  }
}

export async function extractRarToDirectory(
  filePath: string,
  targetDir: string,
  entryPaths: string[],
  password?: string
): Promise<number> {
  const safeSet = new Set(entryPaths.map(normalizeEntryPath).filter((p) => isSafeRelativeEntryPath(p)));
  const data = toArrayBuffer(fs.readFileSync(filePath));

  try {
    const extractor = await createExtractorFromData({ data, password: password || undefined });
    const extracted = extractor.extract({
      files:
        safeSet.size > 0
          ? (fh) => {
              const norm = normalizeEntryPath(fh.name);
              if (safeSet.has(norm)) return true;
              for (const prefix of safeSet) {
                if (norm.startsWith(`${prefix}/`)) return true;
              }
              return false;
            }
          : undefined,
    });

    let count = 0;
    for (const file of extracted.files) {
      const norm = normalizeEntryPath(file.fileHeader.name);
      if (!norm || !isSafeRelativeEntryPath(norm)) continue;
      const destPath = resolveConfinedPath(targetDir, norm);
      if (file.fileHeader.flags.directory) {
        fs.mkdirSync(destPath, { recursive: true });
      } else if (file.extraction) {
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, Buffer.from(file.extraction));
        count += 1;
      }
    }
    return count;
  } catch (err) {
    if (isRarPasswordError(err)) {
      throw new Error('RAR 密码错误，无法解压');
    }
    throw err;
  }
}

export async function testRarIntegrity(
  meta: StoredRarMeta,
  filePath: string,
  password?: string
): Promise<IntegrityTestResult> {
  const start = Date.now();
  const data = toArrayBuffer(fs.readFileSync(filePath));
  try {
    const extractor = await createExtractorFromData({ data, password: password || undefined });
    const extracted = extractor.extract();
    let testedFiles = 0;
    let testedFolders = 0;
    const lines: string[] = [];

    for (const item of extracted.files) {
      if (item.fileHeader.flags.directory) {
        testedFolders += 1;
      } else {
        testedFiles += 1;
        lines.push(`OK  ${item.fileHeader.name} (${item.fileHeader.unpSize} bytes)`);
      }
    }

    const durationMs = Math.max(1, Date.now() - start);
    return {
      ok: true,
      archiveName: meta.name,
      testedFiles,
      testedFolders,
      durationMs,
      summary: 'RAR4/RAR5 完整性校验通过，所有压缩数据块与校验和均完好无损。',
      rawOutput: `UnRAR WASM Engine Verification\nArchive: ${meta.name}\nFiles: ${testedFiles}, Folders: ${testedFolders}\n\n${lines.join('\n')}\n\nEverything is Ok`,
    };
  } catch (err) {
    const durationMs = Math.max(1, Date.now() - start);
    return {
      ok: false,
      archiveName: meta.name,
      testedFiles: 0,
      testedFolders: 0,
      durationMs,
      summary: isRarPasswordError(err)
        ? '该 RAR 压缩包受密码保护，请输入正确密码后重试。'
        : 'RAR 压缩包校验未通过，部分数据可能损坏。',
      rawOutput: String((err as Error)?.message ?? err),
    };
  }
}
