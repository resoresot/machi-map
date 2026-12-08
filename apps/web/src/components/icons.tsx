// Hand-made line icons (stroke follows currentColor). 24px grid, rounded joins.
import type { SVGProps } from 'react';
type P = SVGProps<SVGSVGElement> & { size?: number };
const base = (size = 22): SVGProps<SVGSVGElement> => ({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false });

export const ISearch = ({ size, ...p }: P) => <svg {...base(size)} {...p}><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 4.5 4.5" /></svg>;
export const ILocate = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M20.5 3.5 3.8 10.4c-.6.3-.5 1.1.1 1.3l6.6 1.8 1.8 6.6c.2.6 1 .7 1.3.1z" /></svg>;
export const IHome = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M4 11.2 12 4.5l8 6.7V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.2H9v5.2H5.5A1.5 1.5 0 0 1 4 19z" /></svg>;
export const IBook = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M12 6.5c-2-1.6-4.6-2-8-1.6v13.3c3.4-.4 6 0 8 1.6 2-1.6 4.6-2 8-1.6V4.9c-3.4-.4-6 0-8 1.6zM12 6.5v13.3" /></svg>;
export const IHeart = ({ size, filled, ...p }: P & { filled?: boolean }) => <svg {...base(size)} {...p} fill={filled ? 'currentColor' : 'none'}><path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z" /></svg>;
export const IPlus = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M12 5v14M5 12h14" /></svg>;
export const IMinus = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M5 12h14" /></svg>;
export const ITrain = ({ size, ...p }: P) => <svg {...base(size)} {...p}><rect x="5.5" y="3.5" width="13" height="14" rx="3.5" /><path d="M5.5 11h13M9 14.5h.01M15 14.5h.01M8 21l1.8-3.5M16 21l-1.8-3.5" /></svg>;
export const IClose = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M6 6l12 12M18 6 6 18" /></svg>;
export const IBack = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M15 5l-7 7 7 7" /></svg>;
export const IPin = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.4" /></svg>;
export const IClock = ({ size, ...p }: P) => <svg {...base(size)} {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>;
export const ILink = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>;
export const IPhone = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M6.5 3.5h2.6l1.4 4-2 1.3a11 11 0 0 0 6.7 6.7l1.3-2 4 1.4v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z" /></svg>;
export const IShare = ({ size, ...p }: P) => <svg {...base(size)} {...p}><circle cx="17.5" cy="5.5" r="2.5" /><circle cx="6.5" cy="12" r="2.5" /><circle cx="17.5" cy="18.5" r="2.5" /><path d="m8.7 10.8 6.6-3.9M8.7 13.2l6.6 3.9" /></svg>;
export const IBookmark = ({ size, filled, ...p }: P & { filled?: boolean }) => <svg {...base(size)} {...p} fill={filled ? 'currentColor' : 'none'}><path d="M6.5 4h11v16.5L12 16.6l-5.5 3.9z" /></svg>;
export const IGrid = ({ size, ...p }: P) => <svg {...base(size)} {...p}><rect x="4" y="4" width="6.5" height="6.5" rx="2" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="2" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="2" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2" /></svg>;
export const ILayers = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="m12 4 8.5 4.5L12 13 3.5 8.5z" /><path d="m3.5 12.5 8.5 4.5 8.5-4.5" /></svg>;
export const IInfo = ({ size, ...p }: P) => <svg {...base(size)} {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></svg>;
export const IEdit = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M5 19l1-4 9.5-9.5a2.1 2.1 0 0 1 3 3L9 18z" /><path d="M5 19h14" /></svg>;
export const ISprout = ({ size, ...p }: P) => <svg {...base(size)} {...p} strokeWidth={1.7}><path d="M12 21v-8" /><path d="M12 13c0-4 2.5-6.5 7-6.5 0 4.3-2.6 6.5-7 6.5z" fill="#9CC37E" stroke="#5E8A4A" /><path d="M12 15.5c0-3.3-2-5.3-5.6-5.3 0 3.5 2.1 5.3 5.6 5.3z" fill="#B7D79A" stroke="#5E8A4A" /></svg>;
export const IXmasTree = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p} strokeWidth={1.7}>
    <path d="M12 3.2 13 5.2l2 .3-1.4 1.3.3 2-1.9-1-1.9 1 .3-2L9 5.5l2-.3z" fill="#E8B64C" stroke="#B68022" strokeWidth={1.2} />
    <path d="M12 7.5 7.5 13h2.4L6 18h12l-3.9-5h2.4z" fill="currentColor" fillOpacity={0.22} />
    <path d="M12 18v3" />
    <circle cx="10.5" cy="14.5" r="0.9" fill="#D9535E" stroke="none" />
    <circle cx="14" cy="16" r="0.9" fill="#E8B64C" stroke="none" />
  </svg>
);
export const IXmasGarland = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 420 26" preserveAspectRatio="xMidYMin meet" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="xg-bulb" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#FFFBE0" />
        <stop offset="55%" stopColor="#FFD768" />
        <stop offset="100%" stopColor="#FFD768" stopOpacity="0" />
      </radialGradient>
    </defs>
    {/* evergreen pine swag */}
    <path d="M-8 0 Q55 18 110 6 Q165 20 210 8 Q255 20 310 6 Q365 18 428 0 L428 0 L-8 0 Z" fill="#234F34" />
    <path d="M-8 0 Q55 14 110 4 Q165 16 210 6 Q255 16 310 4 Q365 14 428 0 L428 0 L-8 0 Z" fill="#326B46" />
    {/* gold fairy light cord */}
    <path d="M0 4 Q55 20 110 8 Q165 21 210 10 Q255 21 310 8 Q365 20 420 4" fill="none" stroke="#F4CF6A" strokeWidth="1.2" strokeOpacity="0.85" />
    {/* twinkling warm bulbs */}
    {[22, 56, 88, 134, 168, 252, 286, 332, 366, 398].map((cx, i) => (
      <g key={cx}>
        <circle cx={cx} cy={i % 2 === 0 ? 12 : 16} r="5.5" fill="url(#xg-bulb)" />
        <circle cx={cx} cy={i % 2 === 0 ? 12 : 16} r="2.1" fill="#FFF9D6" />
      </g>
    ))}
    {/* holly berries */}
    {[[40, 10], [108, 7], [150, 13], [270, 13], [312, 7], [380, 10]].map(([x, y]) => (
      <g key={`${x}-${y}`}>
        <circle cx={x - 2.2} cy={y} r="2.2" fill="#D93A46" />
        <circle cx={x + 2} cy={y + 1.2} r="2.1" fill="#C22B38" />
        <circle cx={x} cy={y - 1.8} r="1.9" fill="#E64E58" />
      </g>
    ))}
    {/* center red ribbon bow & gold bells */}
    <g transform="translate(210 11)">
      <path d="M-2 0 C-10 -8 -18 -5 -15 3 C-12 8 -4 5 -2 2 Z" fill="#D63643" stroke="#8F1D27" strokeWidth="0.9" />
      <path d="M2 0 C10 -8 18 -5 15 3 C12 8 4 5 2 2 Z" fill="#D63643" stroke="#8F1D27" strokeWidth="0.9" />
      <path d="M-2 2 L-9 12 L-3 10 L-1 3 Z" fill="#B82935" />
      <path d="M2 2 L9 12 L3 10 L1 3 Z" fill="#B82935" />
      <circle cx="-3.6" cy="9.2" r="3.4" fill="#F2BE46" stroke="#B67C1E" strokeWidth="0.8" />
      <circle cx="3.6" cy="9.2" r="3.4" fill="#F2BE46" stroke="#B67C1E" strokeWidth="0.8" />
      <circle cx="0" cy="0.5" r="3.2" fill="#E44753" stroke="#8F1D27" strokeWidth="0.9" />
    </g>
  </svg>
);
export const IExternal = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M14 4h6v6M20 4l-8.5 8.5M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" /></svg>;
export const IMap = ({ size, ...p }: P) => <svg {...base(size)} {...p}><path d="M3.5 6.5 9 4.5l6 2 5.5-2v13L15 19.5l-6-2-5.5 2zM9 4.5v13M15 6.5v13" /></svg>;
export const ICompass = ({ size = 22, bearing = 0, ...p }: P & { bearing?: number }) => (
  <svg {...base(size)} {...p} style={{ transform: `rotate(${-bearing}deg)`, transition: 'transform .08s linear' }}>
    <polygon points="12,3.5 15.2,12 12,10.6 8.8,12" fill="#C93B48" stroke="#A62A36" strokeWidth={1.1} />
    <polygon points="12,20.5 15.2,12 12,13.4 8.8,12" fill="#B5A695" stroke="#8C7B6B" strokeWidth={1.1} />
    <circle cx="12" cy="12" r="1.4" fill="#FFFDF8" stroke="none" />
  </svg>
);

// amenity line icons, readable at 16px
export const AmenityIcon = ({ k, size = 18 }: { k: string; size?: number }) => {
  const s = base(size);
  switch (k) {
    case 'stroller': return <svg {...s}><path d="M5 5h2.5l2 8h8l1.5-5.5H9" /><circle cx="9.5" cy="18" r="1.8" /><circle cx="16.5" cy="18" r="1.8" /></svg>;
    case 'highchair': return <svg {...s}><path d="M8 4v9h8M16 4v9M7 13l-1.5 7M17 13l1.5 7M8 9h8" /></svg>;
    case 'kids_menu': return <svg {...s}><path d="M4 13h16a8 8 0 0 1-16 0z" /><path d="M9 9c0-2 1-3 3-4M13 9c0-1.5.8-2.5 2.5-3" /></svg>;
    case 'nursing_room': return <svg {...s}><path d="M9 3.5h6M10 3.5v3l-2 2.5V19a1.5 1.5 0 0 0 1.5 1.5h5A1.5 1.5 0 0 0 16 19V9l-2-2.5v-3M8 12h8" /></svg>;
    case 'diaper_change': return <svg {...s}><path d="M4 8h16v3a8 8 0 0 1-16 0z" /><path d="M4 11c3 0 5 2 5.5 5M20 11c-3 0-5 2-5.5 5" /></svg>;
    case 'toilet': return <svg {...s}><path d="M6 4h5v7H6zM6 11h12a6 6 0 0 1-6 6h-.5L12 20H9l.5-3" /></svg>;
    case 'playground': return <svg {...s}><path d="M4 20 9 5h2l9 15M7.5 10h11M10 5l9.5 15" /></svg>;
    case 'parking': return <svg {...s}><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M10 16V8h3a2.5 2.5 0 0 1 0 5h-3" /></svg>;
    case 'step_free': return <svg {...s}><path d="M4 18h16M4 18l5-5h11" /></svg>;
    case 'shade': return <svg {...s}><path d="M3.5 12a8.5 8.5 0 0 1 17 0zM12 12v8M12 3.5V2" /></svg>;
    default: return <svg {...s}><circle cx="12" cy="12" r="3" /></svg>;
  }
};
