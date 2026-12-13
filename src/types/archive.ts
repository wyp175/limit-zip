export type ArchiveFormat = '7z' | 'zip' | 'tar' | 'tar.gz' | 'tar.bz2' | 'tar.xz';

export type CompressionMethod = 'LZMA2' | 'LZMA' | 'PPMd' | 'BZip2' | 'Deflate' | 'Copy';

export type FileCategory =
  | 'folder'
  | 'archive'
  | 'image'
  | 'code'
  | 'document'
  | 'audio'
  | 'video'
  | 'other';

export interface WorkspaceArchive {
  id: string;
  name: string;
  format: string;
  size: number;
  uncompressedSize: number;
  fileCount: number;
  folderCount: number;
  modified: string;
  encrypted: boolean;
  solid: boolean;
  method: string;
  comment: string;
}

export interface ArchiveEntry {
  path: string;
  name: string;
  parentPath: string;
  isFolder: boolean;
  size: number;
  packedSize: number;
  modified: string;
  crc: string;
  method: string;
  encrypted: boolean;
  category: FileCategory;
  typeLabel: string;
}

export interface ArchiveDetails {
  archive: WorkspaceArchive;
  entries: ArchiveEntry[];
  headersEncrypted?: boolean;
  requiresPassword?: boolean;
}

export interface DirectoryTreeNode {
  path: string;
  name: string;
  children: DirectoryTreeNode[];
  fileCount: number;
}

export interface IntegrityTestResult {
  ok: boolean;
  archiveName: string;
  testedFiles: number;
  testedFolders: number;
  durationMs: number;
  summary: string;
  rawOutput: string;
}

export interface HashResult {
  targetName: string;
  size: number;
  md5: string;
  sha1: string;
  sha256: string;
  crc32: string;
}

export interface CompressOptions {
  archiveName: string;
  format: ArchiveFormat;
  method: CompressionMethod;
  level: number; // 0..9
  solid: boolean;
  password: string;
  encryptHeaders: boolean;
  comment: string;
}

export interface BatchRenameRule {
  prefix: string;
  suffix: string;
  findText: string;
  replaceText: string;
  useNumbering: boolean;
  startNumber: number;
  padDigits: number;
  caseMode: 'keep' | 'lower' | 'upper';
}

export interface BatchRenamePreviewItem {
  originalPath: string;
  originalName: string;
  newName: string;
  newPath: string;
  changed: boolean;
  conflict: boolean;
}

export type SortField = 'name' | 'size' | 'packedSize' | 'ratio' | 'typeLabel' | 'modified';
export type SortDirection = 'asc' | 'desc';
export type AppViewMode = 'classic' | 'light';
export type ToolboxTab = 'convert' | 'image' | 'hash' | 'rename' | 'security' | 'build-exe';
