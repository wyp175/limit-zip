import { CheckCircle2, Lock, Pencil, X, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { IntegrityTestResult } from '../types/archive';

export function IntegrityTestModal({
  result,
  onClose,
}: {
  result: IntegrityTestResult;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="integrity-modal-title"
    >
      <div className="w-full max-w-lg bg-white rounded-xl border border-[#CBD8E8] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#F4F8FD] border-b border-[#DCE5F0]">
          <h2 id="integrity-modal-title" className="text-sm font-semibold text-slate-900">
            7-Zip 完整性测试报告
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭测试报告"
            className="p-1 rounded text-slate-500 hover:bg-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-start gap-3">
            {result.ok ? (
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-900">{result.archiveName}</div>
              <p className="text-xs text-slate-600">{result.summary}</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 p-3 bg-[#F8FAFD] border border-[#E2EAF4] rounded-lg text-xs font-mono tabular-nums">
            <div>
              <div className="text-slate-500">已校验文件</div>
              <div className="text-sm font-semibold text-slate-900 mt-0.5">{result.testedFiles} 个</div>
            </div>
            <div>
              <div className="text-slate-500">已校验目录</div>
              <div className="text-sm font-semibold text-slate-900 mt-0.5">{result.testedFolders} 个</div>
            </div>
            <div>
              <div className="text-slate-500">检验耗时</div>
              <div className="text-sm font-semibold text-slate-900 mt-0.5">{result.durationMs} ms</div>
            </div>
          </div>

          <details className="text-xs">
            <summary className="cursor-pointer text-slate-600 hover:text-slate-900 font-medium">
              查看 7-Zip 内核详细输出
            </summary>
            <pre className="mt-2 max-h-40 overflow-auto p-3 bg-slate-900 text-slate-100 rounded-md font-mono text-[11px] whitespace-pre-wrap">
              {result.rawOutput || 'No output'}
            </pre>
          </details>
        </div>

        <div className="flex justify-end px-5 py-3 bg-[#F6F9FD] border-t border-[#DCE5F0]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold bg-[#188AE2] text-white rounded-md hover:bg-[#1374C0] cursor-pointer"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}

export function PasswordPromptModal({
  archiveName,
  error,
  onSubmit,
  onClose,
}: {
  archiveName: string;
  error?: string;
  onSubmit: (password: string) => void;
  onClose: () => void;
}) {
  const [pwd, setPwd] = useState('');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwd-modal-title"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(pwd);
        }}
        className="w-full max-w-sm bg-white rounded-xl border border-[#CBD8E8] shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#F4F8FD] border-b border-[#DCE5F0]">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-600" />
            <h2 id="pwd-modal-title" className="text-sm font-semibold text-slate-900">
              输入压缩包解密密码
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label="取消输入密码" className="text-slate-500 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <p className="text-xs text-slate-600">
            <span className="font-semibold text-slate-900">{archiveName}</span> 受 AES-256 加密保护，请输入密码继续访问。
          </p>
          <input
            type="password"
            autoFocus
            value={pwd}
            onChange={(e) => setPwd(e.target.value)}
            placeholder="请输入密码..."
            aria-label="解密密码"
            className="w-full h-9 px-3 text-sm border border-[#CBD8E8] rounded-md focus:outline-none focus:border-[#188AE2]"
          />
          {error && <div className="text-xs text-rose-600">{error}</div>}
        </div>

        <div className="flex justify-end gap-2 px-5 py-3 bg-[#F6F9FD] border-t border-[#DCE5F0]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-[#CBD8E8] rounded-md cursor-pointer"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 text-xs font-semibold bg-[#188AE2] text-white rounded-md hover:bg-[#1374C0] cursor-pointer"
          >
            确定解锁
          </button>
        </div>
      </form>
    </div>
  );
}

export function SingleRenameModal({
  originalName,
  onSubmit,
  onClose,
}: {
  originalName: string;
  onSubmit: (newName: string) => void;
  onClose: () => void;
}) {
  const [nextName, setNextName] = useState(originalName);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rename-modal-title"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (nextName.trim()) onSubmit(nextName.trim());
        }}
        className="w-full max-w-sm bg-white rounded-xl border border-[#CBD8E8] shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#F4F8FD] border-b border-[#DCE5F0]">
          <div className="flex items-center gap-2">
            <Pencil className="w-4 h-4 text-[#188AE2]" />
            <h2 id="rename-modal-title" className="text-sm font-semibold text-slate-900">
              重命名包内文件
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label="取消重命名" className="text-slate-500 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-2">
          <label htmlFor="single-rename-input" className="block text-xs font-medium text-slate-600">
            新文件名
          </label>
          <input
            id="single-rename-input"
            type="text"
            autoFocus
            value={nextName}
            onChange={(e) => setNextName(e.target.value)}
            className="w-full h-9 px-3 text-sm border border-[#CBD8E8] rounded-md focus:outline-none focus:border-[#188AE2]"
          />
        </div>

        <div className="flex justify-end gap-2 px-5 py-3 bg-[#F6F9FD] border-t border-[#DCE5F0]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-[#CBD8E8] rounded-md cursor-pointer"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 text-xs font-semibold bg-[#188AE2] text-white rounded-md hover:bg-[#1374C0] cursor-pointer"
          >
            确认修改
          </button>
        </div>
      </form>
    </div>
  );
}
