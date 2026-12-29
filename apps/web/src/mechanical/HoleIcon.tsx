/** Each kind of hole seen from the side, cut through the middle: a block with the hole in it. */
import type { HoleType } from '@charm-studio/document';

/** The outline of the hole from the top left round to the top right, in a block from 3, 6 to 21, 20. */
const CUT: Record<HoleType, string> = {
  insert: 'M8 6v9h8V6',
  through: 'M9.5 6v14M14.5 6v14',
  countersunk: 'M6 6l3.5 4v10M18 6l-3.5 4v10',
  counterbored: 'M7 6v5h2.5v9M17 6v5h-2.5v9',
  nut: 'M9.5 6v8H7v6M14.5 6v8H17v6',
  tapped: 'M9.5 6v11h5V6M9.5 8.5l5 1.5M9.5 11.5l5 1.5M9.5 14.5l5 1.5',
  threaded: 'M8.5 6l1.5 1.75-1.5 1.75 1.5 1.75-1.5 1.75 1.5 1.75-1.5 1.75 1.5 1.75V20M15.5 6L14 7.75l1.5 1.75L14 11.25l1.5 1.75L14 14.75l1.5 1.75L14 18.25V20',
  bearing: 'M5 6v7h3.5v7M19 6v7h-3.5v7',
};
const TOP: Record<HoleType, [number, number]> = { insert: [8, 16], through: [9.5, 14.5], countersunk: [6, 18], counterbored: [7, 17], nut: [9.5, 14.5], tapped: [9.5, 14.5], threaded: [8.5, 15.5], bearing: [5, 19] };
/** Where the bottom of the block is open. */
const END: Partial<Record<HoleType, [number, number]>> = { through: [9.5, 14.5], countersunk: [9.5, 14.5], counterbored: [9.5, 14.5], nut: [7, 17], threaded: [10, 14], bearing: [8.5, 15.5] };

export function HoleIcon({ type, size = 24 }: { type: HoleType; size?: number }) {
  const [a, b] = TOP[type], end = END[type];
  return (
    <svg className="lucide" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={`M${a} 6H2.5v14${end ? `H${end[0]}M${end[1]} 20` : ''}H21.5V6H${b}`} strokeOpacity="0.55" />
      <path d={CUT[type]} />
      {type === 'bearing' && <path d="M9.4 9.5a1.9 1.9 0 1 1-3.8 0 1.9 1.9 0 0 1 3.8 0M18.4 9.5a1.9 1.9 0 1 1-3.8 0 1.9 1.9 0 0 1 3.8 0" strokeWidth="1.2" />}
      {type === 'insert' && <path d="M10 6v6h4V6M10 8h4M10 10h4" strokeWidth="1.2" />}
    </svg>
  );
}
