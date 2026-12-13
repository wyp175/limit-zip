import { Upload } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteArchiveEntries,
  downloadWholeArchive,
  extractAndDownload,
  fetchArchiveDetails,
  fetchWorkspaceArchives,
  removeWorkspaceArchive,
  renameArchiveEntries,
  restoreSeedArchives,
  runIntegrityTest,
  uploadExistingArchive,
} from './api/archiveClient';
import { AddressBar } from './components/AddressBar';
import { CompressWizardModal } from './components/CompressWizardModal';
import { FileTable } from './components/FileTable';
import { LightModeView } from './components/LightModeView';
import { PreviewModal } from './components/PreviewModal';
import { RibbonToolbar } from './components/RibbonToolbar';
import { SidebarTree } from './components/SidebarTree';
import {
  IntegrityTestModal,
  PasswordPromptModal,
  SingleRenameModal,
} from './components/StatusDialogs';
import { ToolboxModal } from './components/ToolboxModal';
import type {
  AppViewMode,
  ArchiveDetails,
  ArchiveEntry,
  FileCategory,
  IntegrityTestResult,
  SortDirection,
  SortField,
  ToolboxTab,
  WorkspaceArchive,
} from './types/archive';
import {
  buildDirectoryTree,
  computeCompressionRatio,
  detectFileCategory,
  filterArchiveEntries,
  formatBytes,
  getEntriesAtPath,
  getParentPath,
  isPreviewableImage,
  isPreviewableText,
  sortEntries,
} from './utils/archiveUtils';

interface HistoryLocation {
  archiveId: string | null;
  folderPath: string;
}

const VIEW_MODE_KEY = 'jiya7z_view_mode';

export default function App() {
  const [viewMode, setViewMode] = useState<AppViewMode>(() => {
    try {
      const saved = localStorage.getItem(VIEW_MODE_KEY);
      return saved === 'light' ? 'light' : 'classic';
    } catch {
      return 'classic';
    }
  });

  const [archives, setArchives] = useState<WorkspaceArchive[]>([]);
  const [openArchiveDetails, setOpenArchiveDetails] = useState<ArchiveDetails | null>(null);
  const [currentFolderPath, setCurrentFolderPath] = useState<string>('');
  const [passwordsByArchive, setPasswordsByArchive] = useState<Record<string, string>>({});

  // Navigation history for HaoZip Back / Forward buttons
  const [history, setHistory] = useState<HistoryLocation[]>([{ archiveId: null, folderPath: '' }]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<FileCategory | 'all'>('all');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false);

  // Modals
  const [showCompressModal, setShowCompressModal] = useState<boolean>(false);
  const [droppedFilesForCompress, setDroppedFilesForCompress] = useState<File[]>([]);
  const [previewEntry, setPreviewEntry] = useState<ArchiveEntry | null>(null);
  const [toolboxState, setToolboxState] = useState<{
    open: boolean;
    tab: ToolboxTab;
    hashTarget?: { archiveId: string; entryPath?: string } | null;
  }>({ open: false, tab: 'convert' });
  const [integrityResult, setIntegrityResult] = useState<IntegrityTestResult | null>(null);
  const [passwordPrompt, setPasswordPrompt] = useState<{
    archiveId: string;
    archiveName: string;
    error?: string;
  } | null>(null);
  const [renamingEntry, setRenamingEntry] = useState<ArchiveEntry | null>(null);

  // Clean ephemeral feedback banner
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const localArchiveInputRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setToast({ text, kind });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const handleToggleViewMode = (mode: AppViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem(VIEW_MODE_KEY, mode);
    } catch {
      // ignore
    }
  };

  const loadWorkspace = useCallback(async () => {
    setIsLoading(true);
    try {
      const list = await fetchWorkspaceArchives();
      setArchives(list);
    } catch (err) {
      showToast((err as Error).message || '加载工作区失败', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const pushHistory = (loc: HistoryLocation) => {
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIndex + 1);
      const last = sliced[sliced.length - 1];
      if (last && last.archiveId === loc.archiveId && last.folderPath === loc.folderPath) {
        return sliced;
      }
      return [...sliced, loc];
    });
    setHistoryIndex((idx) => idx + 1);
  };

  const openArchiveById = useCallback(
    async (
      archiveId: string,
      folderPath = '',
      explicitPassword?: string,
      recordHistory = true
    ) => {
      const pwd = explicitPassword ?? passwordsByArchive[archiveId];
      setIsLoading(true);
      try {
        const details = await fetchArchiveDetails(archiveId, pwd);
        if (details.requiresPassword) {
          setPasswordPrompt({
            archiveId,
            archiveName: details.archive.name,
            error: explicitPassword ? '密码不正确，请重新输入' : undefined,
          });
          setIsLoading(false);
          return;
        }
        if (explicitPassword) {
          setPasswordsByArchive((prev) => ({ ...prev, [archiveId]: explicitPassword }));
        }
        setPasswordPrompt(null);
        setOpenArchiveDetails(details);
        setCurrentFolderPath(folderPath);
        setSelectedKeys(new Set());
        setSearchQuery('');
        setCategoryFilter('all');
        setViewMode('classic');
        if (recordHistory) {
          pushHistory({ archiveId, folderPath });
        }
      } catch (err) {
        showToast((err as Error).message || '打开压缩包失败', 'error');
      } finally {
        setIsLoading(false);
      }
    },
    [passwordsByArchive, showToast]
  );

  const navigateToRoot = (recordHistory = true) => {
    setOpenArchiveDetails(null);
    setCurrentFolderPath('');
    setSelectedKeys(new Set());
    setSearchQuery('');
    setCategoryFilter('all');
    if (recordHistory) {
      pushHistory({ archiveId: null, folderPath: '' });
    }
  };

  const navigateToFolder = (folderPath: string, recordHistory = true) => {
    setCurrentFolderPath(folderPath);
    setSelectedKeys(new Set());
    setSearchQuery('');
    if (recordHistory && openArchiveDetails) {
      pushHistory({ archiveId: openArchiveDetails.archive.id, folderPath });
    }
  };

  const handleBack = () => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    const target = history[nextIdx];
    setHistoryIndex(nextIdx);
    if (!target.archiveId) {
      navigateToRoot(false);
    } else if (openArchiveDetails?.archive.id === target.archiveId) {
      navigateToFolder(target.folderPath, false);
    } else {
      openArchiveById(target.archiveId, target.folderPath, undefined, false);
    }
  };

  const handleForward = () => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    const target = history[nextIdx];
    setHistoryIndex(nextIdx);
    if (!target.archiveId) {
      navigateToRoot(false);
    } else if (openArchiveDetails?.archive.id === target.archiveId) {
      navigateToFolder(target.folderPath, false);
    } else {
      openArchiveById(target.archiveId, target.folderPath, undefined, false);
    }
  };

  const handleGoUp = () => {
    if (!openArchiveDetails) return;
    if (currentFolderPath === '') {
      navigateToRoot(true);
    } else {
      navigateToFolder(getParentPath(currentFolderPath), true);
    }
  };

  const handleRefresh = async () => {
    if (openArchiveDetails) {
      await openArchiveById(openArchiveDetails.archive.id, currentFolderPath, undefined, false);
    } else {
      await loadWorkspace();
    }
  };

  const openArchive = openArchiveDetails?.archive ?? null;
  const openArchiveEntries = openArchiveDetails?.entries ?? [];
  const activePassword = openArchive ? passwordsByArchive[openArchive.id] : undefined;

  const directoryTree = useMemo(() => {
    if (!openArchive) return null;
    return buildDirectoryTree(openArchiveEntries, openArchive.name);
  }, [openArchive, openArchiveEntries]);

  const allArchiveImages = useMemo(
    () => openArchiveEntries.filter((e) => !e.isFolder && isPreviewableImage(e.name)),
    [openArchiveEntries]
  );

  // Visible rows in workspace mode vs inside-archive mode
  const visibleArchives = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? archives.filter(
          (a) =>
            a.name.toLowerCase().includes(q) ||
            a.format.toLowerCase().includes(q) ||
            a.method.toLowerCase().includes(q)
        )
      : archives;

    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortField) {
        case 'name':
          return a.name.localeCompare(b.name, 'zh-CN') * dir;
        case 'size':
          return (a.uncompressedSize - b.uncompressedSize) * dir;
        case 'packedSize':
          return (a.size - b.size) * dir;
        case 'ratio':
          return (
            (computeCompressionRatio(a.uncompressedSize, a.size) -
              computeCompressionRatio(b.uncompressedSize, b.size)) *
            dir
          );
        case 'typeLabel':
          return a.format.localeCompare(b.format) * dir;
        case 'modified':
          return a.modified.localeCompare(b.modified) * dir;
        default:
          return 0;
      }
    });
  }, [archives, searchQuery, sortDirection, sortField]);

  const isSearchActive = searchQuery.trim().length > 0 || categoryFilter !== 'all';

  const visibleEntries = useMemo(() => {
    if (!openArchive) return [];
    const base = isSearchActive
      ? filterArchiveEntries(openArchiveEntries, searchQuery, categoryFilter)
      : getEntriesAtPath(openArchiveEntries, currentFolderPath);
    return sortEntries(base, sortField, sortDirection);
  }, [
    categoryFilter,
    currentFolderPath,
    isSearchActive,
    openArchive,
    openArchiveEntries,
    searchQuery,
    sortDirection,
    sortField,
  ]);

  const selectedArchive = useMemo(() => {
    if (openArchive) return openArchive;
    const firstKey = Array.from(selectedKeys)[0];
    return archives.find((a) => a.id === firstKey) ?? null;
  }, [archives, openArchive, selectedKeys]);

  const selectedEntry = useMemo(() => {
    if (!openArchive) return null;
    const firstKey = Array.from(selectedKeys)[0];
    return visibleEntries.find((e) => e.path === firstKey) ?? null;
  }, [openArchive, selectedKeys, visibleEntries]);

  const canPreviewSelected = Boolean(
    selectedEntry &&
      !selectedEntry.isFolder &&
      (isPreviewableImage(selectedEntry.name) || isPreviewableText(selectedEntry.name))
  );

  const handleToggleSelect = (key: string, multi: boolean) => {
    setSelectedKeys((prev) => {
      const next = new Set(multi ? prev : []);
      if (multi && prev.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    const keys = openArchive ? visibleEntries.map((e) => e.path) : visibleArchives.map((a) => a.id);
    if (keys.length > 0 && selectedKeys.size === keys.length) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(keys));
    }
  };

  const handleSortChange = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const handleExtractAction = async (explicitTarget?: string) => {
    try {
      if (openArchive) {
        const targets = explicitTarget
          ? [explicitTarget]
          : selectedKeys.size > 0
            ? Array.from(selectedKeys)
            : [];
        showToast(targets.length > 0 ? `正在解压 ${targets.length} 个选中项...` : '正在解压整个压缩包...');
        await extractAndDownload(
          openArchive.id,
          targets,
          `${openArchive.name}_extracted.zip`,
          activePassword
        );
        showToast('解压完成，文件已开始下载');
      } else {
        const targetId = explicitTarget ?? Array.from(selectedKeys)[0];
        if (!targetId) return;
        const arc = archives.find((a) => a.id === targetId);
        showToast(`正在解压 ${arc?.name ?? '压缩包'}...`);
        await extractAndDownload(targetId, [], `${arc?.name ?? 'archive'}_extracted.zip`, passwordsByArchive[targetId]);
        showToast('解压完成，文件已开始下载');
      }
    } catch (err) {
      showToast((err as Error).message || '解压失败', 'error');
    }
  };

  const handleDeleteAction = async (explicitTarget?: string) => {
    try {
      if (openArchive) {
        const targets = explicitTarget ? [explicitTarget] : Array.from(selectedKeys);
        if (targets.length === 0) return;
        const updated = await deleteArchiveEntries(openArchive.id, targets, activePassword);
        setOpenArchiveDetails(updated);
        setArchives((prev) => prev.map((a) => (a.id === updated.archive.id ? updated.archive : a)));
        setSelectedKeys(new Set());
        showToast(`已从压缩包中删除 ${targets.length} 项`);
      } else {
        const targets = explicitTarget ? [explicitTarget] : Array.from(selectedKeys);
        if (targets.length === 0) return;
        for (const id of targets) {
          await removeWorkspaceArchive(id);
        }
        setArchives((prev) => prev.filter((a) => !targets.includes(a.id)));
        setSelectedKeys(new Set());
        showToast(`已从工作区移除 ${targets.length} 个压缩包`);
      }
    } catch (err) {
      showToast((err as Error).message || '删除失败', 'error');
    }
  };

  const handleTestIntegrityAction = async (explicitArchiveId?: string) => {
    const targetId = explicitArchiveId ?? openArchive?.id ?? Array.from(selectedKeys)[0];
    if (!targetId) return;
    try {
      const res = await runIntegrityTest(targetId, passwordsByArchive[targetId]);
      setIntegrityResult(res);
    } catch (err) {
      showToast((err as Error).message || '完整性校验失败', 'error');
    }
  };

  const handleImportArchiveFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    try {
      const imported = await uploadExistingArchive(arr[0]);
      setArchives((prev) => [imported, ...prev]);
      showToast(`已打开压缩包：${imported.name}`);
      await openArchiveById(imported.id, '', undefined, true);
    } catch (err) {
      showToast((err as Error).message || '导入压缩包失败', 'error');
    }
  };

  const handleGlobalDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const dropped = Array.from(e.dataTransfer.files);
    if (dropped.length === 0) return;

    // Single archive dropped -> open directly like HaoZip!
    if (dropped.length === 1 && detectFileCategory(dropped[0].name, false) === 'archive') {
      await handleImportArchiveFiles(dropped);
      return;
    }

    // Otherwise open Compress Wizard preloaded with dropped files!
    setDroppedFilesForCompress(dropped);
    setShowCompressModal(true);
  };

  const handleSingleRenameSubmit = async (newName: string) => {
    if (!openArchive || !renamingEntry) return;
    const parent = getParentPath(renamingEntry.path);
    const newPath = parent ? `${parent}/${newName}` : newName;
    try {
      const updated = await renameArchiveEntries(
        openArchive.id,
        [{ from: renamingEntry.path, to: newPath }],
        activePassword
      );
      setOpenArchiveDetails(updated);
      setArchives((prev) => prev.map((a) => (a.id === updated.archive.id ? updated.archive : a)));
      setRenamingEntry(null);
      showToast(`已重命名为 ${newName}`);
    } catch (err) {
      showToast((err as Error).message || '重命名失败', 'error');
    }
  };

  // Bottom Status Bar computations (HaoZip classic bottom summary)
  const statusSummary = useMemo(() => {
    if (openArchive) {
      const totalSize = visibleEntries.reduce((s, e) => s + e.size, 0);
      const ratio = computeCompressionRatio(openArchive.uncompressedSize, openArchive.size);
      return {
        left: `类型: ${openArchive.format} · 算法: ${openArchive.method}${openArchive.solid ? ' (固实)' : ''} · 解压后大小: ${formatBytes(openArchive.uncompressedSize)} · 压缩比: ${ratio}%`,
        right:
          selectedKeys.size > 0
            ? `已选中 ${selectedKeys.size} 项 / 当前目录共 ${visibleEntries.length} 项 (${formatBytes(totalSize)})`
            : `当前目录共 ${visibleEntries.length} 项 (${formatBytes(totalSize)})`,
      };
    }
    const totalPacked = archives.reduce((s, a) => s + a.size, 0);
    return {
      left: `7-Zip + UnRAR 引擎就绪 · 支持 RAR(RAR4/5) / 7Z / ZIP / TAR.GZ / TAR.XZ / BZIP2 / ISO`,
      right:
        selectedKeys.size > 0
          ? `已选中 ${selectedKeys.size} 个压缩包 / 总计 ${archives.length} 个 (${formatBytes(totalPacked)})`
          : `工作区总计 ${archives.length} 个压缩包 (${formatBytes(totalPacked)})`,
    };
  }, [archives, openArchive, selectedKeys.size, visibleEntries]);

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden bg-[#F5F8FC] text-slate-900 relative"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingOver(false);
      }}
      onDrop={handleGlobalDrop}
    >
      {/* Hidden input for "打开压缩包" button */}
      <input
        ref={localArchiveInputRef}
        type="file"
        accept=".7z,.zip,.tar,.gz,.tgz,.bz2,.tbz2,.xz,.txz,.rar,.iso,.cab,.wim,.jar"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleImportArchiveFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Top HaoZip Big-Icon Ribbon Toolbar */}
      <RibbonToolbar
        hasOpenArchive={Boolean(openArchive)}
        selectionCount={selectedKeys.size}
        canPreviewSelected={canPreviewSelected}
        viewMode={viewMode}
        onAddCompress={() => {
          setDroppedFilesForCompress([]);
          setShowCompressModal(true);
        }}
        onOpenLocalArchive={() => localArchiveInputRef.current?.click()}
        onExtract={() => handleExtractAction()}
        onDelete={() => handleDeleteAction()}
        onTestIntegrity={() => handleTestIntegrityAction()}
        onPreview={() => {
          if (selectedEntry) setPreviewEntry(selectedEntry);
        }}
        onOpenToolbox={(tab = 'convert') => setToolboxState({ open: true, tab, hashTarget: null })}
        onToggleViewMode={handleToggleViewMode}
      />

      {viewMode === 'light' ? (
        <LightModeView
          archives={archives}
          onAddCompress={() => {
            setDroppedFilesForCompress([]);
            setShowCompressModal(true);
          }}
          onOpenLocalArchive={() => localArchiveInputRef.current?.click()}
          onOpenArchiveInClassic={(id) => openArchiveById(id)}
          onExtractArchive={(id) => handleExtractAction(id)}
          onOpenToolbox={(tab) => setToolboxState({ open: true, tab, hashTarget: null })}
        />
      ) : (
        <>
          {/* HaoZip Navigation & In-Archive Search Bar */}
          <AddressBar
            openArchiveName={openArchive?.name ?? null}
            currentFolderPath={currentFolderPath}
            canGoBack={historyIndex > 0}
            canGoForward={historyIndex < history.length - 1}
            canGoUp={Boolean(openArchive)}
            searchQuery={searchQuery}
            categoryFilter={categoryFilter}
            isLoading={isLoading}
            onBack={handleBack}
            onForward={handleForward}
            onUp={handleGoUp}
            onRefresh={handleRefresh}
            onNavigateRoot={() => navigateToRoot(true)}
            onNavigateArchivePath={(p) => navigateToFolder(p, true)}
            onSearchChange={setSearchQuery}
            onCategoryFilterChange={setCategoryFilter}
          />

          {/* Main Two-Pane HaoZip Classic Workspace */}
          <main className="flex-1 flex min-h-0 overflow-hidden">
            <SidebarTree
              archives={archives}
              openArchive={openArchive}
              archivePassword={activePassword}
              directoryTree={directoryTree}
              currentFolderPath={currentFolderPath}
              selectedArchive={selectedArchive}
              selectedEntry={selectedEntry}
              onSelectWorkspaceRoot={() => navigateToRoot(true)}
              onOpenArchive={(id) => openArchiveById(id)}
              onSelectFolderPath={(p) => navigateToFolder(p, true)}
              onPreviewSelectedEntry={(entry) => setPreviewEntry(entry)}
            />

            <FileTable
              mode={openArchive ? 'archive' : 'workspace'}
              archives={visibleArchives}
              entries={visibleEntries}
              currentFolderPath={currentFolderPath}
              isSearchActive={isSearchActive}
              selectedKeys={selectedKeys}
              sortField={sortField}
              sortDirection={sortDirection}
              isLoading={isLoading}
              onToggleSelect={handleToggleSelect}
              onSelectAll={handleSelectAll}
              onSortChange={handleSortChange}
              onOpenArchive={(id) => openArchiveById(id)}
              onOpenFolder={(p) => navigateToFolder(p, true)}
              onGoUp={handleGoUp}
              onPreviewEntry={(entry) => setPreviewEntry(entry)}
              onExtractTarget={(key) => handleExtractAction(key)}
              onDeleteTarget={(key) => handleDeleteAction(key)}
              onTestArchive={(id) => handleTestIntegrityAction(id)}
              onHashTarget={(key) => {
                if (openArchive) {
                  setToolboxState({
                    open: true,
                    tab: 'hash',
                    hashTarget: { archiveId: openArchive.id, entryPath: key },
                  });
                } else {
                  setToolboxState({
                    open: true,
                    tab: 'hash',
                    hashTarget: { archiveId: key },
                  });
                }
              }}
              onRenameEntry={(entry) => setRenamingEntry(entry)}
              onDownloadArchive={(id) => downloadWholeArchive(id)}
              onTriggerAddCompress={() => {
                setDroppedFilesForCompress([]);
                setShowCompressModal(true);
              }}
              onRestoreDemoArchives={async () => {
                const list = await restoreSeedArchives();
                setArchives(list);
                showToast('已重新加载示例压缩包');
              }}
            />
          </main>
        </>
      )}

      {/* Classic HaoZip Status Footer */}
      <footer className="shrink-0 flex items-center justify-between gap-2 px-4 py-1.5 bg-[#F3F7FC] border-t border-[#DCE5F0] text-[12px] text-slate-600 font-mono tabular-nums select-none">
        <div className="hidden sm:block truncate">{statusSummary.left}</div>
        <div className="truncate text-slate-700 sm:ml-auto">{statusSummary.right}</div>
      </footer>

      {/* Global Drag-and-Drop Overlay */}
      {isDraggingOver && (
        <div className="fixed inset-0 z-50 bg-[#188AE2]/15 backdrop-blur-[2px] border-4 border-dashed border-[#188AE2] flex items-center justify-center pointer-events-none">
          <div className="bg-white px-8 py-6 rounded-xl shadow-lg border border-[#BFD9F5] text-center space-y-2">
            <Upload className="w-8 h-8 text-[#188AE2] mx-auto" />
            <div className="text-base font-semibold text-slate-900">松开鼠标即可打开或压缩文件</div>
            <div className="text-xs text-slate-500">拖入单个压缩包将直接打开浏览；拖入普通文件将自动唤起 7-Zip 压缩向导</div>
          </div>
        </div>
      )}

      {/* Ephemeral Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-11 right-5 z-50 px-4 py-2.5 rounded-lg shadow-lg border text-xs font-medium ${
            toast.kind === 'error'
              ? 'bg-rose-600 text-white border-rose-700'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Modals */}
      {showCompressModal && (
        <CompressWizardModal
          openArchive={openArchive}
          currentFolderPath={currentFolderPath}
          archivePassword={activePassword}
          initialFiles={droppedFilesForCompress}
          onClose={() => {
            setShowCompressModal(false);
            setDroppedFilesForCompress([]);
          }}
          onCreatedArchive={(arc) => {
            setArchives((prev) => [arc, ...prev]);
            showToast(`压缩成功：${arc.name} (${formatBytes(arc.size)})`);
          }}
          onAddedToArchive={(details) => {
            setOpenArchiveDetails(details);
            setArchives((prev) => prev.map((a) => (a.id === details.archive.id ? details.archive : a)));
            showToast(`已成功添加文件到 ${details.archive.name}`);
          }}
        />
      )}

      {previewEntry && openArchive && (
        <PreviewModal
          archiveId={openArchive.id}
          archivePassword={activePassword}
          entry={previewEntry}
          allImageEntries={allArchiveImages}
          onSelectEntry={(next) => setPreviewEntry(next)}
          onDownloadEntry={(entryPath) => handleExtractAction(entryPath)}
          onClose={() => setPreviewEntry(null)}
        />
      )}

      {toolboxState.open && (
        <ToolboxModal
          initialTab={toolboxState.tab}
          archives={archives}
          openArchive={openArchive}
          openArchiveEntries={openArchiveEntries}
          archivePassword={activePassword}
          initialHashTarget={toolboxState.hashTarget}
          onClose={() => setToolboxState((s) => ({ ...s, open: false }))}
          onArchiveCreated={(arc) => {
            setArchives((prev) => [arc, ...prev]);
            showToast(`已生成新压缩包：${arc.name}`);
          }}
          onArchiveUpdated={(arc) => {
            setArchives((prev) => prev.map((a) => (a.id === arc.id ? arc : a)));
            if (openArchiveDetails?.archive.id === arc.id) {
              setOpenArchiveDetails({ ...openArchiveDetails, archive: arc });
            }
          }}
          onOpenArchiveRefreshed={(details) => {
            setOpenArchiveDetails(details);
            setArchives((prev) => prev.map((a) => (a.id === details.archive.id ? details.archive : a)));
          }}
        />
      )}

      {integrityResult && (
        <IntegrityTestModal result={integrityResult} onClose={() => setIntegrityResult(null)} />
      )}

      {passwordPrompt && (
        <PasswordPromptModal
          archiveName={passwordPrompt.archiveName}
          error={passwordPrompt.error}
          onSubmit={(pwd) => openArchiveById(passwordPrompt.archiveId, '', pwd, true)}
          onClose={() => setPasswordPrompt(null)}
        />
      )}

      {renamingEntry && (
        <SingleRenameModal
          originalName={renamingEntry.name}
          onSubmit={handleSingleRenameSubmit}
          onClose={() => setRenamingEntry(null)}
        />
      )}
    </div>
  );
}
