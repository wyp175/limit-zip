import {
  File,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileText,
  FileVideo,
  Folder,
} from 'lucide-react';
import type { FileCategory } from '../types/archive';

interface FileTypeIconProps {
  category: FileCategory;
  className?: string;
}

export function FileTypeIcon({ category, className = 'w-4 h-4' }: FileTypeIconProps) {
  switch (category) {
    case 'folder':
      return <Folder className={`${className} text-amber-500 fill-amber-100`} aria-hidden="true" />;
    case 'archive':
      return <FileArchive className={`${className} text-[#188AE2] fill-sky-100`} aria-hidden="true" />;
    case 'image':
      return <FileImage className={`${className} text-violet-600`} aria-hidden="true" />;
    case 'code':
      return <FileCode2 className={`${className} text-emerald-600`} aria-hidden="true" />;
    case 'document':
      return <FileText className={`${className} text-sky-600`} aria-hidden="true" />;
    case 'audio':
      return <FileAudio className={`${className} text-rose-500`} aria-hidden="true" />;
    case 'video':
      return <FileVideo className={`${className} text-orange-500`} aria-hidden="true" />;
    default:
      return <File className={`${className} text-slate-400`} aria-hidden="true" />;
  }
}

/**
 * Custom crisp SVG brand logo inspired by HaoZip's colorful stacked archive mark + 7-Zip precision
 */
export function JiYaLogo({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="5" width="28" height="8" rx="2.5" fill="#188AE2" />
      <rect x="4" y="14" width="28" height="8" rx="2.5" fill="#22A86B" />
      <rect x="4" y="23" width="28" height="8" rx="2.5" fill="#F59E0B" />
      <rect x="14.5" y="4" width="7" height="28" rx="1.5" fill="#0F172A" fillOpacity="0.88" />
      <rect x="16.5" y="7" width="3" height="2" rx="0.5" fill="#FFFFFF" />
      <rect x="16.5" y="11" width="3" height="2" rx="0.5" fill="#FFFFFF" />
      <rect x="16.5" y="15" width="3" height="2" rx="0.5" fill="#FFFFFF" />
      <rect x="16.5" y="19" width="3" height="2" rx="0.5" fill="#FFFFFF" />
      <rect x="16" y="23.5" width="4" height="4.5" rx="1" fill="#38BDF8" />
    </svg>
  );
}
