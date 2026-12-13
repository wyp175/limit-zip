import {
  CheckCircle2,
  Copy,
  Download,
  Hash,
  Image as ImageIcon,
  Layers,
  Lock,
  MonitorDown,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildEntryPreviewUrl,
  computeArchiveHash,
  computeUploadedFileHash,
  convertArchive,
  renameArchiveEntries,
  triggerBlobDownload,
  updateArchiveSecurity,
} from '../api/archiveClient';
import type {
  ArchiveDetails,
  ArchiveEntry,
  ArchiveFormat,
  BatchRenameRule,
  CompressionMethod,
  HashResult,
  ToolboxTab,
  WorkspaceArchive,
} from '../types/archive';
import {
  applyBatchRenameRules,
  computeSavingsPercent,
  formatBytes,
  isPreviewableImage,
} from '../utils/archiveUtils';

interface ToolboxModalProps {
  initialTab: ToolboxTab;
  archives: WorkspaceArchive[];
  openArchive: WorkspaceArchive | null;
  openArchiveEntries: ArchiveEntry[];
  archivePassword?: string;
  initialHashTarget?: { archiveId: string; entryPath?: string } | null;
  onClose: () => void;
  onArchiveCreated: (archive: WorkspaceArchive) => void;
  onArchiveUpdated: (archive: WorkspaceArchive) => void;
  onOpenArchiveRefreshed: (details: ArchiveDetails) => void;
}

interface CompressedImageItem {
  id: string;
  name: string;
  originalSize: number;
  compressedSize: number;
  width: number;
  height: number;
  blob: Blob;
  previewUrl: string;
}

export function ToolboxModal({
  initialTab,
  archives,
  openArchive,
  openArchiveEntries,
  archivePassword,
  initialHashTarget,
  onClose,
  onArchiveCreated,
  onArchiveUpdated,
  onOpenArchiveRefreshed,
}: ToolboxModalProps) {
  const [activeTab, setActiveTab] = useState<ToolboxTab>(initialTab);

  // 1. Format Convert state
  const [convertSourceId, setConvertSourceId] = useState<string>(
    openArchive?.id ?? archives[0]?.id ?? ''
  );
  const [targetFormat, setTargetFormat] = useState<ArchiveFormat>('7z');
  const [convertMethod, setConvertMethod] = useState<CompressionMethod>('LZMA2');
  const [convertLevel, setConvertLevel] = useState<number>(7);
  const [convertSolid, setConvertSolid] = useState<boolean>(true);
  const [convertLoading, setConvertLoading] = useState<boolean>(false);
  const [convertError, setConvertError] = useState<string>('');
  const [convertResult, setConvertResult] = useState<{
    newArchive: WorkspaceArchive;
    beforeSize: number;
    afterSize: number;
    durationMs: number;
  } | null>(null);

  // 2. Image Compressor state (browser Canvas real compression)
  const [imgQuality, setImgQuality] = useState<number>(78);
  const [imgMaxWidth, setImgMaxWidth] = useState<number>(1600);
  const [imgFormat, setImgFormat] = useState<'image/jpeg' | 'image/webp' | 'image/png'>('image/webp');
  const [imgItems, setImgItems] = useState<CompressedImageItem[]>([]);
  const [imgBusy, setImgBusy] = useState<boolean>(false);
  const imgInputRef = useRef<HTMLInputElement>(null);

  // 3. Hash Calculator state
  const [hashArchiveId, setHashArchiveId] = useState<string>(
    initialHashTarget?.archiveId ?? openArchive?.id ?? archives[0]?.id ?? ''
  );
  const [hashResult, setHashResult] = useState<HashResult | null>(null);
  const [hashCompare, setHashCompare] = useState<string>('');
  const [hashBusy, setHashBusy] = useState<boolean>(false);
  const [hashError, setHashError] = useState<string>('');
  const [copiedHash, setCopiedHash] = useState<string>('');
  const hashFileInputRef = useRef<HTMLInputElement>(null);

  // 4. Batch Rename state
  const [renameRule, setRenameRule] = useState<BatchRenameRule>({
    prefix: '',
    suffix: '',
    findText: '',
    replaceText: '',
    useNumbering: false,
    startNumber: 1,
    padDigits: 3,
    caseMode: 'keep',
  });
  const [renameBusy, setRenameBusy] = useState<boolean>(false);
  const [renameMessage, setRenameMessage] = useState<string>('');
  const [renameError, setRenameError] = useState<string>('');

  // 5. Security / Comment / Repair state
  const [secArchiveId, setSecArchiveId] = useState<string>(openArchive?.id ?? archives[0]?.id ?? '');
  const selectedSecArchive = archives.find((a) => a.id === secArchiveId) ?? null;
  const [secComment, setSecComment] = useState<string>(selectedSecArchive?.comment ?? '');
  const [secNewPassword, setSecNewPassword] = useState<string>('');
  const [secEncryptHeaders, setSecEncryptHeaders] = useState<boolean>(false);
  const [secBusy, setSecBusy] = useState<boolean>(false);
  const [secMsg, setSecMsg] = useState<string>('');
  const [secError, setSecError] = useState<string>('');

  useEffect(() => {
    if (selectedSecArchive) {
      setSecComment(selectedSecArchive.comment || '');
    }
  }, [selectedSecArchive]);

  // Auto-run hash when opened via right-click context menu
  useEffect(() => {
    if (initialTab === 'hash' && initialHashTarget) {
      setHashBusy(true);
      computeArchiveHash(initialHashTarget.archiveId, initialHashTarget.entryPath, archivePassword)
        .then((res) => setHashResult(res))
        .catch((err) => setHashError((err as Error).message))
        .finally(() => setHashBusy(false));
    }
  }, [archivePassword, initialHashTarget, initialTab]);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      for (const item of imgItems) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, [imgItems]);

  const renamePreviews = useMemo(
    () => applyBatchRenameRules(openArchiveEntries, renameRule),
    [openArchiveEntries, renameRule]
  );

  const handleRunConvert = async () => {
    if (!convertSourceId) return;
    setConvertError('');
    setConvertResult(null);
    setConvertLoading(true);
    try {
      const res = await convertArchive(convertSourceId, {
        targetFormat,
        method: convertMethod,
        level: convertLevel,
        solid: convertSolid,
        sourcePassword: archivePassword,
      });
      setConvertResult({
        newArchive: res.newArchive,
        beforeSize: res.beforeSize,
        afterSize: res.afterSize,
        durationMs: res.durationMs,
      });
      onArchiveCreated(res.newArchive);
    } catch (err) {
      setConvertError((err as Error).message || '转换失败');
    } finally {
      setConvertLoading(false);
    }
  };

  const compressImageBlob = async (file: Blob, name: string): Promise<CompressedImageItem> => {
    const bitmapUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`无法解析图片 ${name}`));
        el.src = bitmapUrl;
      });

      const scale = img.width > imgMaxWidth ? imgMaxWidth / img.width : 1;
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('浏览器不支持 Canvas 2D');
      ctx.drawImage(img, 0, 0, w, h);

      const outBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('图片编码失败'))),
          imgFormat,
          imgQuality / 100
        );
      });

      const ext = imgFormat === 'image/webp' ? 'webp' : imgFormat === 'image/png' ? 'png' : 'jpg';
      const outName = `${name.replace(/\.[^.]+$/, '')}_压缩.${ext}`;
      return {
        id: `${outName}_${Math.random().toString(36).slice(2, 7)}`,
        name: outName,
        originalSize: file.size,
        compressedSize: outBlob.size,
        width: w,
        height: h,
        blob: outBlob,
        previewUrl: URL.createObjectURL(outBlob),
      };
    } finally {
      URL.revokeObjectURL(bitmapUrl);
    }
  };

  const handleCompressLocalImages = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setImgBusy(true);
    try {
      const outputs: CompressedImageItem[] = [];
      for (const file of Array.from(fileList)) {
        if (!file.type.startsWith('image/')) continue;
        outputs.push(await compressImageBlob(file, file.name));
      }
      setImgItems((prev) => [...outputs, ...prev]);
    } finally {
      setImgBusy(false);
    }
  };

  const handleCompressFromOpenArchive = async () => {
    if (!openArchive) return;
    const images = openArchiveEntries.filter((e) => !e.isFolder && isPreviewableImage(e.name)).slice(0, 6);
    if (images.length === 0) return;
    setImgBusy(true);
    try {
      const outputs: CompressedImageItem[] = [];
      for (const entry of images) {
        const res = await fetch(buildEntryPreviewUrl(openArchive.id, entry.path, archivePassword));
        if (!res.ok) continue;
        const blob = await res.blob();
        outputs.push(await compressImageBlob(blob, entry.name));
      }
      setImgItems((prev) => [...outputs, ...prev]);
    } finally {
      setImgBusy(false);
    }
  };

  const handleComputeArchiveHash = async () => {
    if (!hashArchiveId) return;
    setHashError('');
    setHashBusy(true);
    try {
      const res = await computeArchiveHash(hashArchiveId, undefined, archivePassword);
      setHashResult(res);
    } catch (err) {
      setHashError((err as Error).message || '校验计算失败');
    } finally {
      setHashBusy(false);
    }
  };

  const handleUploadHashFile = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setHashError('');
    setHashBusy(true);
    try {
      const res = await computeUploadedFileHash(fileList[0]);
      setHashResult(res);
    } catch (err) {
      setHashError((err as Error).message || '文件哈希计算失败');
    } finally {
      setHashBusy(false);
    }
  };

  const handleApplyBatchRename = async () => {
    if (!openArchive) return;
    const changes = renamePreviews.filter((item) => item.changed && !item.conflict);
    if (changes.length === 0) {
      setRenameError('请设置重命名规则以产生有效变更');
      return;
    }
    setRenameError('');
    setRenameMessage('');
    setRenameBusy(true);
    try {
      const details = await renameArchiveEntries(
        openArchive.id,
        changes.map((c) => ({ from: c.originalPath, to: c.newPath })),
        archivePassword
      );
      onOpenArchiveRefreshed(details);
      setRenameMessage(`成功重命名 ${changes.length} 个包内文件`);
    } catch (err) {
      setRenameError((err as Error).message || '批量重命名失败');
    } finally {
      setRenameBusy(false);
    }
  };

  const handleApplySecurity = async (repackRepair: boolean) => {
    if (!secArchiveId) return;
    setSecError('');
    setSecMsg('');
    setSecBusy(true);
    try {
      const updated = await updateArchiveSecurity(secArchiveId, {
        comment: secComment,
        currentPassword: archivePassword,
        newPassword: secNewPassword ? secNewPassword : undefined,
        encryptHeaders: secEncryptHeaders,
        repackRepair,
      });
      onArchiveUpdated(updated);
      setSecNewPassword('');
      setSecMsg(
        repackRepair
          ? '压缩包已完成安全解压重构修复并重新封装'
          : secNewPassword
            ? '已应用 AES-256 加密并更新压缩包注释'
            : '压缩包注释已保存'
      );
    } catch (err) {
      setSecError((err as Error).message || '操作失败');
    } finally {
      setSecBusy(false);
    }
  };

  const hashMatchState = useMemo(() => {
    const clean = hashCompare.trim().toLowerCase();
    if (!clean || !hashResult) return null;
    if (clean === hashResult.md5.toLowerCase()) return 'MD5 完全一致';
    if (clean === hashResult.sha1.toLowerCase()) return 'SHA-1 完全一致';
    if (clean === hashResult.sha256.toLowerCase()) return 'SHA-256 完全一致';
    if (clean === hashResult.crc32.toLowerCase()) return 'CRC32 完全一致';
    return 'mismatch';
  }, [hashCompare, hashResult]);

  const TABS: Array<{ id: ToolboxTab; label: string; icon: React.ReactNode }> = [
    { id: 'convert', label: '格式转换', icon: <Layers className="w-4 h-4" /> },
    { id: 'image', label: '图片压缩', icon: <ImageIcon className="w-4 h-4" /> },
    { id: 'hash', label: 'MD5/SHA256校验', icon: <Hash className="w-4 h-4" /> },
    { id: 'rename', label: '批量重命名', icon: <Pencil className="w-4 h-4" /> },
    { id: 'security', label: '加密/注释/修复', icon: <Lock className="w-4 h-4" /> },
    { id: 'build-exe', label: '打包 EXE 源码', icon: <MonitorDown className="w-4 h-4" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="toolbox-modal-title"
    >
      <div className="w-full max-w-4xl bg-white rounded-xl border border-[#CBD8E8] shadow-xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-gradient-to-r from-[#EAF3FE] to-[#F5F9FF] border-b border-[#D8E4F2]">
          <h2 id="toolbox-modal-title" className="text-base font-semibold text-slate-900">
            好压实用工具箱
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭工具箱"
            className="p-1 rounded text-slate-500 hover:bg-white hover:text-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center gap-1 px-4 pt-2.5 border-b border-[#DCE5F0] bg-[#F8FAFD] overflow-x-auto" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === t.id
                  ? 'border-[#188AE2] text-[#1472BC] bg-white rounded-t-md'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* TAB 1: FORMAT CONVERSION */}
          {activeTab === 'convert' && (
            <div className="space-y-5">
              <p className="text-xs text-slate-600">
                支持将 RAR (RAR4/RAR5)、ZIP、7Z、TAR.GZ 等常见压缩包无损解包并重新压制为目标格式。推荐将 RAR / ZIP 转为 7Z (LZMA2 固实压缩) 以显著缩小体积。
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="convert-source-select" className="block text-xs font-semibold text-slate-700 mb-1">
                    选择源压缩包
                  </label>
                  <select
                    id="convert-source-select"
                    value={convertSourceId}
                    onChange={(e) => setConvertSourceId(e.target.value)}
                    className="w-full h-9 px-2.5 text-sm border border-[#CBD8E8] rounded-md bg-white"
                  >
                    {archives.map((arc) => (
                      <option key={arc.id} value={arc.id}>
                        {arc.name} ({formatBytes(arc.size)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="convert-format-select" className="block text-xs font-semibold text-slate-700 mb-1">
                    目标压缩格式
                  </label>
                  <select
                    id="convert-format-select"
                    value={targetFormat}
                    onChange={(e) => {
                      const fmt = e.target.value as ArchiveFormat;
                      setTargetFormat(fmt);
                      if (fmt === '7z') setConvertMethod('LZMA2');
                      else if (fmt === 'zip' || fmt === 'tar.gz') setConvertMethod('Deflate');
                      else if (fmt === 'tar.bz2') setConvertMethod('BZip2');
                      else if (fmt === 'tar.xz') setConvertMethod('LZMA2');
                    }}
                    className="w-full h-9 px-2.5 text-sm border border-[#CBD8E8] rounded-md bg-white"
                  >
                    <option value="7z">7z (高压缩比 · LZMA2)</option>
                    <option value="zip">zip (全平台通用)</option>
                    <option value="tar.gz">tar.gz (Linux 标准)</option>
                    <option value="tar.xz">tar.xz (极小归档)</option>
                    <option value="tar.bz2">tar.bz2</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="convert-level-select" className="block text-xs font-semibold text-slate-700 mb-1">
                    压缩强度
                  </label>
                  <select
                    id="convert-level-select"
                    value={convertLevel}
                    onChange={(e) => setConvertLevel(Number(e.target.value))}
                    className="w-full h-9 px-2.5 text-sm border border-[#CBD8E8] rounded-md bg-white"
                  >
                    <option value={1}>1 - 快速</option>
                    <option value={5}>5 - 标准</option>
                    <option value={7}>7 - 高压缩 (推荐)</option>
                    <option value={9}>9 - 极限最小</option>
                  </select>
                </div>

                <div className="flex items-end pb-1.5">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={convertSolid}
                      disabled={targetFormat !== '7z'}
                      onChange={(e) => setConvertSolid(e.target.checked)}
                      className="rounded border-slate-300 text-[#188AE2]"
                    />
                    <span>启用 7z 固实压缩流</span>
                  </label>
                </div>
              </div>

              <button
                type="button"
                disabled={convertLoading || !convertSourceId}
                onClick={handleRunConvert}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold bg-[#188AE2] text-white rounded-md hover:bg-[#1374C0] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${convertLoading ? 'animate-spin' : ''}`} />
                <span>{convertLoading ? '正在转换格式...' : '开始转换并保存到工作区'}</span>
              </button>

              {convertError && (
                <div className="p-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-md">
                  {convertError}
                </div>
              )}

              {convertResult && (
                <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-lg space-y-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>转换完成：{convertResult.newArchive.name}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-4 pt-1 text-xs font-mono tabular-nums">
                    <div>
                      <div className="text-slate-500">转换前体积</div>
                      <div className="text-sm font-semibold text-slate-800 mt-0.5">
                        {formatBytes(convertResult.beforeSize)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">转换后体积</div>
                      <div className="text-sm font-semibold text-emerald-700 mt-0.5">
                        {formatBytes(convertResult.afterSize)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">体积变化 / 耗时</div>
                      <div className="text-sm font-semibold text-slate-800 mt-0.5">
                        {computeSavingsPercent(convertResult.beforeSize, convertResult.afterSize) >= 0
                          ? `节省 ${computeSavingsPercent(convertResult.beforeSize, convertResult.afterSize)}%`
                          : `增加 ${Math.abs(computeSavingsPercent(convertResult.beforeSize, convertResult.afterSize))}%`}{' '}
                        · {convertResult.durationMs}ms
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: IMAGE COMPRESSOR */}
          {activeTab === 'image' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-600">
                  好压同款批量图片瘦身工具：纯浏览器本地高清重编码，支持 JPEG / WebP / PNG 实时对比压缩率。
                </p>
                <div className="flex items-center gap-2">
                  {openArchive &&
                    openArchiveEntries.some((e) => !e.isFolder && isPreviewableImage(e.name)) && (
                      <button
                        type="button"
                        disabled={imgBusy}
                        onClick={handleCompressFromOpenArchive}
                        className="px-3 py-1.5 text-xs font-medium bg-[#EEF5FD] text-[#1472BC] rounded-md hover:bg-[#DFEEFD] cursor-pointer"
                      >
                        压缩当前包内图片
                      </button>
                    )}
                  <button
                    type="button"
                    disabled={imgBusy}
                    onClick={() => imgInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#188AE2] text-white rounded-md hover:bg-[#1374C0] cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>选择本地图片</span>
                  </button>
                  <input
                    ref={imgInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      handleCompressLocalImages(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-3.5 bg-[#F8FAFD] border border-[#E1EBF5] rounded-lg">
                <div>
                  <label htmlFor="img-quality-range" className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                    <span>画质保留</span>
                    <span className="font-mono tabular-nums text-[#1472BC]">{imgQuality}%</span>
                  </label>
                  <input
                    id="img-quality-range"
                    type="range"
                    min={20}
                    max={95}
                    value={imgQuality}
                    onChange={(e) => setImgQuality(Number(e.target.value))}
                    className="w-full accent-[#188AE2]"
                  />
                </div>
                <div>
                  <label htmlFor="img-max-width" className="block text-xs font-semibold text-slate-700 mb-1">
                    最大宽度限制 (px)
                  </label>
                  <select
                    id="img-max-width"
                    value={imgMaxWidth}
                    onChange={(e) => setImgMaxWidth(Number(e.target.value))}
                    className="w-full h-8 px-2 text-xs border border-[#CBD8E8] rounded bg-white"
                  >
                    <option value={4096}>保持原始尺寸 (最高 4096px)</option>
                    <option value={1920}>1920px (高清展示)</option>
                    <option value={1600}>1600px (推荐)</option>
                    <option value={1080}>1080px (社交媒体)</option>
                    <option value={800}>800px (网页轻量化)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="img-output-format" className="block text-xs font-semibold text-slate-700 mb-1">
                    输出格式
                  </label>
                  <select
                    id="img-output-format"
                    value={imgFormat}
                    onChange={(e) =>
                      setImgFormat(e.target.value as 'image/jpeg' | 'image/webp' | 'image/png')
                    }
                    className="w-full h-8 px-2 text-xs border border-[#CBD8E8] rounded bg-white"
                  >
                    <option value="image/webp">WebP (体积最小 · 推荐)</option>
                    <option value="image/jpeg">JPEG (全平台兼容)</option>
                    <option value="image/png">PNG (无损透明)</option>
                  </select>
                </div>
              </div>

              {imgItems.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-[#CBD8E8] rounded-lg">
                  {imgBusy ? '正在压缩图片...' : '点击上方「选择本地图片」或「压缩当前包内图片」立即体验图片瘦身'}
                </div>
              ) : (
                <div className="border border-[#DCE5F0] rounded-lg divide-y divide-slate-100">
                  {imgItems.map((item) => {
                    const saved = computeSavingsPercent(item.originalSize, item.compressedSize);
                    return (
                      <div key={item.id} className="flex items-center justify-between gap-3 p-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={item.previewUrl}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="w-12 h-9 rounded object-cover border border-slate-200 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-800 truncate">{item.name}</div>
                            <div className="text-[11px] font-mono tabular-nums text-slate-500">
                              {item.width}×{item.height} · {formatBytes(item.originalSize)} →{' '}
                              <span className="text-emerald-700 font-semibold">
                                {formatBytes(item.compressedSize)}
                              </span>{' '}
                              ({saved >= 0 ? `节省 ${saved}%` : `+${Math.abs(saved)}%`})
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => triggerBlobDownload(item.blob, item.name)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded cursor-pointer shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>下载</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: MD5 / SHA-256 / CRC32 HASH */}
          {activeTab === 'hash' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[220px]">
                  <label htmlFor="hash-archive-select" className="block text-xs font-semibold text-slate-700 mb-1">
                    选择工作区压缩包计算校验值
                  </label>
                  <select
                    id="hash-archive-select"
                    value={hashArchiveId}
                    onChange={(e) => setHashArchiveId(e.target.value)}
                    className="w-full h-9 px-2.5 text-sm border border-[#CBD8E8] rounded-md bg-white"
                  >
                    {archives.map((arc) => (
                      <option key={arc.id} value={arc.id}>
                        {arc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  disabled={hashBusy || !hashArchiveId}
                  onClick={handleComputeArchiveHash}
                  className="h-9 px-4 text-xs font-semibold bg-[#188AE2] text-white rounded-md hover:bg-[#1374C0] cursor-pointer"
                >
                  {hashBusy ? '计算中...' : '计算校验值'}
                </button>
                <button
                  type="button"
                  disabled={hashBusy}
                  onClick={() => hashFileInputRef.current?.click()}
                  className="h-9 px-4 text-xs font-medium bg-[#EEF5FD] text-[#1472BC] border border-[#C6DDF7] rounded-md hover:bg-[#E1EFFD] cursor-pointer"
                >
                  上传本地文件校验
                </button>
                <input
                  ref={hashFileInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    handleUploadHashFile(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>

              {hashError && (
                <div className="p-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-md">
                  {hashError}
                </div>
              )}

              {hashResult && (
                <div className="border border-[#DCE5F0] rounded-lg p-4 space-y-3 bg-[#FAFBFD]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">{hashResult.targetName}</span>
                    <span className="font-mono tabular-nums text-slate-500">{formatBytes(hashResult.size)}</span>
                  </div>

                  {(
                    [
                      ['MD5', hashResult.md5],
                      ['SHA-1', hashResult.sha1],
                      ['SHA-256', hashResult.sha256],
                      ['CRC32', hashResult.crc32],
                    ] as const
                  ).map(([label, val]) => (
                    <div key={label} className="flex items-center gap-3 text-xs">
                      <span className="w-16 font-semibold text-slate-600 shrink-0">{label}</span>
                      <code className="flex-1 px-2.5 py-1.5 bg-white border border-[#E2EAF4] rounded font-mono text-[12px] text-slate-800 break-all">
                        {val}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(val);
                          setCopiedHash(label);
                          setTimeout(() => setCopiedHash(''), 1500);
                        }}
                        className="px-2.5 py-1.5 text-xs bg-white border border-[#DCE5F0] rounded hover:bg-slate-50 cursor-pointer shrink-0 inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{copiedHash === label ? '已复制' : '复制'}</span>
                      </button>
                    </div>
                  ))}

                  <div className="pt-2 border-t border-[#E4ECF5]">
                    <label htmlFor="hash-compare-input" className="block text-xs font-semibold text-slate-700 mb-1">
                      粘贴官方校验值自动比对
                    </label>
                    <input
                      id="hash-compare-input"
                      type="text"
                      value={hashCompare}
                      onChange={(e) => setHashCompare(e.target.value)}
                      placeholder="粘贴 MD5 / SHA-1 / SHA-256 / CRC32 字符串进行核验..."
                      className="w-full h-8.5 px-3 text-xs font-mono border border-[#CBD8E8] rounded-md bg-white"
                    />
                    {hashMatchState && (
                      <div
                        className={`mt-2 text-xs font-semibold ${
                          hashMatchState === 'mismatch' ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {hashMatchState === 'mismatch'
                          ? '校验值不匹配，请核对文件完整性'
                          : `验证通过：${hashMatchState}`}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: BATCH RENAME INSIDE ARCHIVE */}
          {activeTab === 'rename' && (
            <div className="space-y-4">
              {!openArchive ? (
                <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-[#CBD8E8] rounded-lg">
                  请先在主界面双击打开一个压缩包，再使用批量重命名工具对包内文件统一改名。
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">统一前缀</label>
                      <input
                        type="text"
                        value={renameRule.prefix}
                        onChange={(e) => setRenameRule((r) => ({ ...r, prefix: e.target.value }))}
                        placeholder="如：v2_"
                        className="w-full h-8.5 px-2.5 text-xs border border-[#CBD8E8] rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">统一后缀</label>
                      <input
                        type="text"
                        value={renameRule.suffix}
                        onChange={(e) => setRenameRule((r) => ({ ...r, suffix: e.target.value }))}
                        placeholder="如：_final"
                        className="w-full h-8.5 px-2.5 text-xs border border-[#CBD8E8] rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">查找字符</label>
                      <input
                        type="text"
                        value={renameRule.findText}
                        onChange={(e) => setRenameRule((r) => ({ ...r, findText: e.target.value }))}
                        placeholder="要替换的文字"
                        className="w-full h-8.5 px-2.5 text-xs border border-[#CBD8E8] rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">替换为</label>
                      <input
                        type="text"
                        value={renameRule.replaceText}
                        onChange={(e) => setRenameRule((r) => ({ ...r, replaceText: e.target.value }))}
                        placeholder="新文字"
                        className="w-full h-8.5 px-2.5 text-xs border border-[#CBD8E8] rounded"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={renameRule.useNumbering}
                        onChange={(e) => setRenameRule((r) => ({ ...r, useNumbering: e.target.checked }))}
                        className="rounded border-slate-300 text-[#188AE2]"
                      />
                      <span>追加递增序号 (001, 002...)</span>
                    </label>
                    <select
                      aria-label="文件名大小写转换"
                      value={renameRule.caseMode}
                      onChange={(e) =>
                        setRenameRule((r) => ({ ...r, caseMode: e.target.value as 'keep' | 'lower' | 'upper' }))
                      }
                      className="h-8 px-2 border border-[#CBD8E8] rounded bg-white text-xs"
                    >
                      <option value="keep">保持原大小写</option>
                      <option value="lower">全部小写</option>
                      <option value="upper">全部大写</option>
                    </select>
                    <button
                      type="button"
                      disabled={renameBusy}
                      onClick={handleApplyBatchRename}
                      className="ml-auto px-4 py-1.5 text-xs font-semibold bg-[#188AE2] text-white rounded-md hover:bg-[#1374C0] disabled:opacity-50 cursor-pointer"
                    >
                      {renameBusy ? '正在改名...' : '应用批量重命名'}
                    </button>
                  </div>

                  {renameError && (
                    <div className="p-2.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded">
                      {renameError}
                    </div>
                  )}
                  {renameMessage && (
                    <div className="p-2.5 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded">
                      {renameMessage}
                    </div>
                  )}

                  <div className="max-h-56 overflow-y-auto border border-[#DCE5F0] rounded-lg">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#F4F7FB] border-b border-[#DCE5F0] text-slate-600 sticky top-0">
                        <tr>
                          <th className="py-2 px-3">原文件名</th>
                          <th className="py-2 px-3">改名后预览</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {renamePreviews.map((item) => (
                          <tr key={item.originalPath}>
                            <td className="py-1.5 px-3 font-mono text-slate-600">{item.originalPath}</td>
                            <td
                              className={`py-1.5 px-3 font-mono ${
                                item.conflict
                                  ? 'text-rose-600 font-semibold'
                                  : item.changed
                                    ? 'text-[#1472BC] font-semibold'
                                    : 'text-slate-400'
                              }`}
                            >
                              {item.newPath}
                              {item.conflict ? ' (名称冲突)' : ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 5: SECURITY / COMMENT / REPAIR */}
          {activeTab === 'security' && (
            <div className="space-y-4">
              <div>
                <label htmlFor="sec-archive-select" className="block text-xs font-semibold text-slate-700 mb-1">
                  目标压缩包
                </label>
                <select
                  id="sec-archive-select"
                  value={secArchiveId}
                  onChange={(e) => setSecArchiveId(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm border border-[#CBD8E8] rounded-md bg-white"
                >
                  {archives.map((arc) => (
                    <option key={arc.id} value={arc.id}>
                      {arc.name} ({arc.format})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sec-comment-textarea" className="block text-xs font-semibold text-slate-700 mb-1">
                  压缩包注释
                </label>
                <textarea
                  id="sec-comment-textarea"
                  rows={3}
                  value={secComment}
                  onChange={(e) => setSecComment(e.target.value)}
                  placeholder="输入压缩包版本说明、版权信息或解压提示..."
                  className="w-full p-2.5 text-xs border border-[#CBD8E8] rounded-md focus:outline-none focus:border-[#188AE2]"
                />
              </div>

              <div className="p-3.5 bg-[#F8FAFD] border border-[#E1EBF5] rounded-lg space-y-2.5">
                <div className="text-xs font-semibold text-slate-800">设置或修改 AES-256 密码（留空则仅保存注释）</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <input
                    type="password"
                    value={secNewPassword}
                    onChange={(e) => setSecNewPassword(e.target.value)}
                    placeholder="输入新密码以启用 AES-256 加密"
                    aria-label="新 AES-256 密码"
                    className="h-8.5 px-3 text-xs border border-[#CBD8E8] rounded-md bg-white"
                  />
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={secEncryptHeaders}
                      disabled={!secNewPassword}
                      onChange={(e) => setSecEncryptHeaders(e.target.checked)}
                      className="rounded border-slate-300 text-[#188AE2]"
                    />
                    <span>同时加密目录头 (仅 .7z)</span>
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={secBusy || !secArchiveId}
                  onClick={() => handleApplySecurity(false)}
                  className="px-4 py-2 text-xs font-semibold bg-[#188AE2] text-white rounded-md hover:bg-[#1374C0] disabled:opacity-50 cursor-pointer"
                >
                  {secBusy ? '处理中...' : '保存注释与加密设置'}
                </button>
                <button
                  type="button"
                  disabled={secBusy || !secArchiveId}
                  onClick={() => handleApplySecurity(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-teal-50 text-teal-800 border border-teal-200 rounded-md hover:bg-teal-100 disabled:opacity-50 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>执行重构修复 (Rebuild Archive)</span>
                </button>
              </div>

              {secError && (
                <div className="p-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-md">
                  {secError}
                </div>
              )}
              {secMsg && (
                <div className="p-3 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md">
                  {secMsg}
                </div>
              )}
            </div>
          )}

          {/* TAB 6: OPEN-SOURCE WINDOWS EXE BUILDER & RUST-ANYTHING */}
          {activeTab === 'build-exe' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-[#EEF5FD] border border-[#C6DDF7] rounded-lg">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-slate-900">
                    完整开源桌面源码（Tauri v2 + Rust + 7-Zip + Windows NSIS .exe 安装程序）
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    已内置 Rust 原生压缩引擎、Windows 右键菜单注册脚本、GitHub Actions 云端自动编译 .exe 工作流，以及 rust-anything 迁移校验配置。
                  </p>
                </div>
                <a
                  href="/api/export/desktop-source"
                  download="极压7Z_开源桌面源码_Tauri_Rust_EXE.zip"
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#188AE2] text-white rounded-lg hover:bg-[#1374C0] transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>下载开源源码包 (.zip)</span>
                </a>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 border border-[#DCE5F0] rounded-lg space-y-2">
                  <div className="text-xs font-semibold text-slate-900">方式一：GitHub Actions 云端零配置生成 .exe</div>
                  <ol className="text-xs text-slate-600 space-y-1.5 list-decimal pl-4 leading-relaxed">
                    <li>下载源码包并推送至你的 GitHub 仓库 <code className="font-mono text-slate-800">main</code> 分支</li>
                    <li>打开 Actions 运行 <code className="font-mono text-slate-800">Build Windows EXE Installer</code></li>
                    <li>自动打包官方 <code className="font-mono text-slate-800">7z.exe + 7z.dll</code>（支持 RAR5 / 7Z / ZIP / ISO）</li>
                    <li>直接下载生成的 <code className="font-mono text-slate-800">极压 7Z_1.0.0_x64-setup.exe</code></li>
                  </ol>
                </div>

                <div className="p-4 border border-[#DCE5F0] rounded-lg space-y-2">
                  <div className="text-xs font-semibold text-slate-900">方式二：Windows 本机命令行一键打包 .exe</div>
                  <pre className="p-3 bg-slate-900 text-slate-100 rounded-md font-mono text-[11px] overflow-x-auto leading-relaxed">{`npm install
npm install -D @tauri-apps/cli@2
npx tauri build --bundles nsis`}</pre>
                  <p className="text-[11px] text-slate-500">
                    安装程序自动注册好压同款右键菜单，卸载时自动清理注册表项。
                  </p>
                </div>
              </div>

              <div className="p-4 bg-[#FAFBFD] border border-[#DCE5F0] rounded-lg space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Terminal className="w-3.5 h-3.5 text-[#188AE2]" aria-hidden="true" />
                  <span>配合 erkamyaman/rust-anything 渐进式迁移并验证 Rust 行为一致性</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  项目根目录已附带 <code className="font-mono text-slate-800">rust-anything.json</code>，已将 TypeScript 解析层与 <code className="font-mono text-slate-800">src-tauri/src/archive_engine.rs</code> 保持函数级对齐，可直接用 rust-anything 录制回放并把更多热点逻辑迁移为原生 Rust：
                </p>
                <pre className="p-3 bg-slate-900 text-slate-100 rounded-md font-mono text-[11px] overflow-x-auto leading-relaxed">{`cargo install rust-anything
rust-anything doctor
rust-anything analyze .
rust-anything next src-tauri`}</pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
