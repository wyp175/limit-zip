import {
  Download,
  FileArchive,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  PackagePlus,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { ToolboxTab, WorkspaceArchive } from '../types/archive';
import { computeCompressionRatio, formatBytes } from '../utils/archiveUtils';

interface LightModeViewProps {
  archives: WorkspaceArchive[];
  onAddCompress: () => void;
  onOpenLocalArchive: () => void;
  onOpenArchiveInClassic: (archiveId: string) => void;
  onExtractArchive: (archiveId: string) => void;
  onOpenToolbox: (tab: ToolboxTab) => void;
}

export function LightModeView({
  archives,
  onAddCompress,
  onOpenLocalArchive,
  onOpenArchiveInClassic,
  onExtractArchive,
  onOpenToolbox,
}: LightModeViewProps) {
  return (
    <main className="flex-1 overflow-y-auto bg-[#F5F8FC] px-6 py-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Dominant Action Area: Drag/Drop & Two Primary HaoZip Quick Actions */}
        <section className="bg-white border border-[#D8E4F0] rounded-xl p-8">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight text-balance">
                拖入文件，一键傻瓜式压缩或解压
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                核心操作零门槛：拖入 RAR / 7Z / ZIP / TAR.GZ 等压缩包立即免解压预览或一键解压；拖入普通文件一键生成通用 ZIP 或超小 7Z 压缩包。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onAddCompress}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#188AE2] text-white text-sm font-semibold rounded-lg hover:bg-[#1374C0] transition-colors cursor-pointer whitespace-nowrap"
              >
                <PackagePlus className="w-4 h-4" />
                <span>一键压缩文件</span>
              </button>
              <button
                type="button"
                onClick={onOpenLocalArchive}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#EEF5FD] text-[#1472BC] border border-[#C6DDF7] text-sm font-semibold rounded-lg hover:bg-[#E2EFFD] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                <span>打开 RAR / 7Z / ZIP</span>
              </button>
            </div>
          </div>

          {/* 4 Quick Tool Shortcuts (matching HaoZip's clean horizontal shortcut strip) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-7 pt-6 border-t border-[#E8EFF7]">
            <QuickToolCard
              icon={<Layers className="w-5 h-5 text-orange-600" />}
              title="转换压缩格式"
              desc="ZIP 与 7Z 互转瘦身"
              onClick={() => onOpenToolbox('convert')}
            />
            <QuickToolCard
              icon={<ImageIcon className="w-5 h-5 text-violet-600" />}
              title="批量图片压缩"
              desc="保留画质大幅缩小体积"
              onClick={() => onOpenToolbox('image')}
            />
            <QuickToolCard
              icon={<ShieldCheck className="w-5 h-5 text-teal-600" />}
              title="加密与修复校验"
              desc="AES-256 密码与 CRC 校验"
              onClick={() => onOpenToolbox('security')}
            />
            <QuickToolCard
              icon={<FolderOpen className="w-5 h-5 text-[#188AE2]" />}
              title="批量改名 / 哈希"
              desc="包内改名与 MD5 核验"
              onClick={() => onOpenToolbox('rename')}
            />
          </div>
        </section>

        {/* Recent Workspace Archives */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">工作区压缩包</h3>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              共 {archives.length} 个压缩包
            </span>
          </div>

          <div className="bg-white border border-[#D8E4F0] rounded-xl divide-y divide-[#EEF3F8]">
            {archives.map((arc) => (
              <div
                key={arc.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-[#F7FAFE] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileArchive className="w-6 h-6 text-[#188AE2] fill-sky-50 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenArchiveInClassic(arc.id)}
                      className="text-sm font-semibold text-slate-900 hover:text-[#1472BC] hover:underline truncate block text-left cursor-pointer"
                    >
                      {arc.name}
                    </button>
                    <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      {arc.format} · {formatBytes(arc.size)}
                      {arc.uncompressedSize > 0
                        ? ` (压缩比 ${computeCompressionRatio(arc.uncompressedSize, arc.size)}%)`
                        : ''}{' '}
                      · {arc.fileCount} 个文件
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenArchiveInClassic(arc.id)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    包内预览
                  </button>
                  <button
                    type="button"
                    onClick={() => onExtractArchive(arc.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#188AE2] hover:bg-[#1374C0] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>一键解压</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

function QuickToolCard({
  icon,
  title,
  desc,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-start gap-3 p-3.5 rounded-lg bg-[#F4F8FD] hover:bg-[#E7F2FD] transition-colors text-left cursor-pointer"
    >
      <div className="p-2 rounded-lg bg-white shrink-0">{icon}</div>
      <div className="min-w-0">
        <div className="text-[13px] font-semibold text-slate-800 truncate">{title}</div>
        <div className="text-xs text-slate-500 mt-0.5 truncate">{desc}</div>
      </div>
    </button>
  );
}
