import type {
  ArchiveEntry,
  BatchRenamePreviewItem,
  BatchRenameRule,
  DirectoryTreeNode,
  FileCategory,
  SortDirection,
  SortField,
} from '../types/archive';

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'ico', 'avif']);
const ARCHIVE_EXTS = new Set([
  '7z',
  'zip',
  'rar',
  'tar',
  'gz',
  'tgz',
  'bz2',
  'tbz2',
  'xz',
  'txz',
  'iso',
  'cab',
  'wim',
  'jar',
  'apk',
  'zst',
]);
const CODE_EXTS = new Set([
  'ts',
  'tsx',
  'js',
  'jsx',
  'json',
  'html',
  'css',
  'scss',
  'py',
  'go',
  'rs',
  'java',
  'c',
  'cpp',
  'h',
  'sh',
  'yaml',
  'yml',
  'toml',
  'xml',
  'sql',
  'env',
  'ini',
  'conf',
]);
const DOC_EXTS = new Set(['md', 'txt', 'csv', 'log', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'rtf']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a']);
const VIDEO_EXTS = new Set(['mp4', 'mkv', 'mov', 'avi', 'webm', 'flv']);

export function getExtension(filename: string): string {
  const base = filename.split('/').pop() ?? filename;
  const lower = base.toLowerCase();
  if (lower.endsWith('.tar.gz')) return 'tar.gz';
  if (lower.endsWith('.tar.bz2')) return 'tar.bz2';
  if (lower.endsWith('.tar.xz')) return 'tar.xz';
  const dotIndex = lower.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === lower.length - 1) return '';
  return lower.slice(dotIndex + 1);
}

export function detectFileCategory(filename: string, isFolder: boolean): FileCategory {
  if (isFolder) return 'folder';
  const ext = getExtension(filename);
  if (ext === 'tar.gz' || ext === 'tar.bz2' || ext === 'tar.xz' || ARCHIVE_EXTS.has(ext)) {
    return 'archive';
  }
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (CODE_EXTS.has(ext)) return 'code';
  if (DOC_EXTS.has(ext)) return 'document';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (VIDEO_EXTS.has(ext)) return 'video';
  return 'other';
}

export function getTypeLabel(filename: string, isFolder: boolean): string {
  if (isFolder) return '文件夹';
  const ext = getExtension(filename);
  if (!ext) return '文件';
  const map: Record<string, string> = {
    '7z': '7Z 压缩包',
    zip: 'ZIP 压缩包',
    rar: 'RAR 压缩包',
    tar: 'TAR 归档',
    'tar.gz': 'TAR.GZ 压缩包',
    'tar.bz2': 'TAR.BZ2 压缩包',
    'tar.xz': 'TAR.XZ 压缩包',
    gz: 'GZIP 压缩文件',
    bz2: 'BZIP2 压缩文件',
    xz: 'XZ 压缩文件',
    iso: 'ISO 光盘镜像',
    jpg: 'JPEG 图像',
    jpeg: 'JPEG 图像',
    png: 'PNG 图像',
    webp: 'WebP 图像',
    gif: 'GIF 动图',
    svg: 'SVG 矢量图',
    md: 'Markdown 文档',
    txt: '文本文档',
    json: 'JSON 配置',
    ts: 'TypeScript 源码',
    tsx: 'React TSX 组件',
    js: 'JavaScript 脚本',
    css: 'CSS 样式表',
    html: 'HTML 网页',
    csv: 'CSV 表格数据',
    pdf: 'PDF 文档',
    yaml: 'YAML 配置',
    yml: 'YAML 配置',
    sh: 'Shell 脚本',
    log: '日志文件',
  };
  return map[ext] ?? `${ext.toUpperCase()} 文件`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / 1024 ** exp;
  if (exp === 0) return `${Math.round(val)} B`;
  return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[exp]}`;
}

/**
 * Returns compression ratio as packed/original percentage (e.g. 42.5 means packed is 42.5% of original).
 * Also provides savings percentage helper.
 */
export function computeCompressionRatio(originalSize: number, packedSize: number): number {
  if (originalSize <= 0) return 0;
  const ratio = (packedSize / originalSize) * 100;
  return Math.max(0, Math.min(999, Math.round(ratio * 10) / 10));
}

export function computeSavingsPercent(originalSize: number, packedSize: number): number {
  if (originalSize <= 0) return 0;
  const saved = ((originalSize - packedSize) / originalSize) * 100;
  return Math.round(saved * 10) / 10;
}

export function normalizeEntryPath(rawPath: string): string {
  return rawPath
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '');
}

export function getParentPath(entryPath: string): string {
  const normalized = normalizeEntryPath(entryPath);
  const lastSlash = normalized.lastIndexOf('/');
  return lastSlash === -1 ? '' : normalized.slice(0, lastSlash);
}

export function getBaseName(entryPath: string): string {
  const normalized = normalizeEntryPath(entryPath);
  const lastSlash = normalized.lastIndexOf('/');
  return lastSlash === -1 ? normalized : normalized.slice(lastSlash + 1);
}

/**
 * Synthesizes missing implicit parent folders from flat archive paths and returns
 * direct children of `currentPath`.
 */
export function getEntriesAtPath(entries: ArchiveEntry[], currentPath: string): ArchiveEntry[] {
  const normCurrent = normalizeEntryPath(currentPath);
  const directFolders = new Map<string, ArchiveEntry>();
  const directFiles: ArchiveEntry[] = [];

  for (const entry of entries) {
    const normPath = normalizeEntryPath(entry.path);
    if (!normPath) continue;

    let relative = '';
    if (normCurrent === '') {
      relative = normPath;
    } else if (normPath.startsWith(`${normCurrent}/`)) {
      relative = normPath.slice(normCurrent.length + 1);
    } else {
      continue;
    }

    if (!relative) continue;
    const slashIdx = relative.indexOf('/');
    if (slashIdx === -1) {
      if (entry.isFolder) {
        directFolders.set(normPath, {
          ...entry,
          path: normPath,
          name: relative,
          parentPath: normCurrent,
        });
      } else {
        directFiles.push({
          ...entry,
          path: normPath,
          name: relative,
          parentPath: normCurrent,
        });
      }
    } else {
      const folderName = relative.slice(0, slashIdx);
      const folderPath = normCurrent ? `${normCurrent}/${folderName}` : folderName;
      if (!directFolders.has(folderPath)) {
        directFolders.set(folderPath, {
          path: folderPath,
          name: folderName,
          parentPath: normCurrent,
          isFolder: true,
          size: 0,
          packedSize: 0,
          modified: entry.modified,
          crc: '',
          method: '',
          encrypted: entry.encrypted,
          category: 'folder',
          typeLabel: '文件夹',
        });
      }
    }
  }

  // Accumulate folder sizes from descendants for informative display
  for (const [folderPath, folderEntry] of directFolders.entries()) {
    let totalSize = 0;
    let totalPacked = 0;
    const prefix = `${folderPath}/`;
    for (const entry of entries) {
      const p = normalizeEntryPath(entry.path);
      if (!entry.isFolder && p.startsWith(prefix)) {
        totalSize += entry.size;
        totalPacked += entry.packedSize;
      }
    }
    folderEntry.size = totalSize;
    folderEntry.packedSize = totalPacked;
  }

  return [...directFolders.values(), ...directFiles];
}

export function buildDirectoryTree(entries: ArchiveEntry[], rootLabel: string): DirectoryTreeNode {
  const root: DirectoryTreeNode = {
    path: '',
    name: rootLabel,
    children: [],
    fileCount: 0,
  };

  const nodeMap = new Map<string, DirectoryTreeNode>([['', root]]);

  const ensureFolder = (folderPath: string): DirectoryTreeNode => {
    const norm = normalizeEntryPath(folderPath);
    const existing = nodeMap.get(norm);
    if (existing) return existing;

    const parentPath = getParentPath(norm);
    const parentNode = ensureFolder(parentPath);
    const node: DirectoryTreeNode = {
      path: norm,
      name: getBaseName(norm),
      children: [],
      fileCount: 0,
    };
    parentNode.children.push(node);
    nodeMap.set(norm, node);
    return node;
  };

  for (const entry of entries) {
    const norm = normalizeEntryPath(entry.path);
    if (!norm) continue;
    if (entry.isFolder) {
      ensureFolder(norm);
    } else {
      const parent = ensureFolder(getParentPath(norm));
      parent.fileCount += 1;
      if (parent !== root) {
        root.fileCount += 1;
      }
    }
  }

  const sortChildren = (node: DirectoryTreeNode) => {
    node.children.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    for (const child of node.children) {
      sortChildren(child);
    }
  };
  sortChildren(root);

  return root;
}

export function filterArchiveEntries(
  entries: ArchiveEntry[],
  query: string,
  categoryFilter: FileCategory | 'all' = 'all'
): ArchiveEntry[] {
  const trimmed = query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (categoryFilter !== 'all' && entry.category !== categoryFilter) {
      return false;
    }
    if (!trimmed) return true;
    return (
      entry.name.toLowerCase().includes(trimmed) ||
      entry.path.toLowerCase().includes(trimmed) ||
      entry.typeLabel.toLowerCase().includes(trimmed)
    );
  });
}

export function sortEntries(
  entries: ArchiveEntry[],
  field: SortField,
  direction: SortDirection
): ArchiveEntry[] {
  const dir = direction === 'asc' ? 1 : -1;
  return [...entries].sort((a, b) => {
    // Folders always stay on top like HaoZip / Windows Explorer
    if (a.isFolder !== b.isFolder) {
      return a.isFolder ? -1 : 1;
    }
    switch (field) {
      case 'name':
        return a.name.localeCompare(b.name, 'zh-CN') * dir;
      case 'size':
        return (a.size - b.size) * dir;
      case 'packedSize':
        return (a.packedSize - b.packedSize) * dir;
      case 'ratio': {
        const ra = computeCompressionRatio(a.size, a.packedSize);
        const rb = computeCompressionRatio(b.size, b.packedSize);
        return (ra - rb) * dir;
      }
      case 'typeLabel':
        return a.typeLabel.localeCompare(b.typeLabel, 'zh-CN') * dir;
      case 'modified':
        return a.modified.localeCompare(b.modified) * dir;
      default:
        return 0;
    }
  });
}

export function applyBatchRenameRules(
  entries: ArchiveEntry[],
  rule: BatchRenameRule
): BatchRenamePreviewItem[] {
  const fileEntries = entries.filter((e) => !e.isFolder);
  const seenTargets = new Map<string, number>();

  const draft = fileEntries.map((entry, idx) => {
    const ext = getExtension(entry.name);
    const hasExt = ext.length > 0 && entry.name.toLowerCase().endsWith(`.${ext}`);
    const stem = hasExt ? entry.name.slice(0, -(ext.length + 1)) : entry.name;

    let nextStem = stem;
    if (rule.findText) {
      nextStem = nextStem.split(rule.findText).join(rule.replaceText);
    }

    if (rule.caseMode === 'lower') {
      nextStem = nextStem.toLowerCase();
    } else if (rule.caseMode === 'upper') {
      nextStem = nextStem.toUpperCase();
    }

    const seq = rule.useNumbering
      ? String(rule.startNumber + idx).padStart(Math.max(1, Math.min(6, rule.padDigits)), '0')
      : '';

    const combinedStem = `${rule.prefix}${nextStem}${rule.suffix}${seq ? `_${seq}` : ''}`.trim();
    const safeStem = combinedStem.replace(/[\\/:*?"<>|]/g, '_') || stem;
    const newName = hasExt ? `${safeStem}.${ext}` : safeStem;
    const parent = getParentPath(entry.path);
    const newPath = parent ? `${parent}/${newName}` : newName;

    const key = newPath.toLowerCase();
    seenTargets.set(key, (seenTargets.get(key) ?? 0) + 1);

    return {
      originalPath: entry.path,
      originalName: entry.name,
      newName,
      newPath,
      changed: newPath !== entry.path,
      conflict: false,
    };
  });

  return draft.map((item) => ({
    ...item,
    conflict: (seenTargets.get(item.newPath.toLowerCase()) ?? 0) > 1,
  }));
}

export function validateArchiveFilename(name: string): { valid: boolean; error?: string } {
  const trimmed = name.trim();
  if (!trimmed) {
    return { valid: false, error: '请输入压缩包名称' };
  }
  if (trimmed.length > 120) {
    return { valid: false, error: '压缩包名称不能超过 120 个字符' };
  }
  if (/[\\/:*?"<>|\0]/.test(trimmed) || trimmed.includes('..') || trimmed.startsWith('-')) {
    return { valid: false, error: '名称不能包含非法路径符号或以 "-" 开头' };
  }
  return { valid: true };
}

export function isPreviewableText(filename: string): boolean {
  const ext = getExtension(filename);
  return CODE_EXTS.has(ext) || ['md', 'txt', 'csv', 'log'].includes(ext);
}

export function isPreviewableImage(filename: string): boolean {
  const ext = getExtension(filename);
  return IMAGE_EXTS.has(ext);
}
