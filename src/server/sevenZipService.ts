import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import sevenBin from '7zip-bin';
import type {
  ArchiveDetails,
  ArchiveFormat,
  CompressionMethod,
  CompressOptions,
  HashResult,
  IntegrityTestResult,
  WorkspaceArchive,
} from '../types/archive';
import { normalizeEntryPath, validateArchiveFilename } from '../utils/archiveUtils';
import {
  isSafeRelativeEntryPath,
  parse7zTechnicalListing,
  sanitizeArchiveId,
  sanitizeUploadFilename,
} from './sevenZipParser';
import {
  extractRarToDirectory,
  extractSingleRarEntry,
  inspectRarArchive,
  isRarArchiveFile,
  testRarIntegrity,
} from './rarService';

const execFileAsync = promisify(execFile);

const WORKSPACE_ROOT = path.resolve(os.tmpdir(), 'jiya-7zip-workspace');
const ARCHIVES_DIR = path.join(WORKSPACE_ROOT, 'archives');
const META_FILE = path.join(WORKSPACE_ROOT, 'metadata.json');
const TEMP_DIR = path.join(WORKSPACE_ROOT, 'tmp');

const ALLOWED_FORMATS = new Set<ArchiveFormat>(['7z', 'zip', 'tar', 'tar.gz', 'tar.bz2', 'tar.xz']);
const ALLOWED_METHODS = new Set<CompressionMethod>(['LZMA2', 'LZMA', 'PPMd', 'BZip2', 'Deflate', 'Copy']);

interface StoredArchiveMeta {
  id: string;
  name: string;
  fileName: string;
  comment: string;
  createdAt: string;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function computeCrc32Hex(buffer: Buffer): string {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = CRC32_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

function get7zaPath(): string {
  const binPath = sevenBin.path7za;
  try {
    fs.chmodSync(binPath, 0o755);
  } catch {
    // Ignore if already executable or read-only fs
  }
  return binPath;
}

function ensureWorkspaceDirs(): void {
  fs.mkdirSync(ARCHIVES_DIR, { recursive: true });
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

function readMetaStore(): Record<string, StoredArchiveMeta> {
  ensureWorkspaceDirs();
  if (!fs.existsSync(META_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(META_FILE, 'utf8')) as Record<string, StoredArchiveMeta>;
  } catch {
    return {};
  }
}

function writeMetaStore(store: Record<string, StoredArchiveMeta>): void {
  ensureWorkspaceDirs();
  fs.writeFileSync(META_FILE, JSON.stringify(store, null, 2), 'utf8');
}

function resolveInside(baseDir: string, ...segments: string[]): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('非法路径访问被拦截');
  }
  return resolvedTarget;
}

function createJobTempDir(prefix: string): string {
  ensureWorkspaceDirs();
  const dir = path.join(TEMP_DIR, `${prefix}_${crypto.randomBytes(6).toString('hex')}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function cleanupDir(dirPath: string): void {
  try {
    if (dirPath.startsWith(TEMP_DIR + path.sep)) {
      fs.rmSync(dirPath, { recursive: true, force: true });
    }
  } catch {
    // Best-effort cleanup
  }
}

async function run7za(args: string[], cwd?: string): Promise<{ stdout: string; stderr: string }> {
  const binPath = get7zaPath();
  return execFileAsync(binPath, args, {
    cwd,
    shell: false,
    timeout: 30000,
    maxBuffer: 20 * 1024 * 1024,
  });
}

function formatDateIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function getArchiveDiskPath(id: string): { meta: StoredArchiveMeta; filePath: string } {
  const safeId = sanitizeArchiveId(id);
  if (!safeId) throw new Error('无效的压缩包编号');
  const store = readMetaStore();
  const meta = store[safeId];
  if (!meta) throw new Error('未找到指定的压缩包');
  const filePath = resolveInside(ARCHIVES_DIR, meta.fileName);
  if (!fs.existsSync(filePath)) throw new Error('压缩包文件不存在');
  return { meta, filePath };
}

function detectFormatFromName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) return 'TAR.GZ';
  if (lower.endsWith('.tar.bz2') || lower.endsWith('.tbz2')) return 'TAR.BZ2';
  if (lower.endsWith('.tar.xz') || lower.endsWith('.txz')) return 'TAR.XZ';
  const ext = lower.split('.').pop() ?? 'BIN';
  return ext.toUpperCase();
}

function buildArchiveSummaryFromListing(
  meta: StoredArchiveMeta,
  filePath: string,
  parsed: ReturnType<typeof parse7zTechnicalListing>,
  headersEncrypted = false
): WorkspaceArchive {
  const stat = fs.statSync(filePath);
  let uncompressedSize = 0;
  let fileCount = 0;
  let folderCount = 0;
  let anyEncrypted = headersEncrypted;

  for (const entry of parsed.entries) {
    if (entry.isFolder) {
      folderCount += 1;
    } else {
      fileCount += 1;
      uncompressedSize += entry.size;
    }
    if (entry.encrypted) anyEncrypted = true;
  }

  return {
    id: meta.id,
    name: meta.name,
    format: parsed.archiveType ? parsed.archiveType.toUpperCase() : detectFormatFromName(meta.name),
    size: stat.size,
    uncompressedSize,
    fileCount,
    folderCount,
    modified: formatDateIso(stat.mtime),
    encrypted: anyEncrypted,
    solid: parsed.solid,
    method: parsed.method || (detectFormatFromName(meta.name) === 'ZIP' ? 'Deflate' : 'LZMA2'),
    comment: meta.comment || '',
  };
}

function isPasswordError(err: unknown): boolean {
  const text = `${(err as { stderr?: string })?.stderr ?? ''} ${(err as { stdout?: string })?.stdout ?? ''} ${(err as Error)?.message ?? ''}`;
  return /wrong password|can not open encrypted archive|password|data error in encrypted/i.test(text);
}

/**
 * Packs a directory using 7za with full 7-Zip algorithm/level/solid/AES-256 support.
 */
async function packDirectoryToArchive(
  sourceDir: string,
  outputArchivePath: string,
  options: Omit<CompressOptions, 'archiveName' | 'comment'>
): Promise<void> {
  if (!ALLOWED_FORMATS.has(options.format)) {
    throw new Error('不支持的压缩格式');
  }
  const level = Math.max(0, Math.min(9, Math.round(Number(options.level) || 5)));
  const method = ALLOWED_METHODS.has(options.method) ? options.method : 'LZMA2';

  // Handle compound tar.* formats cleanly in two stages
  if (options.format === 'tar.gz' || options.format === 'tar.bz2' || options.format === 'tar.xz') {
    const tempTarPath = `${outputArchivePath}.stage.tar`;
    try {
      await run7za(['a', '-ttar', '-y', tempTarPath, '.'], sourceDir);
      const secondType = options.format === 'tar.gz' ? 'gzip' : options.format === 'tar.bz2' ? 'bzip2' : 'xz';
      await run7za(['a', `-t${secondType}`, `-mx=${level}`, '-y', outputArchivePath, tempTarPath]);
    } finally {
      if (fs.existsSync(tempTarPath)) fs.rmSync(tempTarPath, { force: true });
    }
    return;
  }

  const args: string[] = ['a', `-t${options.format}`, `-mx=${level}`, '-y'];

  if (options.format === '7z') {
    if (level > 0 && method !== 'Copy' && method !== 'Deflate') {
      args.push(`-m0=${method}`);
    }
    args.push(options.solid ? '-ms=on' : '-ms=off');
    if (options.password) {
      args.push(`-p${options.password}`);
      if (options.encryptHeaders) {
        args.push('-mhe=on');
      }
    }
  } else if (options.format === 'zip') {
    if (level > 0 && (method === 'Deflate' || method === 'BZip2' || method === 'LZMA')) {
      args.push(`-mm=${method}`);
    }
    if (options.password) {
      args.push(`-p${options.password}`, '-mem=AES256');
    }
  }

  args.push(outputArchivePath, '.');
  await run7za(args, sourceDir);
}

export async function seedDemoArchivesIfEmpty(): Promise<void> {
  ensureWorkspaceDirs();
  const store = readMetaStore();
  const existingValid = Object.values(store).filter((m) => fs.existsSync(path.join(ARCHIVES_DIR, m.fileName)));
  if (existingValid.length > 0) return;

  const projectRoot = process.cwd();
  const generatedImages = [
    {
      src: path.join(projectRoot, 'src/assets/images/sample_desk_setup_1797184019360.jpg'),
      dest: 'images/01_极简桌面工作台.jpg',
    },
    {
      src: path.join(projectRoot, 'src/assets/images/sample_architecture_glass_1797184019589.jpg'),
      dest: 'images/02_现代美术馆中庭.jpg',
    },
    {
      src: path.join(projectRoot, 'src/assets/images/sample_mountain_mist_1797183979257.jpg'),
      dest: 'images/03_阿尔卑斯晨雾.jpg',
    },
  ];

  // Demo Archive 1: Real 7z LZMA2 solid archive with photography, docs, and source code
  const stage1 = createJobTempDir('seed_7z');
  try {
    fs.mkdirSync(path.join(stage1, 'images'), { recursive: true });
    fs.mkdirSync(path.join(stage1, 'docs'), { recursive: true });
    fs.mkdirSync(path.join(stage1, 'src'), { recursive: true });

    for (const img of generatedImages) {
      if (fs.existsSync(img.src)) {
        fs.copyFileSync(img.src, path.join(stage1, img.dest));
      }
    }

    fs.writeFileSync(
      path.join(stage1, 'README.md'),
      `# 极压 7Z 示例发布包 (产品发布包_v2.7z)

本压缩包由开源 **7-Zip (LZMA2 固实压缩)** 引擎实时生成，可直接体验以下核心功能：

1. **包内图片闪电预览**：进入 \`images/\` 文件夹，双击任意一张图片即可免解压翻页浏览全部照片。
2. **代码与文档直读**：双击 \`docs/\` 或 \`src/\` 下的 Markdown、JSON、TypeScript 文件即可即时预览。
3. **无损完整性校验**：点击顶部工具栏「测试」按钮，调用 7-Zip 内核逐文件校验 CRC32。
4. **一键格式转换**：在「工具箱」中将本包转换为 ZIP / TAR.GZ / TAR.XZ 并实时对比体积变化。
`,
      'utf8'
    );

    fs.writeFileSync(
      path.join(stage1, 'docs', '7-Zip算法说明.md'),
      `# 7-Zip 开源压缩算法对比

| 算法 | 典型格式 | 特点与适用场景 |
| :--- | :--- | :--- |
| **LZMA2** | \`.7z\` / \`.xz\` | 多线程支持极佳，默认综合压缩率最高，适合源码、文档与安装包 |
| **LZMA** | \`.7z\` | 经典高压缩率单/双线程算法，字典最高支持 1GB |
| **PPMd** | \`.7z\` | 专为纯文本、日志、CSV 和英文源码优化，压缩率极高 |
| **Deflate** | \`.zip\` / \`.gz\` | 通用性最强，几乎所有操作系统原生支持免装软件解压 |
| **AES-256** | \`.7z\` / \`.zip\` | 军用级对称加密，7z 支持同时加密文件目录头，隐藏包内文件名 |
`,
      'utf8'
    );

    fs.writeFileSync(
      path.join(stage1, 'docs', '发版清单.csv'),
      `模块名称,版本号,构建状态,体积(KB),负责团队
核心压缩引擎,24.09,已通过校验,1420,内核组
包内闪电看图,2.4.1,已通过校验,380,客户端组
批量改名工具,1.8.0,已通过校验,125,效率工具组
AES-256加密模块,3.1.2,已通过校验,210,安全组
格式转换管道,2.2.0,已通过校验,340,内核组
`,
      'utf8'
    );

    fs.writeFileSync(
      path.join(stage1, 'src', 'compressionPreset.ts'),
      `export interface CompressionPreset {
  id: 'fast' | 'balanced' | 'ultra';
  label: string;
  format: '7z' | 'zip';
  method: 'LZMA2' | 'Deflate' | 'PPMd';
  level: number;
  solid: boolean;
}

export const DEFAULT_PRESETS: CompressionPreset[] = [
  { id: 'fast', label: '最快速度 (ZIP)', format: 'zip', method: 'Deflate', level: 1, solid: false },
  { id: 'balanced', label: '标准推荐 (7Z LZMA2)', format: '7z', method: 'LZMA2', level: 5, solid: true },
  { id: 'ultra', label: '极限最小 (7Z 固实)', format: '7z', method: 'LZMA2', level: 9, solid: true },
];
`,
      'utf8'
    );

    fs.writeFileSync(
      path.join(stage1, 'src', 'manifest.json'),
      JSON.stringify(
        {
          project: 'JiYa-7Z-Release',
          version: '2.6.0',
          engine: '7-Zip Open Source (LZMA2 / AES-256)',
          checksumAlgorithm: 'SHA-256',
          features: ['包内图片闪电预览', '固实极限压缩', '40+格式兼容', '批量重命名', 'MD5/SHA256校验'],
        },
        null,
        2
      ),
      'utf8'
    );

    const id1 = 'demo_release_7z';
    const fileName1 = `${id1}.7z`;
    const archivePath1 = resolveInside(ARCHIVES_DIR, fileName1);
    await packDirectoryToArchive(stage1, archivePath1, {
      format: '7z',
      method: 'LZMA2',
      level: 7,
      solid: true,
      password: '',
      encryptHeaders: false,
    });
    store[id1] = {
      id: id1,
      name: '产品发布包_v2.7z',
      fileName: fileName1,
      comment: '官方示例：采用 7-Zip LZMA2 固实压缩，包含高清示例图片与文档源码，双击即可预览。',
      createdAt: new Date().toISOString(),
    };
  } finally {
    cleanupDir(stage1);
  }

  // Demo Archive 2: Real ZIP archive with repetitive structured data & configs (shows strong savings when converted to 7z!)
  const stage2 = createJobTempDir('seed_zip');
  try {
    fs.mkdirSync(path.join(stage2, 'configs'), { recursive: true });
    fs.mkdirSync(path.join(stage2, 'logs'), { recursive: true });

    const repeatedLogLines = Array.from({ length: 180 }, (_, idx) => {
      const n = String(idx + 1).padStart(4, '0');
      return `[2026-12-12 10:${String(Math.floor(idx / 6)).padStart(2, '0')}:${String((idx * 9) % 60).padStart(2, '0')}] INFO  archive.worker - Verified chunk #${n} crc=0xA4F9${n} status=OK elapsed=3ms`;
    }).join('\n');

    fs.writeFileSync(path.join(stage2, 'logs', 'verify_2026_12_12.log'), repeatedLogLines, 'utf8');
    fs.writeFileSync(
      path.join(stage2, 'configs', 'design-tokens.json'),
      JSON.stringify(
        {
          palette: {
            brandBlue: '#188AE2',
            ribbonSurface: '#EEF5FD',
            canvas: '#FFFFFF',
            border: '#D8E2EE',
          },
          typography: {
            ui: 'Plus Jakarta Sans',
            mono: 'JetBrains Mono',
          },
        },
        null,
        2
      ),
      'utf8'
    );
    fs.writeFileSync(
      path.join(stage2, '使用说明.txt'),
      '这是一个标准 ZIP 压缩包。\n你可以尝试点击顶部「工具箱」→「格式转换」，将它转为 7z (LZMA2 极限压缩)，观察压缩体积的显著下降！\n',
      'utf8'
    );

    const id2 = 'demo_assets_zip';
    const fileName2 = `${id2}.zip`;
    const archivePath2 = resolveInside(ARCHIVES_DIR, fileName2);
    await packDirectoryToArchive(stage2, archivePath2, {
      format: 'zip',
      method: 'Deflate',
      level: 5,
      solid: false,
      password: '',
      encryptHeaders: false,
    });
    store[id2] = {
      id: id2,
      name: '设计规范与日志归档.zip',
      fileName: fileName2,
      comment: '标准 ZIP 通用压缩包，可用于体验格式转换（ZIP → 7Z）与批量重命名。',
      createdAt: new Date().toISOString(),
    };
  } finally {
    cleanupDir(stage2);
  }

  writeMetaStore(store);
}

export async function listWorkspaceArchives(): Promise<WorkspaceArchive[]> {
  await seedDemoArchivesIfEmpty();
  const store = readMetaStore();
  const results: WorkspaceArchive[] = [];

  for (const meta of Object.values(store)) {
    const filePath = path.join(ARCHIVES_DIR, meta.fileName);
    if (!fs.existsSync(filePath)) continue;

    if (isRarArchiveFile(filePath, meta.name)) {
      try {
        const rarDetails = await inspectRarArchive(meta, filePath);
        results.push(rarDetails.archive);
      } catch {
        const stat = fs.statSync(filePath);
        results.push({
          id: meta.id,
          name: meta.name,
          format: 'RAR',
          size: stat.size,
          uncompressedSize: 0,
          fileCount: 0,
          folderCount: 0,
          modified: formatDateIso(stat.mtime),
          encrypted: false,
          solid: false,
          method: 'RAR',
          comment: meta.comment || '',
        });
      }
      continue;
    }

    try {
      const { stdout } = await run7za(['l', '-slt', '-p', filePath]);
      const parsed = parse7zTechnicalListing(stdout);
      results.push(buildArchiveSummaryFromListing(meta, filePath, parsed, parsed.headersEncrypted));
    } catch (err) {
      const stat = fs.statSync(filePath);
      const encrypted = isPasswordError(err);
      results.push({
        id: meta.id,
        name: meta.name,
        format: detectFormatFromName(meta.name),
        size: stat.size,
        uncompressedSize: 0,
        fileCount: 0,
        folderCount: 0,
        modified: formatDateIso(stat.mtime),
        encrypted,
        solid: false,
        method: encrypted ? 'AES-256 (目录头加密)' : '未知',
        comment: meta.comment || '',
      });
    }
  }

  return results.sort((a, b) => b.modified.localeCompare(a.modified));
}

export async function inspectArchive(archiveId: string, password?: string): Promise<ArchiveDetails> {
  const { meta, filePath } = getArchiveDiskPath(archiveId);
  if (isRarArchiveFile(filePath, meta.name)) {
    return inspectRarArchive(meta, filePath, password);
  }
  const args = ['l', '-slt', password ? `-p${password}` : '-p', filePath];

  try {
    const { stdout } = await run7za(args);
    const parsed = parse7zTechnicalListing(stdout);
    const archive = buildArchiveSummaryFromListing(meta, filePath, parsed, parsed.headersEncrypted);
    return {
      archive,
      entries: parsed.entries,
      headersEncrypted: parsed.headersEncrypted,
      requiresPassword: false,
    };
  } catch (err) {
    if (isPasswordError(err)) {
      const stat = fs.statSync(filePath);
      return {
        archive: {
          id: meta.id,
          name: meta.name,
          format: detectFormatFromName(meta.name),
          size: stat.size,
          uncompressedSize: 0,
          fileCount: 0,
          folderCount: 0,
          modified: formatDateIso(stat.mtime),
          encrypted: true,
          solid: false,
          method: 'AES-256',
          comment: meta.comment || '',
        },
        entries: [],
        headersEncrypted: true,
        requiresPassword: true,
      };
    }
    throw new Error('无法读取该压缩包内容，请确认文件完整且格式受支持');
  }
}

export async function importArchiveToWorkspace(file: Express.Multer.File): Promise<WorkspaceArchive> {
  ensureWorkspaceDirs();
  const safeName = sanitizeUploadFilename(file.originalname);
  const id = `arc_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const extMatch = safeName.match(/(\.tar\.gz|\.tar\.bz2|\.tar\.xz|\.[a-zA-Z0-9]+)$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : '.zip';
  const fileName = `${id}${ext}`;
  const destPath = resolveInside(ARCHIVES_DIR, fileName);

  fs.writeFileSync(destPath, file.buffer);

  const store = readMetaStore();
  store[id] = {
    id,
    name: safeName,
    fileName,
    comment: '用户导入的压缩包',
    createdAt: new Date().toISOString(),
  };
  writeMetaStore(store);

  const details = await inspectArchive(id);
  return details.archive;
}

export async function createArchiveFromUploads(
  files: Express.Multer.File[],
  relativePaths: string[],
  options: CompressOptions
): Promise<WorkspaceArchive> {
  const nameCheck = validateArchiveFilename(options.archiveName);
  if (!nameCheck.valid) {
    throw new Error(nameCheck.error || '无效的压缩包名称');
  }
  if (!ALLOWED_FORMATS.has(options.format)) {
    throw new Error('不支持的压缩格式');
  }

  const stageDir = createJobTempDir('create');
  try {
    if (files.length === 0) {
      throw new Error('请至少添加一个需要压缩的文件');
    }

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const rawRel = relativePaths[i] || f.originalname;
      const parts = rawRel
        .replace(/\\/g, '/')
        .split('/')
        .map((seg) => sanitizeUploadFilename(seg))
        .filter(Boolean);
      const safeRel = parts.length > 0 ? parts.join('/') : sanitizeUploadFilename(f.originalname);
      const destFile = resolveInside(stageDir, safeRel);
      fs.mkdirSync(path.dirname(destFile), { recursive: true });
      fs.writeFileSync(destFile, f.buffer);
    }

    const baseName = options.archiveName.trim().replace(/\.(7z|zip|tar|tar\.gz|tar\.bz2|tar\.xz)$/i, '');
    const displayName = `${baseName}.${options.format}`;
    const id = `arc_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    const fileName = `${id}.${options.format}`;
    const outputPath = resolveInside(ARCHIVES_DIR, fileName);

    await packDirectoryToArchive(stageDir, outputPath, {
      format: options.format,
      method: options.method,
      level: options.level,
      solid: options.solid,
      password: options.password,
      encryptHeaders: options.encryptHeaders,
    });

    const store = readMetaStore();
    store[id] = {
      id,
      name: displayName,
      fileName,
      comment: (options.comment || '').slice(0, 500),
      createdAt: new Date().toISOString(),
    };
    writeMetaStore(store);

    const details = await inspectArchive(id, options.password || undefined);
    return details.archive;
  } finally {
    cleanupDir(stageDir);
  }
}

export async function addUploadsToExistingArchive(
  archiveId: string,
  files: Express.Multer.File[],
  targetFolder: string,
  password?: string
): Promise<ArchiveDetails> {
  const { meta, filePath } = getArchiveDiskPath(archiveId);
  if (isRarArchiveFile(filePath, meta.name)) {
    throw new Error('RAR 为专有压缩格式，不支持直接写入新文件；请先使用「格式转换」转为 7Z 或 ZIP');
  }
  if (files.length === 0) throw new Error('请选择要添加的文件');

  const normFolder = normalizeEntryPath(targetFolder);
  if (normFolder && !isSafeRelativeEntryPath(normFolder)) {
    throw new Error('目标目录路径无效');
  }

  const stageDir = createJobTempDir('add');
  try {
    for (const f of files) {
      const safeName = sanitizeUploadFilename(f.originalname);
      const relPath = normFolder ? `${normFolder}/${safeName}` : safeName;
      const dest = resolveInside(stageDir, relPath);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, f.buffer);
    }

    const args = ['a', '-y'];
    if (password) args.push(`-p${password}`);
    args.push(filePath, '.');
    await run7za(args, stageDir);
    return inspectArchive(archiveId, password);
  } finally {
    cleanupDir(stageDir);
  }
}

export async function extractSingleEntry(
  archiveId: string,
  entryPath: string,
  password?: string
): Promise<{ buffer: Buffer; filename: string }> {
  const { meta, filePath } = getArchiveDiskPath(archiveId);
  if (isRarArchiveFile(filePath, meta.name)) {
    return extractSingleRarEntry(filePath, entryPath, password);
  }
  const norm = normalizeEntryPath(entryPath);
  if (!isSafeRelativeEntryPath(norm)) {
    throw new Error('文件路径不合法');
  }

  const stageDir = createJobTempDir('preview');
  try {
    const args = ['x', '-y', password ? `-p${password}` : '-p', `-o${stageDir}`, filePath, '--', norm];
    await run7za(args);
    const extracted = resolveInside(stageDir, norm);
    if (!fs.existsSync(extracted) || fs.statSync(extracted).isDirectory()) {
      throw new Error('文件提取失败或目标为文件夹');
    }
    const stat = fs.statSync(extracted);
    if (stat.size > 20 * 1024 * 1024) {
      throw new Error('单个预览文件超过 20 MB 限制，请直接下载查看');
    }
    return {
      buffer: fs.readFileSync(extracted),
      filename: path.basename(extracted),
    };
  } catch (err) {
    if (isPasswordError(err)) {
      throw new Error('密码错误或该文件受 AES-256 加密保护，请输入正确密码');
    }
    throw err;
  } finally {
    cleanupDir(stageDir);
  }
}

export async function extractEntriesForDownload(
  archiveId: string,
  entryPaths: string[],
  password?: string
): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
  const { meta, filePath } = getArchiveDiskPath(archiveId);
  const safePaths = entryPaths.map(normalizeEntryPath).filter((p) => isSafeRelativeEntryPath(p));

  // If single file selected, check if it's a file and return directly
  if (safePaths.length === 1) {
    try {
      const single = await extractSingleEntry(archiveId, safePaths[0], password);
      return {
        buffer: single.buffer,
        filename: single.filename,
        contentType: 'application/octet-stream',
      };
    } catch {
      // Might be a folder; fall through to zip bundle extraction
    }
  }

  const stageDir = createJobTempDir('extract');
  const outZipDir = createJobTempDir('extract_out');
  try {
    if (isRarArchiveFile(filePath, meta.name)) {
      await extractRarToDirectory(filePath, stageDir, safePaths, password);
    } else {
      const extractArgs = ['x', '-y', password ? `-p${password}` : '-p', `-o${stageDir}`, filePath];
      if (safePaths.length > 0) {
        extractArgs.push('--', ...safePaths);
      }
      await run7za(extractArgs);
    }

    const outZipName = `${meta.name.replace(/\.(7z|zip|tar|tar\.gz|tar\.bz2|tar\.xz)$/i, '')}_已解压.zip`;
    const outZipPath = resolveInside(outZipDir, 'bundle.zip');
    await run7za(['a', '-tzip', '-mx=1', '-y', outZipPath, '.'], stageDir);

    return {
      buffer: fs.readFileSync(outZipPath),
      filename: outZipName,
      contentType: 'application/zip',
    };
  } catch (err) {
    if (isPasswordError(err)) {
      throw new Error('密码错误，无法解压加密压缩包');
    }
    throw err;
  } finally {
    cleanupDir(stageDir);
    cleanupDir(outZipDir);
  }
}

export async function deleteEntriesFromArchive(
  archiveId: string,
  entryPaths: string[],
  password?: string
): Promise<ArchiveDetails> {
  const { meta, filePath } = getArchiveDiskPath(archiveId);
  if (isRarArchiveFile(filePath, meta.name)) {
    throw new Error('RAR 为专有压缩格式，不支持直接修改包内文件；请先使用「格式转换」转为 7Z 或 ZIP');
  }
  const safePaths = entryPaths.map(normalizeEntryPath).filter((p) => isSafeRelativeEntryPath(p));
  if (safePaths.length === 0) throw new Error('请选择要删除的文件');

  const args = ['d', '-y'];
  if (password) args.push(`-p${password}`);
  args.push(filePath, '--', ...safePaths);
  await run7za(args);
  return inspectArchive(archiveId, password);
}

export async function renameEntriesInArchive(
  archiveId: string,
  renames: Array<{ from: string; to: string }>,
  password?: string
): Promise<ArchiveDetails> {
  const { meta, filePath } = getArchiveDiskPath(archiveId);
  if (isRarArchiveFile(filePath, meta.name)) {
    throw new Error('RAR 格式不支持直接改名包内文件；请先使用「格式转换」转为 7Z 或 ZIP');
  }
  const validPairs = renames
    .map((r) => ({ from: normalizeEntryPath(r.from), to: normalizeEntryPath(r.to) }))
    .filter((r) => r.from !== r.to && isSafeRelativeEntryPath(r.from) && isSafeRelativeEntryPath(r.to));

  if (validPairs.length === 0) {
    throw new Error('没有需要更改的有效文件名');
  }

  // Use native 7za rn for 7z/zip; fallback to extract+repack if archive format lacks in-place rename
  try {
    const args = ['rn', '-y'];
    if (password) args.push(`-p${password}`);
    args.push(filePath);
    for (const pair of validPairs) {
      args.push(pair.from, pair.to);
    }
    await run7za(args);
    return inspectArchive(archiveId, password);
  } catch {
    const stageDir = createJobTempDir('rename');
    try {
      await run7za(['x', '-y', password ? `-p${password}` : '-p', `-o${stageDir}`, filePath]);
      for (const pair of validPairs) {
        const src = resolveInside(stageDir, pair.from);
        const dst = resolveInside(stageDir, pair.to);
        if (fs.existsSync(src)) {
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          fs.renameSync(src, dst);
        }
      }
      const ext = path.extname(filePath).slice(1).toLowerCase();
      const fmt: ArchiveFormat = ext === '7z' ? '7z' : ext === 'tar' ? 'tar' : 'zip';
      fs.rmSync(filePath, { force: true });
      await packDirectoryToArchive(stageDir, filePath, {
        format: fmt,
        method: fmt === '7z' ? 'LZMA2' : 'Deflate',
        level: 5,
        solid: fmt === '7z',
        password: password || '',
        encryptHeaders: false,
      });
      return inspectArchive(archiveId, password);
    } finally {
      cleanupDir(stageDir);
    }
  }
}

export async function testArchiveIntegrity(
  archiveId: string,
  password?: string
): Promise<IntegrityTestResult> {
  const { meta, filePath } = getArchiveDiskPath(archiveId);
  if (isRarArchiveFile(filePath, meta.name)) {
    return testRarIntegrity(meta, filePath, password);
  }
  const start = Date.now();
  const args = ['t', '-y', password ? `-p${password}` : '-p', filePath];

  try {
    const { stdout } = await run7za(args);
    const durationMs = Math.max(1, Date.now() - start);
    const filesMatch = stdout.match(/Files:\s*(\d+)/i);
    const foldersMatch = stdout.match(/Folders:\s*(\d+)/i);
    const ok = /Everything is Ok/i.test(stdout);

    return {
      ok,
      archiveName: meta.name,
      testedFiles: filesMatch ? Number(filesMatch[1]) : 1,
      testedFolders: foldersMatch ? Number(foldersMatch[1]) : 0,
      durationMs,
      summary: ok ? '完整性校验通过，所有文件 CRC 与压缩流均完好无损。' : '检测到潜在异常，请查看详细日志。',
      rawOutput: stdout.trim(),
    };
  } catch (err) {
    const durationMs = Math.max(1, Date.now() - start);
    const stderr = (err as { stderr?: string })?.stderr ?? (err as Error)?.message ?? '';
    return {
      ok: false,
      archiveName: meta.name,
      testedFiles: 0,
      testedFolders: 0,
      durationMs,
      summary: isPasswordError(err) ? '密码错误或压缩包已加密，请输入正确密码后重试。' : '压缩包校验未通过，部分数据可能损坏。',
      rawOutput: stderr.trim(),
    };
  }
}

export async function convertArchiveFormat(
  archiveId: string,
  options: {
    targetFormat: ArchiveFormat;
    method: CompressionMethod;
    level: number;
    solid: boolean;
    sourcePassword?: string;
    newPassword?: string;
    encryptHeaders?: boolean;
  }
): Promise<{
  sourceArchive: WorkspaceArchive;
  newArchive: WorkspaceArchive;
  beforeSize: number;
  afterSize: number;
  durationMs: number;
}> {
  const { meta, filePath } = getArchiveDiskPath(archiveId);
  const beforeSize = fs.statSync(filePath).size;
  const start = Date.now();

  const stageDir = createJobTempDir('convert');
  try {
    if (isRarArchiveFile(filePath, meta.name)) {
      await extractRarToDirectory(filePath, stageDir, [], options.sourcePassword);
    } else {
      await run7za(['x', '-y', options.sourcePassword ? `-p${options.sourcePassword}` : '-p', `-o${stageDir}`, filePath]);
    }

    const cleanStem = meta.name.replace(/\.(7z|zip|tar|tar\.gz|tar\.bz2|tar\.xz|rar|gz|bz2|xz)$/i, '');
    const newDisplayName = `${cleanStem}_转换.${options.targetFormat}`;
    const newId = `arc_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    const newFileName = `${newId}.${options.targetFormat}`;
    const newFilePath = resolveInside(ARCHIVES_DIR, newFileName);

    await packDirectoryToArchive(stageDir, newFilePath, {
      format: options.targetFormat,
      method: options.method,
      level: options.level,
      solid: options.solid,
      password: options.newPassword || '',
      encryptHeaders: Boolean(options.encryptHeaders),
    });

    const store = readMetaStore();
    store[newId] = {
      id: newId,
      name: newDisplayName,
      fileName: newFileName,
      comment: `由 ${meta.name} 转换为 ${options.targetFormat.toUpperCase()} (${options.method} L${options.level})`,
      createdAt: new Date().toISOString(),
    };
    writeMetaStore(store);

    const sourceDetails = await inspectArchive(archiveId, options.sourcePassword);
    const newDetails = await inspectArchive(newId, options.newPassword || undefined);
    const afterSize = fs.statSync(newFilePath).size;

    return {
      sourceArchive: sourceDetails.archive,
      newArchive: newDetails.archive,
      beforeSize,
      afterSize,
      durationMs: Math.max(1, Date.now() - start),
    };
  } catch (err) {
    if (isPasswordError(err)) {
      throw new Error('源压缩包密码错误，无法执行格式转换');
    }
    throw err;
  } finally {
    cleanupDir(stageDir);
  }
}

export async function updateArchiveCommentOrPassword(
  archiveId: string,
  payload: {
    comment?: string;
    currentPassword?: string;
    newPassword?: string;
    encryptHeaders?: boolean;
    repackRepair?: boolean;
  }
): Promise<WorkspaceArchive> {
  const { meta, filePath } = getArchiveDiskPath(archiveId);
  const store = readMetaStore();

  if (typeof payload.comment === 'string') {
    store[archiveId] = {
      ...meta,
      comment: payload.comment.slice(0, 500),
    };
    writeMetaStore(store);
  }

  if (payload.newPassword !== undefined || payload.repackRepair) {
    const stageDir = createJobTempDir('repack');
    try {
      await run7za([
        'x',
        '-y',
        payload.currentPassword ? `-p${payload.currentPassword}` : '-p',
        `-o${stageDir}`,
        filePath,
      ]);

      const lower = meta.fileName.toLowerCase();
      let format: ArchiveFormat = 'zip';
      if (lower.endsWith('.7z')) format = '7z';
      else if (lower.endsWith('.tar.gz')) format = 'tar.gz';
      else if (lower.endsWith('.tar.bz2')) format = 'tar.bz2';
      else if (lower.endsWith('.tar.xz')) format = 'tar.xz';
      else if (lower.endsWith('.tar')) format = 'tar';

      const rebuiltPath = `${filePath}.rebuilt`;
      await packDirectoryToArchive(stageDir, rebuiltPath, {
        format,
        method: format === '7z' ? 'LZMA2' : 'Deflate',
        level: 6,
        solid: format === '7z',
        password: payload.newPassword ?? payload.currentPassword ?? '',
        encryptHeaders: Boolean(payload.encryptHeaders),
      });
      fs.renameSync(rebuiltPath, filePath);
    } catch (err) {
      if (isPasswordError(err)) {
        throw new Error('原密码验证失败，无法重新加密或修复重构');
      }
      throw err;
    } finally {
      cleanupDir(stageDir);
    }
  }

  const details = await inspectArchive(archiveId, payload.newPassword ?? payload.currentPassword);
  return details.archive;
}

export async function computeHashForTarget(
  archiveId: string,
  entryPath?: string,
  password?: string
): Promise<HashResult> {
  const { meta, filePath } = getArchiveDiskPath(archiveId);
  let targetBuffer: Buffer;
  let targetName: string;

  if (entryPath) {
    const extracted = await extractSingleEntry(archiveId, entryPath, password);
    targetBuffer = extracted.buffer;
    targetName = `${meta.name} / ${entryPath}`;
  } else {
    targetBuffer = fs.readFileSync(filePath);
    targetName = meta.name;
  }

  return {
    targetName,
    size: targetBuffer.length,
    md5: crypto.createHash('md5').update(targetBuffer).digest('hex'),
    sha1: crypto.createHash('sha1').update(targetBuffer).digest('hex'),
    sha256: crypto.createHash('sha256').update(targetBuffer).digest('hex'),
    crc32: computeCrc32Hex(targetBuffer),
  };
}

export function computeHashForBuffer(buffer: Buffer, filename: string): HashResult {
  return {
    targetName: filename,
    size: buffer.length,
    md5: crypto.createHash('md5').update(buffer).digest('hex'),
    sha1: crypto.createHash('sha1').update(buffer).digest('hex'),
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    crc32: computeCrc32Hex(buffer),
  };
}

export function deleteWorkspaceArchive(archiveId: string): void {
  const { meta, filePath } = getArchiveDiskPath(archiveId);
  const store = readMetaStore();
  if (fs.existsSync(filePath)) {
    fs.rmSync(filePath, { force: true });
  }
  delete store[meta.id];
  writeMetaStore(store);
}

export function getArchiveDownloadInfo(archiveId: string): { filePath: string; downloadName: string } {
  const { meta, filePath } = getArchiveDiskPath(archiveId);
  return { filePath, downloadName: meta.name };
}

/**
 * Packages the complete open-source buildable Tauri v2 + Rust Windows .exe installer source code.
 */
export async function exportDesktopSourceZip(): Promise<{ buffer: Buffer; filename: string }> {
  const projectRoot = process.cwd();
  const outDir = createJobTempDir('export_src');
  const stageDir = createJobTempDir('export_stage');

  try {
    const entriesToInclude = [
      'src',
      'src-tauri',
      '.github',
      'index.html',
      'package.json',
      'vite.config.ts',
      'tsconfig.json',
      'metadata.json',
      'rust-anything.json',
      'README_BUILD_EXE.md',
      '.env.example',
      '.gitignore',
    ];

    for (const rel of entriesToInclude) {
      const srcPath = path.join(projectRoot, rel);
      if (!fs.existsSync(srcPath)) continue;
      const dstPath = resolveInside(stageDir, rel);
      fs.cpSync(srcPath, dstPath, { recursive: true, force: true });
    }

    const outZipPath = resolveInside(outDir, 'jiya7z-tauri-rust-source.zip');
    await run7za(['a', '-tzip', '-mx=6', '-y', outZipPath, '.'], stageDir);
    return {
      buffer: fs.readFileSync(outZipPath),
      filename: '极压7Z_开源桌面源码_Tauri_Rust_EXE.zip',
    };
  } finally {
    cleanupDir(outDir);
    cleanupDir(stageDir);
  }
}
