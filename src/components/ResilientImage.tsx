import { useState } from 'react';
import { Building2, FileText, ScanLine } from 'lucide-react';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackType: 'logo' | 'rx' | 'xray';
  fallbackLabel?: string;
}

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackType,
  fallbackLabel,
}: ResilientImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    if (fallbackType === 'logo') {
      return (
        <div
          className={`flex items-center justify-center bg-[#F0FDFA] text-[#0F766E] border border-[#E2E8F0] rounded ${className}`}
          aria-label={alt}
        >
          <Building2 className="w-5 h-5" />
        </div>
      );
    }

    if (fallbackType === 'xray') {
      return (
        <div
          className={`flex flex-col items-center justify-center bg-[#0F172A] text-[#CBD5E1] rounded p-3 gap-1.5 ${className}`}
          aria-label={alt}
        >
          <ScanLine className="w-7 h-7 text-[#5EEAD4]" />
          <span className="font-mono text-[11px] text-center">{fallbackLabel || 'DICOM Chest X-Ray'}</span>
        </div>
      );
    }

    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0] rounded p-3 gap-1.5 ${className}`}
        aria-label={alt}
      >
        <FileText className="w-7 h-7 text-[#0F766E]" />
        <span className="font-mono text-[11px] text-center">{fallbackLabel || 'Handwritten Rx Pad'}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
