import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import type { ArchiveFormat, CompressionMethod } from './src/types/archive';
import {
  addUploadsToExistingArchive,
  computeHashForBuffer,
  computeHashForTarget,
  convertArchiveFormat,
  createArchiveFromUploads,
  deleteEntriesFromArchive,
  deleteWorkspaceArchive,
  exportDesktopSourceZip,
  extractEntriesForDownload,
  extractSingleEntry,
  getArchiveDownloadInfo,
  importArchiveToWorkspace,
  inspectArchive,
  listWorkspaceArchives,
  renameEntriesInArchive,
  seedDemoArchivesIfEmpty,
  testArchiveIntegrity,
  updateArchiveCommentOrPassword,
} from './src/server/sevenZipService';
import { sanitizeUploadFilename } from './src/server/sevenZipParser';

const PORT = 3000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 100 * 1024 * 1024, // 100 MB per file
    files: 50,
  },
});

function guessMimeType(filename: string): string {
  const ext = filename.toLowerCase().split('.').pop() ?? '';
  const map: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    bmp: 'image/bmp',
    ico: 'image/x-icon',
    txt: 'text/plain; charset=utf-8',
    md: 'text/plain; charset=utf-8',
    json: 'application/json; charset=utf-8',
    csv: 'text/plain; charset=utf-8',
    log: 'text/plain; charset=utf-8',
    ts: 'text/plain; charset=utf-8',
    tsx: 'text/plain; charset=utf-8',
    js: 'text/plain; charset=utf-8',
    css: 'text/plain; charset=utf-8',
    html: 'text/plain; charset=utf-8',
    xml: 'text/plain; charset=utf-8',
    yaml: 'text/plain; charset=utf-8',
    yml: 'text/plain; charset=utf-8',
  };
  return map[ext] ?? 'application/octet-stream';
}

function encodeContentDisposition(filename: string): string {
  const safeAscii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(filename);
  return `attachment; filename="${safeAscii}"; filename*=UTF-8''${encoded}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Ensure demo archives exist on startup
  await seedDemoArchivesIfEmpty().catch((err) => {
    console.error('Failed to seed initial demo archives:', err);
  });

  // List workspace archives
  app.get('/api/archives', async (_req, res) => {
    try {
      const archives = await listWorkspaceArchives();
      res.json({ archives });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message || '获取工作区列表失败' });
    }
  });

  // Reset / restore sample archives if user deleted them all
  app.post('/api/archives/seed', async (_req, res) => {
    try {
      await seedDemoArchivesIfEmpty();
      const archives = await listWorkspaceArchives();
      res.json({ archives });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message || '加载示例压缩包失败' });
    }
  });

  // Import an existing archive file (.7z, .zip, .tar, .gz, .bz2, .xz, .cab, .iso, etc.)
  app.post('/api/archives/import', upload.single('archive'), async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: '请选择要打开的压缩包文件' });
        return;
      }
      const archive = await importArchiveToWorkspace(req.file);
      res.status(201).json({ archive });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || '导入压缩包失败' });
    }
  });

  // Create a brand new archive from uploaded files with 7-Zip options
  app.post('/api/archives/create', upload.array('files', 50), async (req, res) => {
    try {
      const files = (req.files as Express.Multer.File[]) || [];
      let relativePaths: string[] = [];
      if (typeof req.body.relativePaths === 'string') {
        try {
          const parsed = JSON.parse(req.body.relativePaths);
          if (Array.isArray(parsed)) relativePaths = parsed.map(String);
        } catch {
          relativePaths = [];
        }
      }

      const archive = await createArchiveFromUploads(files, relativePaths, {
        archiveName: String(req.body.archiveName || ''),
        format: String(req.body.format || '7z') as ArchiveFormat,
        method: String(req.body.method || 'LZMA2') as CompressionMethod,
        level: Number(req.body.level ?? 5),
        solid: req.body.solid === 'true' || req.body.solid === true,
        password: String(req.body.password || ''),
        encryptHeaders: req.body.encryptHeaders === 'true' || req.body.encryptHeaders === true,
        comment: String(req.body.comment || ''),
      });
      res.status(201).json({ archive });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || '创建压缩包失败' });
    }
  });

  // Inspect archive contents
  app.get('/api/archives/:id', async (req, res) => {
    try {
      const password = typeof req.query.password === 'string' ? req.query.password : undefined;
      const details = await inspectArchive(req.params.id, password);
      res.json(details);
    } catch (err) {
      res.status(404).json({ error: (err as Error).message || '无法读取压缩包' });
    }
  });

  // Download full archive
  app.get('/api/archives/:id/download', (req, res) => {
    try {
      const { filePath, downloadName } = getArchiveDownloadInfo(req.params.id);
      res.setHeader('Content-Disposition', encodeContentDisposition(downloadName));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(filePath);
    } catch (err) {
      res.status(404).json({ error: (err as Error).message || '下载失败' });
    }
  });

  // Add uploaded files into an existing archive
  app.post('/api/archives/:id/add', upload.array('files', 50), async (req, res) => {
    try {
      const files = (req.files as Express.Multer.File[]) || [];
      const targetFolder = typeof req.body.targetFolder === 'string' ? req.body.targetFolder : '';
      const password = typeof req.body.password === 'string' ? req.body.password : undefined;
      const details = await addUploadsToExistingArchive(req.params.id, files, targetFolder, password);
      res.json(details);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || '向压缩包添加文件失败' });
    }
  });

  // Preview a single file inside archive (images & text)
  app.get('/api/archives/:id/preview', async (req, res) => {
    try {
      const entryPath = typeof req.query.path === 'string' ? req.query.path : '';
      const password = typeof req.query.password === 'string' ? req.query.password : undefined;
      const { buffer, filename } = await extractSingleEntry(req.params.id, entryPath, password);
      const mime = guessMimeType(filename);
      res.setHeader('Content-Type', mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=60');
      res.send(buffer);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || '预览文件失败' });
    }
  });

  // Extract selected entries (or full archive) and download
  app.post('/api/archives/:id/extract', async (req, res) => {
    try {
      const entryPaths = Array.isArray(req.body?.paths) ? req.body.paths.map(String) : [];
      const password = typeof req.body?.password === 'string' ? req.body.password : undefined;
      const { buffer, filename, contentType } = await extractEntriesForDownload(
        req.params.id,
        entryPaths,
        password
      );
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', encodeContentDisposition(filename));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || '解压失败' });
    }
  });

  // Delete entries from an existing archive
  app.post('/api/archives/:id/delete-entries', async (req, res) => {
    try {
      const entryPaths = Array.isArray(req.body?.paths) ? req.body.paths.map(String) : [];
      const password = typeof req.body?.password === 'string' ? req.body.password : undefined;
      const details = await deleteEntriesFromArchive(req.params.id, entryPaths, password);
      res.json(details);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || '删除包内文件失败' });
    }
  });

  // Batch rename entries inside archive
  app.post('/api/archives/:id/rename', async (req, res) => {
    try {
      const renames = Array.isArray(req.body?.renames) ? req.body.renames : [];
      const password = typeof req.body?.password === 'string' ? req.body.password : undefined;
      const details = await renameEntriesInArchive(req.params.id, renames, password);
      res.json(details);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || '重命名失败' });
    }
  });

  // Run 7-Zip integrity test (`7za t`)
  app.post('/api/archives/:id/test', async (req, res) => {
    try {
      const password = typeof req.body?.password === 'string' ? req.body.password : undefined;
      const result = await testArchiveIntegrity(req.params.id, password);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || '完整性校验失败' });
    }
  });

  // Convert archive format (e.g. ZIP -> 7Z LZMA2, 7Z -> TAR.GZ)
  app.post('/api/archives/:id/convert', async (req, res) => {
    try {
      const result = await convertArchiveFormat(req.params.id, {
        targetFormat: String(req.body?.targetFormat || '7z') as ArchiveFormat,
        method: String(req.body?.method || 'LZMA2') as CompressionMethod,
        level: Number(req.body?.level ?? 7),
        solid: req.body?.solid !== false,
        sourcePassword: typeof req.body?.sourcePassword === 'string' ? req.body.sourcePassword : undefined,
        newPassword: typeof req.body?.newPassword === 'string' ? req.body.newPassword : undefined,
        encryptHeaders: Boolean(req.body?.encryptHeaders),
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || '格式转换失败' });
    }
  });

  // Update comment, AES-256 encryption, or repack repair
  app.post('/api/archives/:id/security', async (req, res) => {
    try {
      const archive = await updateArchiveCommentOrPassword(req.params.id, {
        comment: typeof req.body?.comment === 'string' ? req.body.comment : undefined,
        currentPassword: typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : undefined,
        newPassword: typeof req.body?.newPassword === 'string' ? req.body.newPassword : undefined,
        encryptHeaders: Boolean(req.body?.encryptHeaders),
        repackRepair: Boolean(req.body?.repackRepair),
      });
      res.json({ archive });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || '更新加密或注释失败' });
    }
  });

  // Compute MD5 / SHA-1 / SHA-256 / CRC32 hash for archive or archive entry
  app.post('/api/archives/:id/hash', async (req, res) => {
    try {
      const entryPath = typeof req.body?.entryPath === 'string' ? req.body.entryPath : undefined;
      const password = typeof req.body?.password === 'string' ? req.body.password : undefined;
      const result = await computeHashForTarget(req.params.id, entryPath, password);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || '计算哈希值失败' });
    }
  });

  // Compute MD5 / SHA-1 / SHA-256 / CRC32 hash for any uploaded local file
  app.post('/api/tools/hash-file', upload.single('file'), (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: '请选择需要校验的文件' });
        return;
      }
      const safeName = sanitizeUploadFilename(req.file.originalname);
      const result = computeHashForBuffer(req.file.buffer, safeName);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || '校验计算失败' });
    }
  });

  // Export complete open-source buildable Tauri + Rust Windows .exe installer source package
  app.get('/api/export/desktop-source', async (_req, res) => {
    try {
      const { buffer, filename } = await exportDesktopSourceZip();
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', encodeContentDisposition(filename));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message || '导出桌面源码包失败' });
    }
  });

  // Delete archive from workspace
  app.delete('/api/archives/:id', (req, res) => {
    try {
      deleteWorkspaceArchive(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || '删除压缩包失败' });
    }
  });

  // Vite dev middleware or production static assets
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build artifacts not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JiYa 7Z server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
