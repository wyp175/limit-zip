import { detectFileCategory, getBaseName, getParentPath, getTypeLabel, normalizeEntryPath } from '../utils/archiveUtils';
import type { ArchiveEntry } from '../types/archive';

export interface Parsed7zListing {
  archiveType: string;
  physicalSize: number;
  method: string;
  solid: boolean;
  headersEncrypted: boolean;
  entries: ArchiveEntry[];
}

export function isSafeRelativeEntryPath(rawPath: string): boolean {
  if (!rawPath || rawPath.includes('\0')) return false;
  const normalized = rawPath.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return false;
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) return false;
  for (const seg of segments) {
    if (seg === '.' || seg === '..') return false;
  }
  return true;
}

export function sanitizeArchiveId(id: string): string | null {
  if (!id || !/^[a-zA-Z0-9_-]{4,80}$/.test(id)) return null;
  return id;
}

export function sanitizeUploadFilename(rawName: string): string {
  // Handle possible Latin1-encoded UTF-8 filenames from multipart headers
  let decoded = rawName;
  try {
    if (/[\u0080-\u00ff]/.test(rawName) && !/[\u4e00-\u9fff]/.test(rawName)) {
      const candidate = Buffer.from(rawName, 'latin1').toString('utf8');
      if (!candidate.includes('\ufffd')) {
        decoded = candidate;
      }
    }
  } catch {
    decoded = rawName;
  }
  const base = decoded.replace(/\\/g, '/').split('/').pop() ?? 'file';
  const cleaned = base.replace(/[\0<>:"|?*]/g, '_').replace(/^\.+/, '').replace(/^-+/, '').trim();
  return cleaned || 'untitled_file';
}

/**
 * Parses output from `7za l -slt <archive>`.
 */
export function parse7zTechnicalListing(stdout: string): Parsed7zListing {
  const result: Parsed7zListing = {
    archiveType: '',
    physicalSize: 0,
    method: '',
    solid: false,
    headersEncrypted: false,
    entries: [],
  };

  const marker = '----------';
  const markerIdx = stdout.indexOf(marker);
  const headerPart = markerIdx >= 0 ? stdout.slice(0, markerIdx) : stdout;
  const bodyPart = markerIdx >= 0 ? stdout.slice(markerIdx + marker.length) : '';

  for (const rawLine of headerPart.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('Type = ')) result.archiveType = line.slice(7).trim();
    else if (line.startsWith('Physical Size = ')) result.physicalSize = Number(line.slice(16).trim()) || 0;
    else if (line.startsWith('Method = ')) result.method = line.slice(9).trim();
    else if (line.startsWith('Solid = ')) result.solid = line.slice(8).trim() === '+';
    else if (line.startsWith('Headers Encrypted = ')) result.headersEncrypted = line.slice(20).trim() === '+';
  }

  const blocks = bodyPart
    .split(/\r?\n\r?\n+/)
    .map((b) => b.trim())
    .filter(Boolean);

  for (const block of blocks) {
    const kv: Record<string, string> = {};
    for (const rawLine of block.split(/\r?\n/)) {
      const eqIdx = rawLine.indexOf(' = ');
      if (eqIdx > 0) {
        const key = rawLine.slice(0, eqIdx).trim();
        const val = rawLine.slice(eqIdx + 3).trim();
        kv[key] = val;
      }
    }

    const rawPath = kv['Path'];
    if (!rawPath) continue;
    const normPath = normalizeEntryPath(rawPath);
    if (!normPath || !isSafeRelativeEntryPath(normPath)) continue;

    const folderFlag = kv['Folder'] === '+';
    const attrFlag = (kv['Attributes'] ?? '').toUpperCase().startsWith('D');
    const isFolder = folderFlag || attrFlag;
    const size = Number(kv['Size']) || 0;
    const packedSize = kv['Packed Size'] !== undefined && kv['Packed Size'] !== '' ? Number(kv['Packed Size']) || 0 : size;
    const modified = kv['Modified'] ?? '';
    const crc = kv['CRC'] ?? '';
    const method = kv['Method'] ?? result.method ?? '';
    const encrypted = kv['Encrypted'] === '+';
    const name = getBaseName(normPath);

    result.entries.push({
      path: normPath,
      name,
      parentPath: getParentPath(normPath),
      isFolder,
      size: isFolder ? 0 : size,
      packedSize: isFolder ? 0 : packedSize,
      modified,
      crc,
      method,
      encrypted,
      category: detectFileCategory(name, isFolder),
      typeLabel: getTypeLabel(name, isFolder),
    });
  }

  return result;
}
