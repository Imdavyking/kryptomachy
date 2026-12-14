import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;
const base = (p: P): P => ({
  viewBox: "0 0 32 32",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  ...p,
});

export const Pistol = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 10h20a2 2 0 0 1 2 2v3H13.5l-1.2 1.6H10l-1 8.4H5.6L7 16.6" />
    <path d="M4 10v6h3M18 15v2.5a1.2 1.2 0 0 0 1.2 1.2H21" />
    <path d="M26 12h2" />
  </svg>
);
export const Shotgun = (p: P) => (
  <svg {...base(p)}>
    <path d="M3 13h18M3 16h18" />
    <path d="M21 12l4-1 4 1.5v4l-4 1-4-1v-5z" opacity="0" />
    <path d="M21 12.5h3.5L29 22l-4 1.5L21 16.5" />
    <path d="M12 16v3.5h4V16" />
  </svg>
);
export const Sword = (p: P) => (
  <svg {...base(p)}>
    <path d="M26 6v6L13 25l-3-3L23 9z" transform="translate(-1 0)" />
    <path d="M9 17l6 6M7 25l-3 3M10 22l-3 3" />
    <path d="M24 8l-3 3" opacity="0" />
  </svg>
);
export const Grenade = (p: P) => (
  <svg {...base(p)}>
    <circle cx="15" cy="19" r="8" />
    <path d="M12 11V8h6v3M18 8l5-2.5M22 4l2 3M8 17h14M8 21h14M15 11v16" opacity="0.9" />
  </svg>
);
export const Bow = (p: P) => (
  <svg {...base(p)}>
    <path d="M9 4c12 3 12 21 0 24" />
    <path d="M9 4v24" strokeDasharray="1 0" />
    <path d="M3 16h22M20 11l5 5-5 5" />
  </svg>
);

export const WEAPON_ICONS = [Pistol, Shotgun, Sword, Grenade, Bow];

export const Lock = (p: P) => (
  <svg {...base(p)}>
    <rect x="7" y="14" width="18" height="12" rx="3" />
    <path d="M11 14v-3a5 5 0 0 1 10 0v3" />
  </svg>
);
export const Wallet = (p: P) => (
  <svg {...base(p)}>
    <path d="M5 10a3 3 0 0 1 3-3h16v5" />
    <rect x="5" y="10" width="22" height="15" rx="3" />
    <circle cx="22" cy="17.5" r="1.4" fill="currentColor" />
  </svg>
);
export const Speaker = ({ off, ...p }: P & { off?: boolean }) => (
  <svg {...base(p)}>
    <path d="M6 13h4l6-5v16l-6-5H6z" />
    {off ? <path d="M21 12l6 8M27 12l-6 8" /> : <path d="M21 12a6 6 0 0 1 0 8M24 9a10 10 0 0 1 0 14" />}
  </svg>
);
export const Refresh = (p: P) => (
  <svg {...base(p)}>
    <path d="M25 11a10 10 0 0 0-18 2M7 7v6h6M7 21a10 10 0 0 0 18-2M25 25v-6h-6" />
  </svg>
);
export const External = (p: P) => (
  <svg {...base(p)}>
    <path d="M13 8H8v16h16v-5M18 6h8v8M26 6L14 18" />
  </svg>
);
export const Check = (p: P) => (
  <svg {...base(p)}>
    <path d="M7 17l6 6 12-13" />
  </svg>
);
export const Logo = (p: P) => (
  <svg {...base(p)} strokeWidth={2.4}>
    <path d="M7 7l18 18M25 7L7 25" />
    <circle cx="16" cy="16" r="3.2" fill="currentColor" stroke="none" />
  </svg>
);
export const Power = (p: P) => (
  <svg {...base(p)}>
    <path d="M16 5v10M9.5 9a9 9 0 1 0 13 0" />
  </svg>
);
export const Copy = (p: P) => (
  <svg {...base(p)}>
    <rect x="11" y="11" width="15" height="15" rx="3" />
    <path d="M21 11V8a3 3 0 0 0-3-3H8a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h3" />
  </svg>
);
