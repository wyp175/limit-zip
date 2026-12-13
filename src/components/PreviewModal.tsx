import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ZoomIn,
  ZoomOut,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { buildEntryPreviewUrl, fetchEntryTextPreview } from '../api/archiveClient';
import type { ArchiveEntry } from '../types/archive';
import {
  computeCompressionRatio,
  formatBytes,
  isPreviewableImage,
  isPreviewableText,
} from '../utils/archiveUtils';

interface PreviewModalProps {
  archiveId: string;
  archivePassword?: string;
  entry: ArchiveEntry;
  allImageEntries: ArchiveEntry[];
  onSelectEntry: (entry: ArchiveEntry) => void;
  onDownloadEntry: (entryPath: string) => void;
  onClose: () => void;
}

export function PreviewModal({
  archiveId,
  archivePassword,
  entry,
  allImageEntries,
  onSelectEntry,
  onDownloadEntry,
  onClose,
}: PreviewModalProps) {
  const isImage = isPreviewableImage(entry.name);
  const isText = isPreviewableText(entry.name);

  const [textContent, setTextContent] = useState<string>('');
  const [textLoading, setTextLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [zoomed, setZoomed] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const imageIndex = isImage ? allImageEntries.findIndex((img) => img.path === entry.path) : -1;
  const hasPrev = isImage && imageIndex > 0;
  const hasNext = isImage && imageIndex >= 0 && imageIndex < allImageEntries.length - 1;

  useEffect(() => {
    setZoomed(false);
    setError('');
    if (!isText) {
      setTextContent('');
      return;
    }

    let cancelled = false;
    setTextLoading(true);
    fetchEntryTextPreview(archiveId, entry.path, archivePassword)
      .then((txt) => {
        if (!cancelled) setTextContent(txt);
      })
      .catch((err) => {
        if (!cancelled) setError((err as Error).message || '无法加载文件预览');
      })
      .finally(() => {
        if (!cancelled) setTextLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [archiveId, archivePassword, entry.path, isText]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (isImage && e.key === 'ArrowLeft' && hasPrev) {
        onSelectEntry(allImageEntries[imageIndex - 1]);
      }
      if (isImage && e.key === 'ArrowRight' && hasNext) {
        onSelectEntry(allImageEntries[imageIndex + 1]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [allImageEntries, hasNext, hasPrev, imageIndex, isImage, onClose, onSelectEntry]);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(textContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#0E1726]/95 text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-label={`闪电预览 ${entry.name}`}
    >
      {/* Top Bar */}
      <div className="shrink-0 flex items-center justify-between gap-4 px-5 py-3 bg-[#152236] border-b border-slate-700/70">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-white truncate">{entry.name}</div>
          <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5 flex items-center gap-2">
            <span>{entry.path}</span>
            <span aria-hidden="true">·</span>
            <span>原始 {formatBytes(entry.size)}</span>
            <span aria-hidden="true">·</span>
            <span>压缩后 {formatBytes(entry.packedSize)} ({computeCompressionRatio(entry.size, entry.packedSize)}%)</span>
            {isImage && allImageEntries.length > 1 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-sky-300">
                  第 {imageIndex + 1} / {allImageEntries.length} 张包内图片
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isImage && (
            <button
              type="button"
              onClick={() => setZoomed((z) => !z)}
              aria-label={zoomed ? '适应窗口' : '放大查看'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md cursor-pointer"
            >
              {zoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
              <span>{zoomed ? '适应窗口' : '放大查看'}</span>
            </button>
          )}
          {isText && !textLoading && !error && (
            <button
              type="button"
              onClick={handleCopyText}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? '已复制' : '复制全文'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onDownloadEntry(entry.path)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#188AE2] hover:bg-[#1374C0] text-white rounded-md cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>解压下载</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭预览"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Preview Stage */}
      <div className="flex-1 min-h-0 relative flex items-center justify-center overflow-auto p-6">
        {isImage ? (
          <>
            {hasPrev && (
              <button
                type="button"
                onClick={() => onSelectEntry(allImageEntries[imageIndex - 1])}
                aria-label="上一张包内图片"
                className="fixed left-5 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-slate-900/80 border border-slate-600 text-white hover:bg-[#188AE2] hover:border-[#188AE2] flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            <img
              src={buildEntryPreviewUrl(archiveId, entry.path, archivePassword)}
              alt={entry.name}
              referrerPolicy="no-referrer"
              className={`rounded-lg shadow-2xl transition-transform duration-200 ${
                zoomed ? 'max-w-none w-auto scale-100' : 'max-w-full max-h-full object-contain'
              }`}
            />

            {hasNext && (
              <button
                type="button"
                onClick={() => onSelectEntry(allImageEntries[imageIndex + 1])}
                aria-label="下一张包内图片"
                className="fixed right-5 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-slate-900/80 border border-slate-600 text-white hover:bg-[#188AE2] hover:border-[#188AE2] flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </>
        ) : isText ? (
          <div className="w-full max-w-4xl h-full bg-[#111B2B] border border-slate-700/80 rounded-lg overflow-auto p-5">
            {textLoading ? (
              <div className="text-sm text-slate-400">正在从压缩流实时解压读取...</div>
            ) : error ? (
              <div className="text-sm text-rose-400">{error}</div>
            ) : (
              <pre className="text-[13px] leading-relaxed font-mono text-slate-100 whitespace-pre-wrap break-words">
                {textContent}
              </pre>
            )}
          </div>
        ) : (
          <div className="text-center space-y-3">
            <p className="text-sm text-slate-300">该文件类型暂不支持直接内嵌预览</p>
            <button
              type="button"
              onClick={() => onDownloadEntry(entry.path)}
              className="px-4 py-2 text-xs font-semibold bg-[#188AE2] text-white rounded-md hover:bg-[#1374C0] cursor-pointer"
            >
              直接解压下载到本地查看
            </button>
          </div>
        )}
      </div>

      {/* Bottom Filmstrip for HaoZip Lightning Image Browsing */}
      {isImage && allImageEntries.length > 1 && (
        <div className="shrink-0 bg-[#152236] border-t border-slate-700/70 px-4 py-2.5 flex items-center justify-center gap-2 overflow-x-auto">
          {allImageEntries.map((img) => {
            const active = img.path === entry.path;
            return (
              <button
                key={img.path}
                type="button"
                onClick={() => onSelectEntry(img)}
                title={img.name}
                className={`w-16 h-12 rounded overflow-hidden border-2 shrink-0 transition-all cursor-pointer ${
                  active ? 'border-[#38BDF8] scale-105' : 'border-transparent opacity-65 hover:opacity-100'
                }`}
              >
                <img
                  src={buildEntryPreviewUrl(archiveId, img.path, archivePassword)}
                  alt={img.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
