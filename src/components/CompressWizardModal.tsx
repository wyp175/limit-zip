import { ChevronDown, ChevronRight, FilePlus2, Lock, PackagePlus, Shield, Trash2, Upload, X, Zap } from 'lucide-react';
import { useRef, useState } from 'react';
import { addFilesToExistingArchive, createNewArchive } from '../api/archiveClient';
import type {
  ArchiveDetails,
  ArchiveFormat,
  CompressionMethod,
  WorkspaceArchive,
} from '../types/archive';
import { formatBytes, validateArchiveFilename } from '../utils/archiveUtils';

interface CompressWizardModalProps {
  openArchive: WorkspaceArchive | null;
  currentFolderPath: string;
  archivePassword?: string;
  initialFiles?: File[];
  onClose: () => void;
  onCreatedArchive: (archive: WorkspaceArchive) => void;
  onAddedToArchive: (details: ArchiveDetails) => void;
}

type SimplePresetId = 'universal' | 'compact' | 'encrypted';

const FORMAT_OPTIONS: Array<{ value: ArchiveFormat; label: string }> = [
  { value: '7z', label: '7z (高压缩比 · 推荐)' },
  { value: 'zip', label: 'zip (全平台免装软件打开)' },
  { value: 'tar.gz', label: 'tar.gz (Linux 常用)' },
  { value: 'tar.xz', label: 'tar.xz (LZMA2 流式归档)' },
  { value: 'tar.bz2', label: 'tar.bz2' },
  { value: 'tar', label: 'tar (仅打包不压缩)' },
];

const LEVEL_LABELS: Record<number, string> = {
  0: '0 - 仅存储 (不压缩)',
  1: '1 - 最快压缩',
  3: '3 - 快速压缩',
  5: '5 - 标准压缩 (推荐)',
  7: '7 - 最大压缩',
  9: '9 - 极限最小',
};

export function CompressWizardModal({
  openArchive,
  currentFolderPath,
  archivePassword,
  initialFiles = [],
  onClose,
  onCreatedArchive,
  onAddedToArchive,
}: CompressWizardModalProps) {
  const canAppend = Boolean(openArchive && openArchive.format !== 'RAR');
  const [mode, setMode] = useState<'new' | 'append'>('new');
  const [simplePreset, setSimplePreset] = useState<SimplePresetId>('compact');
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);

  const [files, setFiles] = useState<File[]>(initialFiles);
  const [archiveName, setArchiveName] = useState<string>(() => {
    if (initialFiles.length === 1) {
      return initialFiles[0].name.replace(/\.[^.]+$/, '');
    }
    return `新建压缩包_${new Date().toISOString().slice(0, 10)}`;
  });
  const [format, setFormat] = useState<ArchiveFormat>('7z');
  const [method, setMethod] = useState<CompressionMethod>('LZMA2');
  const [level, setLevel] = useState<number>(5);
  const [solid, setSolid] = useState<boolean>(true);
  const [password, setPassword] = useState<string>('');
  const [encryptHeaders, setEncryptHeaders] = useState<boolean>(true);
  const [comment, setComment] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectSimplePreset = (preset: SimplePresetId) => {
    setSimplePreset(preset);
    if (preset === 'universal') {
      setFormat('zip');
      setMethod('Deflate');
      setLevel(5);
      setSolid(false);
      setEncryptHeaders(false);
    } else if (preset === 'compact') {
      setFormat('7z');
      setMethod('LZMA2');
      setLevel(7);
      setSolid(true);
    } else {
      setFormat('7z');
      setMethod('LZMA2');
      setLevel(7);
      setSolid(true);
      setEncryptHeaders(true);
    }
  };

  const handleFilePick = (picked: FileList | null) => {
    if (!picked || picked.length === 0) return;
    const arr = Array.from(picked);
    setFiles((prev) => [...prev, ...arr]);
    setError('');
  };

  const handleAddSampleBundle = () => {
    const sample1 = new File(
      [
        `# 极压 7Z 压缩测试报告\n生成时间: ${new Date().toLocaleString('zh-CN')}\n\n` +
          '本文件用于测试 7-Zip LZMA2 / Deflate / AES-256 实时压缩能力。\n'.repeat(40),
      ],
      '测试说明文档.md',
      { type: 'text/markdown' }
    );
    const sample2 = new File(
      [
        JSON.stringify(
          {
            app: '极压 7Z',
            engine: '7-Zip + Rust Tauri',
            items: Array.from({ length: 30 }, (_, i) => ({
              id: i + 1,
              module: `module_${String(i + 1).padStart(2, '0')}`,
              checksum: 'CRC32-VERIFIED',
            })),
          },
          null,
          2
        ),
      ],
      'project_config.json',
      { type: 'application/json' }
    );
    setFiles((prev) => [...prev, sample1, sample2]);
    setError('');
  };

  const handleFormatChange = (nextFmt: ArchiveFormat) => {
    setFormat(nextFmt);
    if (nextFmt === '7z') {
      setMethod('LZMA2');
      setSolid(true);
    } else if (nextFmt === 'zip') {
      setMethod('Deflate');
      setSolid(false);
      setEncryptHeaders(false);
    } else if (nextFmt === 'tar') {
      setMethod('Copy');
      setLevel(0);
      setSolid(false);
    } else if (nextFmt === 'tar.gz') {
      setMethod('Deflate');
    } else if (nextFmt === 'tar.bz2') {
      setMethod('BZip2');
    } else if (nextFmt === 'tar.xz') {
      setMethod('LZMA2');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (files.length === 0) {
      setError('请先选择或拖入至少一个需要压缩的文件');
      return;
    }

    if (mode === 'new') {
      const check = validateArchiveFilename(archiveName);
      if (!check.valid) {
        setError(check.error || '请输入合法的压缩包名称');
        return;
      }
      if (simplePreset === 'encrypted' && !password.trim()) {
        setError('已选择「私密加密压缩」，请先输入保护密码');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'append' && openArchive) {
        const updated = await addFilesToExistingArchive(
          openArchive.id,
          files,
          currentFolderPath,
          archivePassword
        );
        onAddedToArchive(updated);
      } else {
        const created = await createNewArchive(files, {
          archiveName: archiveName.trim(),
          format,
          method,
          level,
          solid,
          password,
          encryptHeaders: format === '7z' && Boolean(password) && encryptHeaders,
          comment,
        });
        onCreatedArchive(created);
      }
      onClose();
    } catch (err) {
      setError((err as Error).message || '压缩执行失败');
    } finally {
      setSubmitting(false);
    }
  };

  const totalInputSize = files.reduce((sum, f) => sum + f.size, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compress-wizard-title"
    >
      <div className="w-full max-w-2xl bg-white rounded-xl border border-[#CBD8E8] shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-gradient-to-r from-[#EAF3FE] to-[#F5F9FF] border-b border-[#D8E4F2]">
          <div className="flex items-center gap-2.5">
            <PackagePlus className="w-5 h-5 text-[#188AE2]" aria-hidden="true" />
            <h2 id="compress-wizard-title" className="text-base font-semibold text-slate-900">
              一键压缩文件
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭压缩向导"
            className="p-1 rounded text-slate-500 hover:bg-white hover:text-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {canAppend && openArchive && (
            <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setMode('new')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  mode === 'new' ? 'bg-white text-[#1472BC] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                新建压缩包
              </button>
              <button
                type="button"
                onClick={() => setMode('append')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  mode === 'append' ? 'bg-white text-[#1472BC] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                追加到当前包 ({openArchive.name})
              </button>
            </div>
          )}

          {/* Step 1: Select Files */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                1. 选择要压缩的文件 ({files.length} 个 · {formatBytes(totalInputSize)})
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddSampleBundle}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1472BC] hover:underline cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>生成示例测试文件</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#EEF5FD] text-[#1472BC] rounded hover:bg-[#E0EEFC] cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>添加本地文件</span>
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleFilePick(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            {files.length === 0 ? (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFilePick(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="border border-dashed border-[#B7CEE8] bg-[#F8FBFF] hover:bg-[#EFF6FE] rounded-lg py-6 px-4 text-center cursor-pointer transition-colors"
              >
                <p className="text-sm font-medium text-slate-700">点击选择文件，或直接把文件拖到这里</p>
                <p className="text-xs text-slate-500 mt-1">支持多文件一键打包，也可以点右上角「生成示例测试文件」立即试用</p>
              </div>
            ) : (
              <div className="max-h-32 overflow-y-auto border border-[#DCE5F0] rounded-lg divide-y divide-slate-100 bg-slate-50/50">
                {files.map((f, i) => (
                  <div key={`${f.name}-${i}`} className="flex items-center justify-between px-3 py-1.5 text-xs">
                    <span className="truncate text-slate-800 font-medium">{f.name}</span>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono tabular-nums text-slate-500">{formatBytes(f.size)}</span>
                      <button
                        type="button"
                        aria-label={`移除 ${f.name}`}
                        onClick={() => setFiles((prev) => prev.filter((_, idx) => idx !== i))}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {mode === 'new' && (
            <>
              {/* Step 2: Foolproof 3-Button Choice */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">2. 选择压缩方式（傻瓜式一键预设）</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => selectSimplePreset('universal')}
                    className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                      simplePreset === 'universal'
                        ? 'border-[#188AE2] bg-[#EDF6FE]'
                        : 'border-[#DCE5F0] hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <Zap className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                      <span>发给别人用 (ZIP)</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">手机电脑都能直接打开，最快</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => selectSimplePreset('compact')}
                    className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                      simplePreset === 'compact'
                        ? 'border-[#188AE2] bg-[#EDF6FE]'
                        : 'border-[#DCE5F0] hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <PackagePlus className="w-3.5 h-3.5 text-[#188AE2]" aria-hidden="true" />
                      <span>体积最小 (7Z 推荐)</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">7-Zip LZMA2 固实，省空间</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => selectSimplePreset('encrypted')}
                    className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                      simplePreset === 'encrypted'
                        ? 'border-[#188AE2] bg-[#EDF6FE]'
                        : 'border-[#DCE5F0] hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <Shield className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      <span>私密加密 (AES-256)</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">强密码保护并隐藏包内文件名</div>
                  </button>
                </div>
              </div>

              {/* Archive Filename */}
              <div>
                <label htmlFor="archive-name-input" className="block text-xs font-semibold text-slate-700 mb-1">
                  3. 压缩包名称
                </label>
                <div className="flex items-center">
                  <input
                    id="archive-name-input"
                    type="text"
                    value={archiveName}
                    onChange={(e) => setArchiveName(e.target.value)}
                    placeholder="例如：项目备份_2026"
                    className="flex-1 h-9 px-3 text-sm border border-[#CBD8E8] rounded-l-md focus:outline-none focus:border-[#188AE2]"
                  />
                  <span className="h-9 px-3 flex items-center bg-slate-100 border border-l-0 border-[#CBD8E8] rounded-r-md text-xs font-mono text-slate-600">
                    .{format}
                  </span>
                </div>
              </div>

              {/* Password box shown automatically when Encrypted preset is chosen */}
              {simplePreset === 'encrypted' && (
                <div className="p-3.5 bg-[#F8FAFD] border border-[#BFD9F5] rounded-lg space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Lock className="w-3.5 h-3.5 text-[#188AE2]" aria-hidden="true" />
                    <span>设置解压密码 (AES-256)</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="请输入保护密码..."
                      aria-label="压缩包加密密码"
                      className="h-9 px-3 text-xs border border-[#CBD8E8] rounded-md bg-white focus:outline-none focus:border-[#188AE2]"
                    />
                    {format === '7z' && (
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={encryptHeaders}
                          onChange={(e) => setEncryptHeaders(e.target.checked)}
                          className="rounded border-slate-300 text-[#188AE2]"
                        />
                        <span>同时加密文件名 (隐藏目录)</span>
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* Collapsible Advanced 7-Zip Parameters (Hidden by default for foolproof simplicity) */}
              <div className="border-t border-[#E6EEF6] pt-3">
                <button
                  type="button"
                  aria-expanded={showAdvanced}
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#1472BC] cursor-pointer"
                >
                  {showAdvanced ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronRight className="w-4 h-4" />
                  )}
                  <span>展开高级 7-Zip 参数（格式 / 算法 / 压缩等级 / 固实 / 注释）</span>
                </button>

                {showAdvanced && (
                  <div className="mt-3 p-4 bg-[#F8FAFD] border border-[#E1EBF5] rounded-lg space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label htmlFor="archive-format-select" className="block text-xs font-semibold text-slate-700 mb-1">
                          输出格式
                        </label>
                        <select
                          id="archive-format-select"
                          value={format}
                          onChange={(e) => handleFormatChange(e.target.value as ArchiveFormat)}
                          className="w-full h-8.5 px-2.5 text-xs border border-[#CBD8E8] rounded-md bg-white"
                        >
                          {FORMAT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label htmlFor="archive-method-select" className="block text-xs font-semibold text-slate-700 mb-1">
                          7-Zip 压缩算法
                        </label>
                        <select
                          id="archive-method-select"
                          value={method}
                          onChange={(e) => setMethod(e.target.value as CompressionMethod)}
                          disabled={format === 'tar' || format === 'tar.gz' || format === 'tar.bz2' || format === 'tar.xz'}
                          className="w-full h-8.5 px-2.5 text-xs border border-[#CBD8E8] rounded-md bg-white disabled:bg-slate-100"
                        >
                          {format === '7z' ? (
                            <>
                              <option value="LZMA2">LZMA2 (多线程高压缩)</option>
                              <option value="LZMA">LZMA</option>
                              <option value="PPMd">PPMd (文本/源码专精)</option>
                              <option value="BZip2">BZip2</option>
                            </>
                          ) : format === 'zip' ? (
                            <>
                              <option value="Deflate">Deflate (最通用)</option>
                              <option value="BZip2">BZip2</option>
                              <option value="LZMA">LZMA</option>
                            </>
                          ) : (
                            <option value={method}>{method}</option>
                          )}
                        </select>
                      </div>

                      <div>
                        <label htmlFor="archive-level-select" className="block text-xs font-semibold text-slate-700 mb-1">
                          压缩等级
                        </label>
                        <select
                          id="archive-level-select"
                          value={level}
                          onChange={(e) => setLevel(Number(e.target.value))}
                          disabled={format === 'tar'}
                          className="w-full h-8.5 px-2.5 text-xs border border-[#CBD8E8] rounded-md bg-white disabled:bg-slate-100"
                        >
                          {Object.entries(LEVEL_LABELS).map(([val, text]) => (
                            <option key={val} value={val}>
                              {text}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-end pb-1">
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={solid}
                            disabled={format !== '7z'}
                            onChange={(e) => setSolid(e.target.checked)}
                            className="rounded border-slate-300 text-[#188AE2]"
                          />
                          <span>启用固实压缩 (Solid)</span>
                        </label>
                      </div>
                    </div>

                    {simplePreset !== 'encrypted' && (format === '7z' || format === 'zip') && (
                      <div>
                        <label htmlFor="advanced-password-input" className="block text-xs font-semibold text-slate-700 mb-1">
                          可选 AES-256 密码（留空则不加密）
                        </label>
                        <input
                          id="advanced-password-input"
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="留空则不加密"
                          className="w-full h-8.5 px-3 text-xs border border-[#CBD8E8] rounded-md bg-white"
                        />
                      </div>
                    )}

                    <div>
                      <label htmlFor="archive-comment-input" className="block text-xs font-semibold text-slate-700 mb-1">
                        压缩包注释（可选）
                      </label>
                      <input
                        id="archive-comment-input"
                        type="text"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="记录版本说明或文件用途..."
                        className="w-full h-8.5 px-3 text-xs border border-[#CBD8E8] rounded-md bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {error && (
            <div role="alert" className="px-3 py-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-md">
              {error}
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-3 bg-[#F6F9FD] border-t border-[#DCE5F0]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-[#CBD8E8] rounded-md hover:bg-slate-50 cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="px-5 py-2 text-xs font-semibold text-white bg-[#188AE2] rounded-md hover:bg-[#1374C0] disabled:opacity-50 cursor-pointer transition-colors"
          >
            {submitting ? '正在极速压缩...' : mode === 'append' ? '立即添加到压缩包' : '立即压缩'}
          </button>
        </div>
      </div>
    </div>
  );
}
