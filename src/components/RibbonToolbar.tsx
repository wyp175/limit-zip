import {
  Download,
  Eye,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  MonitorDown,
  PackagePlus,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import type { AppViewMode, ToolboxTab } from '../types/archive';
import { JiYaLogo } from './FileTypeIcon';

interface RibbonToolbarProps {
  hasOpenArchive: boolean;
  selectionCount: number;
  canPreviewSelected: boolean;
  viewMode: AppViewMode;
  onAddCompress: () => void;
  onOpenLocalArchive: () => void;
  onExtract: () => void;
  onDelete: () => void;
  onTestIntegrity: () => void;
  onPreview: () => void;
  onOpenToolbox: (tab?: ToolboxTab) => void;
  onToggleViewMode: (mode: AppViewMode) => void;
}

export function RibbonToolbar({
  hasOpenArchive,
  selectionCount,
  canPreviewSelected,
  viewMode,
  onAddCompress,
  onOpenLocalArchive,
  onExtract,
  onDelete,
  onTestIntegrity,
  onPreview,
  onOpenToolbox,
  onToggleViewMode,
}: RibbonToolbarProps) {
  return (
    <header className="shrink-0 bg-gradient-to-b from-[#EAF3FE] to-[#F5F9FF] border-b border-[#D4E2F2] select-none">
      {/* Slim window title row */}
      <div className="flex items-center justify-between gap-4 px-4 py-1.5 border-b border-[#DCE8F5]/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <JiYaLogo className="w-5 h-5 shrink-0" />
          <h1 className="text-[13px] font-semibold text-slate-800 tracking-tight whitespace-nowrap shrink-0">
            极压 7Z
          </h1>
          <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap truncate">
            支持 RAR / 7Z / ZIP / TAR · 傻瓜式核心操作 + 开源 Rust 桌面版源码
          </span>
        </div>

        {/* Classic / Light Mode Switcher (HaoZip's signature dual mode) */}
        <div className="flex items-center gap-1 p-0.5 bg-[#DCE9F8] rounded-md shrink-0" role="tablist" aria-label="界面模式切换">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'classic'}
            onClick={() => onToggleViewMode('classic')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'classic'
                ? 'bg-white text-[#1472BC] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            经典模式
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'light'}
            onClick={() => onToggleViewMode('light')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'light'
                ? 'bg-white text-[#1472BC] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            轻巧模式
          </button>
        </div>
      </div>

      {/* HaoZip Big-Icon Ribbon Bar */}
      <div className="flex items-center justify-between gap-4 px-3 py-2 overflow-x-auto">
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <RibbonButton
            icon={<PackagePlus className="w-6 h-6 text-[#188AE2]" />}
            iconBg="bg-sky-50 border-sky-200/80"
            label="一键压缩"
            title="傻瓜式一键打包文件为 ZIP / 7Z / 加密压缩包"
            onClick={onAddCompress}
          />
          <RibbonButton
            icon={<FolderOpen className="w-6 h-6 text-amber-600" />}
            iconBg="bg-amber-50 border-amber-200/80"
            label="打开压缩包"
            title="打开本地 .rar / .7z / .zip / .tar.gz / .xz 等压缩包"
            onClick={onOpenLocalArchive}
          />
          <RibbonButton
            icon={<Download className="w-6 h-6 text-emerald-600" />}
            iconBg="bg-emerald-50 border-emerald-200/80"
            label="一键解压"
            title={hasOpenArchive ? '立即解压选中项或当前压缩包' : '请先选择一个压缩包'}
            disabled={!hasOpenArchive && selectionCount === 0}
            onClick={onExtract}
          />
          <RibbonButton
            icon={<Trash2 className="w-6 h-6 text-rose-600" />}
            iconBg="bg-rose-50 border-rose-200/80"
            label="删除"
            title="删除选中的文件或压缩包"
            disabled={selectionCount === 0}
            onClick={onDelete}
          />

          <div className="h-10 w-px bg-[#D4E2F2] mx-1.5 shrink-0" aria-hidden="true" />

          <RibbonButton
            icon={<Eye className="w-6 h-6 text-indigo-600" />}
            iconBg="bg-indigo-50 border-indigo-200/80"
            label="闪电预览"
            title="免解压即时预览包内图片、代码与文档"
            disabled={!canPreviewSelected}
            onClick={onPreview}
          />
          <RibbonButton
            icon={<ShieldCheck className="w-6 h-6 text-teal-600" />}
            iconBg="bg-teal-50 border-teal-200/80"
            label="测试校验"
            title="检测 RAR / 7Z / ZIP 压缩包数据完整性"
            disabled={!hasOpenArchive && selectionCount === 0}
            onClick={onTestIntegrity}
          />

          <div className="h-10 w-px bg-[#D4E2F2] mx-1.5 shrink-0" aria-hidden="true" />

          <RibbonButton
            icon={<Layers className="w-6 h-6 text-orange-600" />}
            iconBg="bg-orange-50 border-orange-200/80"
            label="格式转换"
            title="将 RAR / ZIP / 7Z / TAR.GZ 无损转换并瘦身"
            onClick={() => onOpenToolbox('convert')}
          />
          <RibbonButton
            icon={<ImageIcon className="w-6 h-6 text-violet-600" />}
            iconBg="bg-violet-50 border-violet-200/80"
            label="图片压缩"
            title="本地批量无损/有损画质压缩图片"
            onClick={() => onOpenToolbox('image')}
          />
          <RibbonButton
            icon={<Wrench className="w-6 h-6 text-sky-700" />}
            iconBg="bg-blue-50 border-blue-200/80"
            label="工具箱"
            title="MD5/SHA-256 校验、批量重命名、加密注释与重构修复"
            onClick={() => onOpenToolbox('hash')}
          />
          <RibbonButton
            icon={<MonitorDown className="w-6 h-6 text-slate-700" />}
            iconBg="bg-slate-100 border-slate-200/90"
            label="打包EXE源码"
            title="下载开源 Tauri + Rust Windows .exe 安装程序完整源码"
            onClick={() => onOpenToolbox('build-exe')}
          />
        </div>

        {/* Right subtle branding mark */}
        <div className="hidden xl:flex items-center gap-2.5 pr-2 shrink-0">
          <div className="text-right">
            <div className="text-sm font-bold text-[#1575C6] leading-tight tracking-tight">
              极压 7Z
            </div>
            <div className="text-[11px] text-slate-500 leading-tight mt-0.5">
              纯净无广告 · 7-Zip / UnRAR
            </div>
          </div>
          <JiYaLogo className="w-9 h-9" />
        </div>
      </div>
    </header>
  );
}

interface RibbonButtonProps {
  icon: React.ReactNode;
  iconBg: string;
  label: string;
  title: string;
  disabled?: boolean;
  onClick: () => void;
}

function RibbonButton({ icon, iconBg, label, title, disabled, onClick }: RibbonButtonProps) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`group flex flex-col items-center justify-center min-w-[68px] px-2.5 py-1.5 rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 ${
        disabled
          ? 'opacity-40 cursor-not-allowed'
          : 'hover:bg-white/90 hover:shadow-xs active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#188AE2]'
      }`}
    >
      <span
        className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-transform duration-150 ${iconBg} ${
          disabled ? '' : 'group-hover:-translate-y-0.5'
        }`}
      >
        {icon}
      </span>
      <span className="mt-1 text-[12px] font-medium text-slate-700 leading-tight">{label}</span>
    </button>
  );
}
