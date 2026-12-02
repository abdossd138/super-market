import { useEffect, useState } from 'react';

export const BUILTIN_LOGOS = [
  { id: 'logo://bolt', labelAr: 'أيقونة سريعة', labelEn: 'Fast Bolt' },
  { id: 'logo://basket', labelAr: 'سلة تسوق', labelEn: 'Shopping Basket' },
  { id: 'logo://crate', labelAr: 'صندوق طلبات', labelEn: 'Grocery Crate' },
  { id: 'logo://leaf', labelAr: 'ورقة خضراء', labelEn: 'Fresh Leaf' },
  { id: 'logo://star', labelAr: 'نجمة مميزة', labelEn: 'Featured Star' },
] as const;

interface StoreLogoProps {
  logo: string;
  name: string;
  accentColor?: string;
  accentInk?: string;
  glow?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function StoreLogo({
  logo,
  name,
  accentColor = '#C8FF00',
  accentInk = '#07080B',
  glow = true,
  size = 'md',
}: StoreLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logo]);

  const dims =
    size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const iconDims =
    size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';

  const boxStyle: React.CSSProperties = {
    backgroundColor: accentColor,
    color: accentInk,
    boxShadow: glow ? `0 0 18px ${accentColor}55` : undefined,
  };

  if (logo && !logo.startsWith('logo://') && !imgFailed) {
    return (
      <img
        src={logo}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${dims} rounded-lg object-cover shrink-0 border border-white/15`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-lg flex items-center justify-center shrink-0 transition-shadow`}
      style={boxStyle}
      aria-hidden="true"
    >
      {logo === 'logo://basket' ? (
        <svg viewBox="0 0 24 24" className={iconDims} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 10h14l-1.5 9h-11z" />
          <path d="M9 10V6a3 3 0 0 1 6 0v4" />
        </svg>
      ) : logo === 'logo://crate' ? (
        <svg viewBox="0 0 24 24" className={iconDims} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="M3 10h18M9 10v9M15 10v9" />
        </svg>
      ) : logo === 'logo://leaf' ? (
        <svg viewBox="0 0 24 24" className={iconDims} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
          <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
        </svg>
      ) : logo === 'logo://star' ? (
        <svg viewBox="0 0 24 24" className={iconDims} fill="currentColor">
          <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2z" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className={iconDims} fill="currentColor">
          <path d="M13 2L4 14h7l-1 8 10-12h-7l0-8z" />
        </svg>
      )}
    </div>
  );
}
