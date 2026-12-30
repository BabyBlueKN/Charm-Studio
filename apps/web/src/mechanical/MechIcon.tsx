/** Small pictures of mechanical parts: seen from the side, a nut and a washer from above. */
import type { BoltHead, MechanicalPart } from '@charm-studio/document';

export type MechKind = 'bolt' | 'rod' | 'nut' | 'washer' | 'gear' | 'ring' | 'rack' | 'post' | 'knob' | 'hinge';
export const mechKind = (p: MechanicalPart): MechKind => (p.type === 'gear' ? (p.form === 'wheel' ? 'gear' : p.form) : p.type === 'bolt' && p.head === 'none' ? 'rod' : p.type);

const THREAD = 'M9 10v9.5l1 1.5h4l1-1.5V10M9 12.5l6 1M9 15l6 1M9 17.5l6 1';
const HEAD: Record<BoltHead, string> = {
  hex: 'M5.5 4h13v6h-13zM9.5 4v6M14.5 4v6',
  socket: 'M6.5 3h11v7h-11zM10 3v3.5h4V3',
  button: 'M5.5 10c0-4 3-6 6.5-6s6.5 2 6.5 6zM10.5 4.2V7h3V4.2',
  flat: 'M4 4h16l-5 6H9zM10.5 4v2.5h3V4',
  thumb: 'M3.5 5h17v5h-17zM6.5 5v5M9.5 5v5M14.5 5v5M17.5 5v5',
  none: '',
};
/** Teeth round a circle, from one radius to the other. */
const cogs = (many: number, from: number, to: number): string => {
  const at = (r: number, a: number): string => `${(12 + r * Math.cos(a)).toFixed(2)} ${(12 + r * Math.sin(a)).toFixed(2)}`, step = (2 * Math.PI) / many;
  return `M${Array.from({ length: many }, (_, i) => [[from, -0.32], [to, -0.18], [to, 0.18], [from, 0.32]].map(([r, a]) => at(r!, (i + a!) * step)).join('L')).join('L')}z`;
};
const KIND: Record<MechKind, string> = {
  bolt: `${HEAD.hex}${THREAD}`,
  rod: 'M9 4v16l1 1h4l1-1V4l-1-1h-4zM9 6l6 1M9 9l6 1M9 12l6 1M9 15l6 1M9 18l6 1',
  nut: 'M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9zM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M7 12a5 5 0 0 1 5-5',
  gear: `${cogs(8, 7.2, 9.6)}M14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0`,
  ring: `${cogs(10, 7.2, 5)}M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0`,
  rack: 'M2.5 19v-7h2.2l1.3-4h2l1.3 4h2.4l1.3-4h2l1.3 4h2.4l1.3-4h1.5v11z',
  post: 'M8.5 3.5h7V20h-7zM8.5 9L4 18v2h4.5M15.5 9l4.5 9v2h-4.5M10.7 3.5v7h2.6v-7',
  knob: `${cogs(6, 7, 9.6)}M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0`,
  hinge: 'M10 3h4v18h-4zM10 9h4M10 15h4M10 5H3v14h7M14 5h7v14h-7M6 8.5v.01M6 15.5v.01M18 8.5v.01M18 15.5v.01',
  washer: 'M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
};

function Icon({ d, size }: { d: string; size: number }) {
  return <svg className="lucide" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
export const MechIcon = ({ kind, size = 24 }: { kind: MechKind; size?: number }) => <Icon d={KIND[kind]} size={size} />;
export const HeadIcon = ({ head, size = 24 }: { head: BoltHead; size?: number }) => <Icon d={head === 'none' ? KIND.rod : HEAD[head] + THREAD} size={size} />;
