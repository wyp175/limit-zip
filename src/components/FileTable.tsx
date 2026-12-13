import {
  ArrowDown,
  ArrowUp,
  CornerLeftUp,
  Download,
  Eye,
  FolderOpen,
  Hash,
  Lock,
  PackagePlus,
  Pencil,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ArchiveEntry, SortDirection, SortField, WorkspaceArchive } from '../types/archive';
import { computeCompressionRatio, formatBytes, isPreviewableImage, isPreviewableText } from '../utils/archiveUtils';
import { FileTypeIcon } from './FileTypeIcon';

interface ContextMenuState {
  x: number;
  y: number;
  kind: 'archive' | 'entry';
  archive?: WorkspaceArchive;
  entry?: ArchiveEntry;
}

interface FileTableProps {
  mode: 'workspace' | 'archive';
  archives: WorkspaceArchive[];
  entries: ArchiveEntry[];
  currentFolderPath: string;
  isSearchActive: boolean;
  selectedKeys: Set<string>;
  sortField: SortField;
  sortDirection: SortDirection;
  isLoading: boolean;
  onToggleSelect: (key: string, multi: boolean) => void;
  onSelectAll: () => void;
  onSortChange: (field: SortField) => void;
  onOpenArchive: (archiveId: string) => void;
  onOpenFolder: (folderPath: string) => void;
  onGoUp: () => void;
  onPreviewEntry: (entry: ArchiveEntry) => void;
  onExtractTarget: (key: string) => void;
  onDeleteTarget: (key: string) => void;
  onTestArchive: (archiveId: string) => void;
  onHashTarget: (key: string) => void;
  onRenameEntry: (entry: ArchiveEntry) => void;
  onDownloadArchive: (archiveId: string) => void;
  onTriggerAddCompress: () => void;
  onRestoreDemoArchives: () => void;
}

export function FileTable({
  mode,
  archives,
  entries,
  currentFolderPath,
  isSearchActive,
  selectedKeys,
  sortField,
  sortDirection,
  isLoading,
  onToggleSelect,
  onSelectAll,
  onSortChange,
  onOpenArchive,
  onOpenFolder,
  onGoUp,
  onPreviewEntry,
  onExtractTarget,
  onDeleteTarget,
  onTestArchive,
  onHashTarget,
  onRenameEntry,
  onDownloadArchive,
  onTriggerAddCompress,
  onRestoreDemoArchives,
}: FileTableProps) {
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  useEffect(() => {
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') close();
    });
    return () => {
      window.removeEventListener('click', close);
    };
  }, []);

  const totalItems = mode === 'workspace' ? archives.length : entries.length;
  const allSelected = totalItems > 0 && selectedKeys.size === totalItems;

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return null;
    return sortDirection === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#188AE2]" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#188AE2]" aria-hidden="true" />
    );
  };

  if (isLoading) {
    return (
      <div className="flex-1 bg-white p-4 space-y-2" aria-busy="true" aria-label="正在加载文件列表">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="h-9 rounded bg-slate-100 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-white min-w-0 overflow-hidden relative">
      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="sticky top-0 z-10 bg-[#F4F7FB] border-b border-[#DCE5F0] text-xs font-medium text-slate-600 select-none">
            <tr>
              <th className="w-9 px-3 py-2 text-center">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onSelectAll}
                  aria-label="全选当前列表"
                  className="rounded border-slate-300 text-[#188AE2] focus:ring-[#188AE2] cursor-pointer"
                />
              </th>
              <th className="py-2 pr-2 sm:pr-3 sm:min-w-[220px]">
                <button
                  type="button"
                  onClick={() => onSortChange('name')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                >
                  <span>名称</span>
                  {renderSortIcon('name')}
                </button>
              </th>
              <th className="hidden sm:table-cell py-2 px-3 text-right whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onSortChange('size')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer ml-auto"
                >
                  <span>{mode === 'workspace' ? '原始大小' : '大小'}</span>
                  {renderSortIcon('size')}
                </button>
              </th>
              <th className="py-2 px-2.5 sm:px-3 text-right whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onSortChange('packedSize')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer ml-auto"
                >
                  <span>{mode === 'workspace' ? '体积' : '压缩后'}</span>
                  {renderSortIcon('packedSize')}
                </button>
              </th>
              <th className="hidden sm:table-cell py-2 px-3 text-right whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onSortChange('ratio')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer ml-auto"
                >
                  <span>压缩比</span>
                  {renderSortIcon('ratio')}
                </button>
              </th>
              <th className="hidden lg:table-cell py-2 px-3 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onSortChange('typeLabel')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                >
                  <span>类型</span>
                  {renderSortIcon('typeLabel')}
                </button>
              </th>
              <th className="hidden xl:table-cell py-2 px-3 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onSortChange('modified')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                >
                  <span>修改时间</span>
                  {renderSortIcon('modified')}
                </button>
              </th>
              <th className="hidden md:table-cell py-2 px-3 whitespace-nowrap text-right">
                {mode === 'workspace' ? '算法 / 状态' : 'CRC32 / 快捷操作'}
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#EEF3F8]">
            {/* HaoZip classic ".. (上层目录)" row */}
            {mode === 'archive' && !isSearchActive && (
              <tr
                onDoubleClick={onGoUp}
                className="h-9 hover:bg-[#F1F7FE] transition-colors cursor-pointer"
              >
                <td className="px-3 text-center" />
                <td colSpan={7} className="py-1.5 pr-3">
                  <button
                    type="button"
                    onClick={onGoUp}
                    className="inline-flex items-center gap-2 text-slate-600 hover:text-[#1472BC] font-medium cursor-pointer"
                  >
                    <CornerLeftUp className="w-4 h-4 text-[#188AE2]" aria-hidden="true" />
                    <span>.. (上层目录)</span>
                    <span className="text-xs text-slate-400 font-normal">
                      {currentFolderPath ? '返回上级文件夹' : '返回工作区列表'}
                    </span>
                  </button>
                </td>
              </tr>
            )}

            {mode === 'workspace' &&
              archives.map((arc) => {
                const isSelected = selectedKeys.has(arc.id);
                const ratio = computeCompressionRatio(arc.uncompressedSize, arc.size);
                return (
                  <tr
                    key={arc.id}
                    onClick={(e) => onToggleSelect(arc.id, e.ctrlKey || e.metaKey)}
                    onDoubleClick={() => onOpenArchive(arc.id)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({ x: e.clientX, y: e.clientY, kind: 'archive', archive: arc });
                    }}
                    className={`h-10 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#E2F0FD]' : 'hover:bg-[#F4F8FD]'
                    }`}
                  >
                    <td className="px-3 text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(arc.id, true)}
                        aria-label={`选择压缩包 ${arc.name}`}
                        className="rounded border-slate-300 text-[#188AE2] focus:ring-[#188AE2] cursor-pointer"
                      />
                    </td>
                    <td className="py-1.5 pr-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileTypeIcon category="archive" className="w-4 h-4 shrink-0" />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenArchive(arc.id);
                          }}
                          className="font-medium text-slate-900 hover:text-[#1472BC] hover:underline truncate text-left cursor-pointer"
                        >
                          {arc.name}
                        </button>
                        {arc.encrypted && (
                          <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-label="AES-256 加密" />
                        )}
                      </div>
                    </td>
                    <td className="hidden sm:table-cell py-1.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {arc.uncompressedSize > 0 ? formatBytes(arc.uncompressedSize) : '—'}
                    </td>
                    <td className="py-1.5 px-2.5 sm:px-3 text-right font-mono tabular-nums text-slate-900 font-medium whitespace-nowrap">
                      {formatBytes(arc.size)}
                    </td>
                    <td className="hidden sm:table-cell py-1.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {arc.uncompressedSize > 0 ? `${ratio}%` : '—'}
                    </td>
                    <td className="hidden lg:table-cell py-1.5 px-3 text-slate-600 whitespace-nowrap">
                      {arc.format} 压缩包
                    </td>
                    <td className="hidden xl:table-cell py-1.5 px-3 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                      {arc.modified}
                    </td>
                    <td className="hidden md:table-cell py-1.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2 justify-end">
                        <span className="text-xs font-mono text-slate-500">
                          {arc.method}
                          {arc.solid ? ' · 固实' : ''}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDownloadArchive(arc.id);
                          }}
                          aria-label={`下载 ${arc.name}`}
                          title="下载压缩包原文件"
                          className="p-1 rounded text-slate-500 hover:text-[#1472BC] hover:bg-white cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

            {mode === 'archive' &&
              entries.map((entry) => {
                const isSelected = selectedKeys.has(entry.path);
                const ratio = computeCompressionRatio(entry.size, entry.packedSize);
                const previewable =
                  !entry.isFolder && (isPreviewableImage(entry.name) || isPreviewableText(entry.name));

                return (
                  <tr
                    key={entry.path}
                    onClick={(e) => onToggleSelect(entry.path, e.ctrlKey || e.metaKey)}
                    onDoubleClick={() => {
                      if (entry.isFolder) onOpenFolder(entry.path);
                      else if (previewable) onPreviewEntry(entry);
                      else onExtractTarget(entry.path);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({ x: e.clientX, y: e.clientY, kind: 'entry', entry });
                    }}
                    className={`h-9.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#E2F0FD]' : 'hover:bg-[#F4F8FD]'
                    }`}
                  >
                    <td className="px-3 text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(entry.path, true)}
                        aria-label={`选择 ${entry.name}`}
                        className="rounded border-slate-300 text-[#188AE2] focus:ring-[#188AE2] cursor-pointer"
                      />
                    </td>
                    <td className="py-1.5 pr-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileTypeIcon category={entry.category} className="w-4 h-4 shrink-0" />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (entry.isFolder) onOpenFolder(entry.path);
                            else if (previewable) onPreviewEntry(entry);
                            else onToggleSelect(entry.path, false);
                          }}
                          className="text-slate-900 hover:text-[#1472BC] hover:underline truncate text-left cursor-pointer font-medium"
                        >
                          {entry.name}
                        </button>
                        {isSearchActive && entry.parentPath && (
                          <span className="text-[11px] text-slate-400 truncate">
                            {entry.parentPath}/
                          </span>
                        )}
                        {entry.encrypted && (
                          <Lock className="w-3 h-3 text-amber-600 shrink-0" aria-label="已加密" />
                        )}
                      </div>
                    </td>
                    <td className="hidden sm:table-cell py-1.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatBytes(entry.size)}
                    </td>
                    <td className="py-1.5 px-2.5 sm:px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatBytes(entry.packedSize)}
                    </td>
                    <td className="hidden sm:table-cell py-1.5 px-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {entry.size > 0 ? `${ratio}%` : '—'}
                    </td>
                    <td className="hidden lg:table-cell py-1.5 px-3 text-slate-600 whitespace-nowrap">
                      {entry.typeLabel}
                    </td>
                    <td className="hidden xl:table-cell py-1.5 px-3 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                      {entry.modified || '—'}
                    </td>
                    <td className="hidden md:table-cell py-1.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 justify-end">
                        {entry.crc && (
                          <span className="text-xs font-mono tabular-nums text-slate-400 mr-1">
                            {entry.crc}
                          </span>
                        )}
                        {previewable && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPreviewEntry(entry);
                            }}
                            aria-label={`预览 ${entry.name}`}
                            title="免解压闪电预览"
                            className="p-1 rounded text-slate-500 hover:text-[#1472BC] hover:bg-white cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!entry.isFolder && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onExtractTarget(entry.path);
                            }}
                            aria-label={`解压下载 ${entry.name}`}
                            title="解压并下载此文件"
                            className="p-1 rounded text-slate-500 hover:text-emerald-600 hover:bg-white cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

            {totalItems === 0 && (
              <tr>
                <td colSpan={8} className="py-16 px-6 text-center">
                  <div className="max-w-sm mx-auto space-y-3">
                    <div className="text-sm font-medium text-slate-700">
                      {isSearchActive
                        ? '未找到匹配的文件或文件夹'
                        : mode === 'workspace'
                          ? '当前工作区暂无压缩包'
                          : '该目录为空'}
                    </div>
                    <p className="text-xs text-slate-500">
                      {isSearchActive
                        ? '请尝试更换关键词或清除筛选条件。'
                        : '直接将本地文件或压缩包拖拽至窗口任意位置，或点击下方按钮快速创建压缩包。'}
                    </p>
                    {!isSearchActive && mode === 'workspace' && (
                      <div className="flex items-center justify-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={onTriggerAddCompress}
                          className="px-3.5 py-1.5 text-xs font-medium bg-[#188AE2] text-white rounded-md hover:bg-[#1374C0] cursor-pointer"
                        >
                          新建压缩包
                        </button>
                        <button
                          type="button"
                          onClick={onRestoreDemoArchives}
                          className="px-3.5 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200 cursor-pointer"
                        >
                          恢复示例包
                        </button>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* HaoZip Signature Right-Click Context Menu */}
      {contextMenu && (
        <div
          role="menu"
          className="fixed z-50 w-52 py-1 bg-white border border-[#CBD8E8] rounded-lg shadow-lg text-[13px] text-slate-700"
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 220),
            top: Math.min(contextMenu.y, window.innerHeight - 260),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.kind === 'archive' && contextMenu.archive && (
            <>
              <ContextMenuItem
                icon={<FolderOpen className="w-4 h-4 text-[#188AE2]" />}
                label="打开浏览包内文件"
                onClick={() => {
                  onOpenArchive(contextMenu.archive!.id);
                  setContextMenu(null);
                }}
              />
              <ContextMenuItem
                icon={<Download className="w-4 h-4 text-emerald-600" />}
                label="解压全部文件..."
                onClick={() => {
                  onExtractTarget(contextMenu.archive!.id);
                  setContextMenu(null);
                }}
              />
              <ContextMenuItem
                icon={<PackagePlus className="w-4 h-4 text-sky-600" />}
                label="下载此压缩包原文件"
                onClick={() => {
                  onDownloadArchive(contextMenu.archive!.id);
                  setContextMenu(null);
                }}
              />
              <div className="my-1 border-t border-slate-100" />
              <ContextMenuItem
                icon={<ShieldCheck className="w-4 h-4 text-teal-600" />}
                label="测试压缩包完整性 (7z)"
                onClick={() => {
                  onTestArchive(contextMenu.archive!.id);
                  setContextMenu(null);
                }}
              />
              <ContextMenuItem
                icon={<Hash className="w-4 h-4 text-indigo-600" />}
                label="计算 MD5 / SHA-256 校验"
                onClick={() => {
                  onHashTarget(contextMenu.archive!.id);
                  setContextMenu(null);
                }}
              />
              <div className="my-1 border-t border-slate-100" />
              <ContextMenuItem
                icon={<Trash2 className="w-4 h-4 text-rose-600" />}
                label="从工作区移除"
                danger
                onClick={() => {
                  onDeleteTarget(contextMenu.archive!.id);
                  setContextMenu(null);
                }}
              />
            </>
          )}

          {contextMenu.kind === 'entry' && contextMenu.entry && (
            <>
              {contextMenu.entry.isFolder ? (
                <ContextMenuItem
                  icon={<FolderOpen className="w-4 h-4 text-amber-500" />}
                  label="进入此文件夹"
                  onClick={() => {
                    onOpenFolder(contextMenu.entry!.path);
                    setContextMenu(null);
                  }}
                />
              ) : (
                <ContextMenuItem
                  icon={<Eye className="w-4 h-4 text-indigo-600" />}
                  label="闪电预览文件内容"
                  onClick={() => {
                    onPreviewEntry(contextMenu.entry!);
                    setContextMenu(null);
                  }}
                />
              )}
              <ContextMenuItem
                icon={<Download className="w-4 h-4 text-emerald-600" />}
                label="解压并下载此项"
                onClick={() => {
                  onExtractTarget(contextMenu.entry!.path);
                  setContextMenu(null);
                }}
              />
              {!contextMenu.entry.isFolder && (
                <>
                  <ContextMenuItem
                    icon={<Pencil className="w-4 h-4 text-[#188AE2]" />}
                    label="重命名包内文件"
                    onClick={() => {
                      onRenameEntry(contextMenu.entry!);
                      setContextMenu(null);
                    }}
                  />
                  <ContextMenuItem
                    icon={<Hash className="w-4 h-4 text-sky-600" />}
                    label="计算文件 MD5 / SHA-256"
                    onClick={() => {
                      onHashTarget(contextMenu.entry!.path);
                      setContextMenu(null);
                    }}
                  />
                </>
              )}
              <div className="my-1 border-t border-slate-100" />
              <ContextMenuItem
                icon={<Trash2 className="w-4 h-4 text-rose-600" />}
                label="从压缩包中删除"
                danger
                onClick={() => {
                  onDeleteTarget(contextMenu.entry!.path);
                  setContextMenu(null);
                }}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ContextMenuItem({
  icon,
  label,
  danger,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left transition-colors cursor-pointer ${
        danger ? 'text-rose-600 hover:bg-rose-50' : 'text-slate-700 hover:bg-[#EAF3FE] hover:text-[#1164A8]'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
