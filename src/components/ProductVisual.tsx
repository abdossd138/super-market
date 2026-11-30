import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';

interface ProductVisualProps {
  src: string;
  alt: string;
  className?: string;
  fit?: 'cover' | 'contain' | 'auto';
  eager?: boolean;
}

const SVG_PRESETS: Record<
  string,
  { bg: string; accent: string; label: string; sub: string; shape: 'can' | 'box' | 'bottle' }
> = {
  'svg://sparkling-yuzu': {
    bg: '#F2F7EC',
    accent: '#4D7C0F',
    label: 'YUZU SODA',
    sub: '330 ML · ZERO',
    shape: 'can',
  },
  'svg://artisan-pasta': {
    bg: '#FBF5EC',
    accent: '#B45309',
    label: 'RIGATONI',
    sub: '500 G · DURUM',
    shape: 'box',
  },
  'svg://olive-oil': {
    bg: '#F4F6EE',
    accent: '#3F6212',
    label: 'OLIVE OIL',
    sub: '500 ML · EXTRA',
    shape: 'bottle',
  },
};

export function isVideoMedia(src: string): boolean {
  if (!src) return false;
  const lower = src.trim().toLowerCase();
  return (
    lower.startsWith('data:video/') ||
    /\.(mp4|webm|mov|m4v|ogg)(\?|#|$)/i.test(lower)
  );
}

export function ProductVisual({ src, alt, className = '', fit = 'auto', eager = false }: ProductVisualProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const svgConfig = SVG_PRESETS[src];
  if (svgConfig) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center overflow-hidden select-none ${className}`}
        style={{ backgroundColor: svgConfig.bg }}
        aria-label={alt}
      >
        {svgConfig.shape === 'can' && (
          <svg viewBox="0 0 120 150" className="w-24 h-28 drop-shadow-sm" aria-hidden="true">
            <rect x="30" y="18" width="60" height="114" rx="12" fill="#FFFFFF" stroke={svgConfig.accent} strokeWidth="2.5" />
            <rect x="36" y="12" width="48" height="8" rx="3" fill={svgConfig.accent} />
            <circle cx="60" cy="64" r="18" fill={svgConfig.accent} opacity="0.16" />
            <circle cx="60" cy="64" r="10" fill={svgConfig.accent} />
            <text x="60" y="102" textAnchor="middle" fill="#18181B" fontSize="9" fontWeight="700" fontFamily="monospace">
              {svgConfig.label}
            </text>
            <text x="60" y="114" textAnchor="middle" fill="#71717A" fontSize="6.5" fontFamily="monospace">
              {svgConfig.sub}
            </text>
          </svg>
        )}
        {svgConfig.shape === 'box' && (
          <svg viewBox="0 0 120 150" className="w-24 h-28 drop-shadow-sm" aria-hidden="true">
            <rect x="24" y="20" width="72" height="110" rx="6" fill="#FFFFFF" stroke={svgConfig.accent} strokeWidth="2.5" />
            <rect x="34" y="34" width="52" height="34" rx="4" fill={svgConfig.accent} opacity="0.14" />
            <path d="M44 58 L54 44 L64 58 L74 44" stroke={svgConfig.accent} strokeWidth="3" fill="none" strokeLinecap="round" />
            <text x="60" y="92" textAnchor="middle" fill="#18181B" fontSize="9" fontWeight="700" fontFamily="monospace">
              {svgConfig.label}
            </text>
            <text x="60" y="106" textAnchor="middle" fill="#71717A" fontSize="6.5" fontFamily="monospace">
              {svgConfig.sub}
            </text>
          </svg>
        )}
        {svgConfig.shape === 'bottle' && (
          <svg viewBox="0 0 120 150" className="w-24 h-28 drop-shadow-sm" aria-hidden="true">
            <rect x="50" y="14" width="20" height="16" rx="3" fill={svgConfig.accent} />
            <path
              d="M48 30 L72 30 L82 52 L82 130 C82 134 78 136 74 136 L46 136 C42 136 38 134 38 130 L38 52 Z"
              fill="#FFFFFF"
              stroke={svgConfig.accent}
              strokeWidth="2.5"
            />
            <rect x="44" y="64" width="32" height="50" rx="4" fill={svgConfig.accent} opacity="0.13" />
            <text x="60" y="88" textAnchor="middle" fill="#18181B" fontSize="8" fontWeight="700" fontFamily="monospace">
              {svgConfig.label}
            </text>
            <text x="60" y="100" textAnchor="middle" fill="#71717A" fontSize="6" fontFamily="monospace">
              {svgConfig.sub}
            </text>
          </svg>
        )}
      </div>
    );
  }

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-neutral-100 text-neutral-500 p-4 text-center ${className}`}
        aria-label={alt}
      >
        <Package className="w-8 h-8 opacity-60" />
        <span className="text-xs font-medium line-clamp-2 max-w-[160px]">{alt}</span>
      </div>
    );
  }

  if (isVideoMedia(src)) {
    return (
      <video
        src={src}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        aria-label={alt}
        onError={() => setFailed(true)}
        className={`object-cover ${className}`}
      />
    );
  }

  const lower = src.toLowerCase();
  const isRetailPackshot =
    fit === 'contain' ||
    (fit === 'auto' &&
      (lower.includes('etswaq-egypt.com') ||
        lower.includes('shamel-store.net') ||
        lower.includes('alkhan-mart.com') ||
        lower.includes('raftayep.com') ||
        lower.includes('elmahalawystores.com') ||
        lower.includes('res.cloudinary.com') ||
        lower.endsWith('.png') ||
        lower.endsWith('.webp')));

  return (
    <img
      src={src}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding={eager ? 'sync' : 'async'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${isRetailPackshot ? 'object-contain bg-white p-2' : 'object-cover'} ${className}`}
    />
  );
}
