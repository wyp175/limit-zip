import { ChevronDown, ChevronRight, FileArchive, Folder, HardDrive, Lock } from 'lucide-react';
import { useState } from 'react';
import { buildEntryPreviewUrl } from '../api/archiveClient';
import type { ArchiveEntry, DirectoryTreeNode, WorkspaceArchive } from '../types/archive';
import { computeCompressionRatio, formatBytes, isPreviewableImage } from '../utils/archiveUtils';

interface SidebarTreeProps {
  archives: WorkspaceArchive[];
  openArchive: WorkspaceArchive | null;
  archivePassword?: string;
  directoryTree: DirectoryTreeNode | null;
  currentFolderPath: string;
  selectedArchive: WorkspaceArchive | null;
  selectedEntry: ArchiveEntry | null;
  onSelectWorkspaceRoot: () => void;
  onOpenArchive: (archiveId: string) => void;
  onSelectFolderPath: (folderPath: string) => void;
  onPreviewSelectedEntry?: (entry: ArchiveEntry) => void;
}

export function SidebarTree({
  archives,
  openArchive,
  archivePassword,
  directoryTree,
  currentFolderPath,
  selectedArchive,
  selectedEntry,
  onSelectWorkspaceRoot,
  onOpenArchive,
  onSelectFolderPath,
  onPreviewSelectedEntry,
}: SidebarTreeProps) {
  const [expandedPaths, setExpandedPaths] = useState<Record<string, boolean>>({ '': true });

  const toggleExpand = (pathKey: string) => {
    setExpandedPaths((prev) => ({ ...prev, [pathKey]: !prev[pathKey] }));
  };

  const renderTreeNode = (node: DirectoryTreeNode, depth: number) => {
    const isExpanded = expandedPaths[node.path] ?? depth < 2;
    const isActive = openArchive && currentFolderPath === node.path;
    const hasChildren = node.children.length > 0;

    return (
      <div key={node.path || '__root'}>
        <div
          className={`flex items-center gap-1 py-1 pr-2 rounded text-[13px] transition-colors ${
            isActive
              ? 'bg-[#E3F1FD] text-[#0E64AC] font-medium'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
          style={{ paddingLeft: `${depth * 14 + 8}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggleExpand(node.path)}
              aria-label={isExpanded ? `折叠 ${node.name}` : `展开 ${node.name}`}
              className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
            >
              {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          ) : (
            <span className="w-4.5 shrink-0" aria-hidden="true" />
          )}

          <button
            type="button"
            onClick={() => onSelectFolderPath(node.path)}
            className="flex items-center gap-1.5 flex-1 min-w-0 text-left cursor-pointer"
          >
            {depth === 0 ? (
              <FileArchive className="w-4 h-4 text-[#188AE2] shrink-0" aria-hidden="true" />
            ) : (
              <Folder className="w-4 h-4 text-amber-500 fill-amber-100 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{node.name}</span>
          </button>
        </div>

        {hasChildren && isExpanded && (
          <div>{node.children.map((child) => renderTreeNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  const showImageThumb =
    openArchive && selectedEntry && !selectedEntry.isFolder && isPreviewableImage(selectedEntry.name);

  return (
    <aside className="hidden md:flex w-64 shrink-0 flex-col bg-[#F9FBFD] border-r border-[#DCE5F0] select-none overflow-hidden">
      {/* Top Section: Folder & Archive Tree (matching HaoZip's "文件夹" pane) */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <div className="px-3 py-2 text-xs font-semibold text-slate-600 border-b border-[#E6EEF6] bg-[#F3F7FC]">
          文件夹与压缩包
        </div>

        <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
          <button
            type="button"
            onClick={onSelectWorkspaceRoot}
            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-[13px] transition-colors cursor-pointer ${
              !openArchive
                ? 'bg-[#E3F1FD] text-[#0E64AC] font-semibold'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <HardDrive className="w-4 h-4 text-[#188AE2] shrink-0" aria-hidden="true" />
            <span className="truncate">全部工作区压缩包</span>
            <span className="ml-auto text-xs font-mono tabular-nums text-slate-400">
              {archives.length}
            </span>
          </button>

          {/* Workspace archive list */}
          <div className="pl-2 space-y-0.5">
            {archives.map((arc) => {
              const isOpened = openArchive?.id === arc.id;
              if (isOpened && directoryTree) {
                return <div key={arc.id}>{renderTreeNode(directoryTree, 0)}</div>;
              }
              return (
                <button
                  key={arc.id}
                  type="button"
                  onClick={() => onOpenArchive(arc.id)}
                  className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded text-[13px] text-slate-700 hover:bg-slate-100 transition-colors text-left cursor-pointer"
                >
                  <FileArchive className="w-4 h-4 text-[#188AE2] fill-sky-100 shrink-0" aria-hidden="true" />
                  <span className="truncate flex-1">{arc.name}</span>
                  {arc.encrypted && <Lock className="w-3 h-3 text-amber-600 shrink-0" aria-label="已加密" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Section: Details Panel (matching HaoZip's "详细信息" pane) */}
      <div className="shrink-0 border-t border-[#DCE5F0] bg-[#F6F9FD] px-3 py-2.5 text-xs space-y-1.5 max-h-[50%] overflow-y-auto">
        <div className="font-semibold text-slate-700">详细信息</div>

        {openArchive && selectedEntry ? (
          <div className="space-y-1.5">
            {showImageThumb && (
              <button
                type="button"
                onClick={() => onPreviewSelectedEntry?.(selectedEntry)}
                title="点击闪电预览高清大图"
                className="block w-full h-28 rounded border border-[#D4DFEC] bg-white overflow-hidden cursor-pointer hover:border-[#188AE2] transition-colors"
              >
                <img
                  src={buildEntryPreviewUrl(openArchive.id, selectedEntry.path, archivePassword)}
                  alt={selectedEntry.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </button>
            )}
            <div className="font-semibold text-slate-900 break-all leading-snug">
              {selectedEntry.name}
            </div>
            <div className="text-slate-500">{selectedEntry.typeLabel}</div>
            <dl className="grid grid-cols-[64px_1fr] gap-y-1 pt-1 border-t border-[#E4ECF5] text-[12px]">
              <dt className="text-slate-500">原始大小</dt>
              <dd className="font-mono tabular-nums text-slate-800">{formatBytes(selectedEntry.size)}</dd>
              <dt className="text-slate-500">压缩大小</dt>
              <dd className="font-mono tabular-nums text-slate-800">{formatBytes(selectedEntry.packedSize)}</dd>
              {!selectedEntry.isFolder && selectedEntry.size > 0 && (
                <>
                  <dt className="text-slate-500">压缩比</dt>
                  <dd className="font-mono tabular-nums text-slate-800">
                    {computeCompressionRatio(selectedEntry.size, selectedEntry.packedSize)}%
                  </dd>
                </>
              )}
              {selectedEntry.crc && (
                <>
                  <dt className="text-slate-500">CRC32</dt>
                  <dd className="font-mono tabular-nums text-slate-800">{selectedEntry.crc}</dd>
                </>
              )}
              {selectedEntry.modified && (
                <>
                  <dt className="text-slate-500">修改时间</dt>
                  <dd className="font-mono tabular-nums text-slate-700">{selectedEntry.modified}</dd>
                </>
              )}
            </dl>
          </div>
        ) : openArchive || selectedArchive ? (
          (() => {
            const target = openArchive ?? selectedArchive!;
            const ratio = computeCompressionRatio(target.uncompressedSize, target.size);
            return (
              <div className="space-y-1.5">
                <div className="font-semibold text-slate-900 break-all leading-snug">{target.name}</div>
                <div className="text-slate-500">
                  {target.format} 压缩包 · {target.method}
                </div>
                <dl className="grid grid-cols-[64px_1fr] gap-y-1 pt-1 border-t border-[#E4ECF5] text-[12px]">
                  <dt className="text-slate-500">压缩大小</dt>
                  <dd className="font-mono tabular-nums text-slate-800">{formatBytes(target.size)}</dd>
                  <dt className="text-slate-500">原始大小</dt>
                  <dd className="font-mono tabular-nums text-slate-800">
                    {target.uncompressedSize > 0 ? formatBytes(target.uncompressedSize) : '需密码查看'}
                  </dd>
                  {target.uncompressedSize > 0 && (
                    <>
                      <dt className="text-slate-500">压缩比</dt>
                      <dd className="font-mono tabular-nums text-slate-800">{ratio}%</dd>
                    </>
                  )}
                  <dt className="text-slate-500">文件统计</dt>
                  <dd className="font-mono tabular-nums text-slate-800">
                    {target.fileCount} 文件 / {target.folderCount} 目录
                  </dd>
                  <dt className="text-slate-500">固实模式</dt>
                  <dd className="text-slate-800">{target.solid ? '已启用' : '关闭'}</dd>
                  <dt className="text-slate-500">修改时间</dt>
                  <dd className="font-mono tabular-nums text-slate-700">{target.modified}</dd>
                </dl>
                {target.comment && (
                  <p className="pt-1.5 border-t border-[#E4ECF5] text-[11px] text-slate-600 leading-relaxed">
                    {target.comment}
                  </p>
                )}
              </div>
            );
          })()
        ) : (
          <p className="text-slate-500 leading-relaxed">
            选择一个压缩包或拖入本地文件，即可查看详细属性与压缩率信息。
          </p>
        )}
      </div>
    </aside>
  );
}
