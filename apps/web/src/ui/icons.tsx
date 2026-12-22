import type { PrimitiveKind } from '@charm-studio/document';

/** Simple isometric primitive icons (original artwork). */
const paths: Record<PrimitiveKind, React.ReactNode> = {
  box: (
    <>
      <path d="M12 3 20 7.5v9L12 21 4 16.5v-9z" />
      <path d="M4 7.5 12 12l8-4.5M12 12v9" />
    </>
  ),
  roundedBox: (
    <>
      <path d="M8 4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z" />
      <path d="M4 10h16" />
    </>
  ),
  cylinder: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6" />
    </>
  ),
  tube: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <ellipse cx="12" cy="6" rx="3.5" ry="1.4" />
      <path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6" />
    </>
  ),
  sphere: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <ellipse cx="12" cy="12" rx="8.5" ry="3" />
    </>
  ),
  cone: (
    <>
      <path d="M12 3 5 18M12 3l7 15" />
      <ellipse cx="12" cy="18" rx="7" ry="2.8" />
    </>
  ),
  pyramid: (
    <>
      <path d="M12 3 3 17l9 4 9-4z" />
      <path d="M12 3v18" />
    </>
  ),
  torus: (
    <>
      <ellipse cx="12" cy="12" rx="9" ry="5" />
      <ellipse cx="12" cy="11.5" rx="4" ry="1.8" />
    </>
  ),
  wedge: (
    <>
      <path d="M4 18 4 7l16 11z" />
      <path d="M4 18h16" />
    </>
  ),
  polygon: (
    <>
      <path d="M8 4h8l4 7-4 7H8l-4-7z" />
    </>
  ),
  teardrop: (
    <>
      <path d="M12 3 17.3 8.3A7.5 7.5 0 1 1 6.7 8.3z" />
    </>
  ),
};

export function PrimitiveIcon({ kind, size = 28 }: { kind: PrimitiveKind; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      {paths[kind]}
    </svg>
  );
}

export function MirrorIcon({ axis }: { axis: 'X' | 'Y' | 'Z' }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden>
      <path d="M12 3v18" strokeDasharray="2 2" />
      <path d="M9 7 4 17h5zM15 7l5 10h-5z" />
      <text x="12" y="23.5" fontSize="6" textAnchor="middle" fill="currentColor" stroke="none">{axis}</text>
    </svg>
  );
}
