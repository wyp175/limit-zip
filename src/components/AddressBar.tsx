import { ArrowLeft, ArrowRight, ArrowUp, ChevronRight, Home, RefreshCw, Search, X } from 'lucide-react';
import type { FileCategory } from '../types/archive';

interface AddressBarProps {
  openArchiveName: string | null;
  currentFolderPath: string;
  canGoBack: boolean;
  canGoForward: boolean;
  canGoUp: boolean;
  searchQuery: string;
  categoryFilter: FileCategory | 'all';
  isLoading: boolean;
  onBack: () => void;
  onForward: () => void;
  onUp: () => void;
  onRefresh: () => void;
  onNavigateRoot: () => void;
  onNavigateArchivePath: (folderPath: string) => void;
  onSearchChange: (q: string) => void;
  onCategoryFilterChange: (cat: FileCategory | 'all') => void;
}

export function AddressBar({
  openArchiveName,
  currentFolderPath,
  canGoBack,
  canGoForward,
  canGoUp,
  searchQuery,
  categoryFilter,
  isLoading,
  onBack,
  onForward,
  onUp,
  onRefresh,
  onNavigateRoot,
  onNavigateArchivePath,
  onSearchChange,
  onCategoryFilterChange,
}: AddressBarProps) {
  const pathSegments = currentFolderPath ? currentFolderPath.split('/').filter(Boolean) : [];

  return (
    <div className="shrink-0 flex flex-wrap items-center gap-2 px-3 py-1.5 bg-white border-b border-[#DCE5F0]">
      {/* HaoZip navigation buttons: Back, Forward, Up, Refresh */}
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={onBack}
          disabled={!canGoBack}
          aria-label="后退"
          title="后退"
          className="p-1.5 rounded text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onForward}
          disabled={!canGoForward}
          aria-label="前进"
          title="前进"
          className="p-1.5 rounded text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onUp}
          disabled={!canGoUp}
          aria-label="返回上层目录"
          title="返回上层目录"
          className="p-1.5 rounded text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onRefresh}
          aria-label="刷新列表"
          title="刷新当前目录"
          className="p-1.5 rounded text-slate-600 hover:bg-slate-100 cursor-pointer transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#188AE2]' : ''}`} />
        </button>
      </div>

      {/* Breadcrumb Path Bar */}
      <nav
        aria-label="当前目录路径"
        className="flex-1 min-w-[200px] flex items-center gap-1 h-8 px-2.5 bg-[#F8FAFD] border border-[#D4DFEC] rounded-md overflow-x-auto text-[13px]"
      >
        <button
          type="button"
          onClick={onNavigateRoot}
          className={`flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[#E7F1FC] hover:text-[#1472BC] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            !openArchiveName ? 'font-semibold text-slate-800' : 'text-slate-600'
          }`}
        >
          <Home className="w-3.5 h-3.5 text-[#188AE2]" aria-hidden="true" />
          <span>工作区</span>
        </button>

        {openArchiveName && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <button
              type="button"
              onClick={() => onNavigateArchivePath('')}
              className={`px-1.5 py-0.5 rounded hover:bg-[#E7F1FC] hover:text-[#1472BC] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                pathSegments.length === 0 ? 'font-semibold text-slate-900' : 'text-slate-600'
              }`}
            >
              {openArchiveName}
            </button>
          </>
        )}

        {pathSegments.map((seg, idx) => {
          const fullPath = pathSegments.slice(0, idx + 1).join('/');
          const isLast = idx === pathSegments.length - 1;
          return (
            <span key={fullPath} className="flex items-center gap-1 shrink-0">
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <button
                type="button"
                onClick={() => onNavigateArchivePath(fullPath)}
                className={`px-1.5 py-0.5 rounded hover:bg-[#E7F1FC] hover:text-[#1472BC] transition-colors whitespace-nowrap cursor-pointer ${
                  isLast ? 'font-semibold text-slate-900' : 'text-slate-600'
                }`}
              >
                {seg}
              </button>
            </span>
          );
        })}
      </nav>

      {/* Filter Type selector (when inside an archive) */}
      {openArchiveName && (
        <div className="hidden lg:flex items-center gap-1 p-0.5 bg-slate-100 rounded-md shrink-0" role="group" aria-label="按类型筛选">
          {(
            [
              { id: 'all', label: '全部' },
              { id: 'image', label: '图片' },
              { id: 'code', label: '代码' },
              { id: 'document', label: '文档' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onCategoryFilterChange(item.id)}
              className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                categoryFilter === item.id
                  ? 'bg-white text-[#1472BC] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* HaoZip Search Box (supports inside-archive recursive lookup) */}
      <div className="relative w-full sm:w-64 lg:w-72 shrink-0">
        <Search
          className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={openArchiveName ? '当前目录查找 (支持包内查找)' : '搜索工作区压缩包...'}
          aria-label={openArchiveName ? '包内文件搜索' : '搜索工作区压缩包'}
          className="w-full h-8 pl-8 pr-7 text-[13px] bg-[#F8FAFD] border border-[#D4DFEC] rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#188AE2] focus:ring-2 focus:ring-[#188AE2]/15 transition-all"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="清除搜索"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
