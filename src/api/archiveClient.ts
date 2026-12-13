import type {
  ArchiveDetails,
  ArchiveFormat,
  CompressionMethod,
  CompressOptions,
  HashResult,
  IntegrityTestResult,
  WorkspaceArchive,
} from '../types/archive';

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `请求失败 (${res.status})`);
  }
  return data as T;
}

export async function fetchWorkspaceArchives(): Promise<WorkspaceArchive[]> {
  const res = await fetch('/api/archives');
  const data = await parseJsonOrThrow<{ archives: WorkspaceArchive[] }>(res);
  return data.archives;
}

export async function restoreSeedArchives(): Promise<WorkspaceArchive[]> {
  const res = await fetch('/api/archives/seed', { method: 'POST' });
  const data = await parseJsonOrThrow<{ archives: WorkspaceArchive[] }>(res);
  return data.archives;
}

export async function fetchArchiveDetails(archiveId: string, password?: string): Promise<ArchiveDetails> {
  const params = new URLSearchParams();
  if (password) params.set('password', password);
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`/api/archives/${encodeURIComponent(archiveId)}${query}`);
  return parseJsonOrThrow<ArchiveDetails>(res);
}

export async function uploadExistingArchive(file: File): Promise<WorkspaceArchive> {
  const form = new FormData();
  form.append('archive', file);
  const res = await fetch('/api/archives/import', {
    method: 'POST',
    body: form,
  });
  const data = await parseJsonOrThrow<{ archive: WorkspaceArchive }>(res);
  return data.archive;
}

export async function createNewArchive(
  files: File[],
  options: CompressOptions
): Promise<WorkspaceArchive> {
  const form = new FormData();
  const relPaths: string[] = [];
  for (const file of files) {
    form.append('files', file);
    const webkitPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    relPaths.push(webkitPath && webkitPath.length > 0 ? webkitPath : file.name);
  }
  form.append('relativePaths', JSON.stringify(relPaths));
  form.append('archiveName', options.archiveName);
  form.append('format', options.format);
  form.append('method', options.method);
  form.append('level', String(options.level));
  form.append('solid', String(options.solid));
  form.append('password', options.password);
  form.append('encryptHeaders', String(options.encryptHeaders));
  form.append('comment', options.comment);

  const res = await fetch('/api/archives/create', {
    method: 'POST',
    body: form,
  });
  const data = await parseJsonOrThrow<{ archive: WorkspaceArchive }>(res);
  return data.archive;
}

export async function addFilesToExistingArchive(
  archiveId: string,
  files: File[],
  targetFolder: string,
  password?: string
): Promise<ArchiveDetails> {
  const form = new FormData();
  for (const file of files) {
    form.append('files', file);
  }
  form.append('targetFolder', targetFolder);
  if (password) form.append('password', password);

  const res = await fetch(`/api/archives/${encodeURIComponent(archiveId)}/add`, {
    method: 'POST',
    body: form,
  });
  return parseJsonOrThrow<ArchiveDetails>(res);
}

export function buildEntryPreviewUrl(archiveId: string, entryPath: string, password?: string): string {
  const params = new URLSearchParams({ path: entryPath });
  if (password) params.set('password', password);
  return `/api/archives/${encodeURIComponent(archiveId)}/preview?${params.toString()}`;
}

export async function fetchEntryTextPreview(
  archiveId: string,
  entryPath: string,
  password?: string
): Promise<string> {
  const url = buildEntryPreviewUrl(archiveId, entryPath, password);
  const res = await fetch(url);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || '读取文件内容失败');
  }
  return res.text();
}

export async function extractAndDownload(
  archiveId: string,
  paths: string[],
  fallbackName: string,
  password?: string
): Promise<void> {
  const res = await fetch(`/api/archives/${encodeURIComponent(archiveId)}/extract`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paths, password }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || '解压下载失败');
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const asciiMatch = disposition.match(/filename="([^"]+)"/i);
  const fileName = utf8Match
    ? decodeURIComponent(utf8Match[1])
    : asciiMatch
      ? asciiMatch[1]
      : fallbackName;

  triggerBlobDownload(blob, fileName);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadWholeArchive(archiveId: string): void {
  const a = document.createElement('a');
  a.href = `/api/archives/${encodeURIComponent(archiveId)}/download`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function deleteArchiveEntries(
  archiveId: string,
  paths: string[],
  password?: string
): Promise<ArchiveDetails> {
  const res = await fetch(`/api/archives/${encodeURIComponent(archiveId)}/delete-entries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paths, password }),
  });
  return parseJsonOrThrow<ArchiveDetails>(res);
}

export async function renameArchiveEntries(
  archiveId: string,
  renames: Array<{ from: string; to: string }>,
  password?: string
): Promise<ArchiveDetails> {
  const res = await fetch(`/api/archives/${encodeURIComponent(archiveId)}/rename`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ renames, password }),
  });
  return parseJsonOrThrow<ArchiveDetails>(res);
}

export async function runIntegrityTest(
  archiveId: string,
  password?: string
): Promise<IntegrityTestResult> {
  const res = await fetch(`/api/archives/${encodeURIComponent(archiveId)}/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return parseJsonOrThrow<IntegrityTestResult>(res);
}

export async function convertArchive(
  archiveId: string,
  payload: {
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
  const res = await fetch(`/api/archives/${encodeURIComponent(archiveId)}/convert`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function updateArchiveSecurity(
  archiveId: string,
  payload: {
    comment?: string;
    currentPassword?: string;
    newPassword?: string;
    encryptHeaders?: boolean;
    repackRepair?: boolean;
  }
): Promise<WorkspaceArchive> {
  const res = await fetch(`/api/archives/${encodeURIComponent(archiveId)}/security`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ archive: WorkspaceArchive }>(res);
  return data.archive;
}

export async function computeArchiveHash(
  archiveId: string,
  entryPath?: string,
  password?: string
): Promise<HashResult> {
  const res = await fetch(`/api/archives/${encodeURIComponent(archiveId)}/hash`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entryPath, password }),
  });
  return parseJsonOrThrow<HashResult>(res);
}

export async function computeUploadedFileHash(file: File): Promise<HashResult> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch('/api/tools/hash-file', {
    method: 'POST',
    body: form,
  });
  return parseJsonOrThrow<HashResult>(res);
}

export async function removeWorkspaceArchive(archiveId: string): Promise<void> {
  const res = await fetch(`/api/archives/${encodeURIComponent(archiveId)}`, {
    method: 'DELETE',
  });
  await parseJsonOrThrow<{ ok: boolean }>(res);
}
