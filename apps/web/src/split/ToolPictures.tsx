/** Small pictures of what a splitting tool does (CX-56), drawn for this app: still beside its name, moving in the card that says what to do now. */
import type { ToolKind } from './cutTool';

export type PictureOf = 'split' | ToolKind | 'stroke' | 'check' | 'done';

const ARM = 'M79 33c8-3 16 1 21 9 3 5-3 10-8 6-5-5-9-6-14-5z', HAND = 'M0 0v14l3.6-3.2 2.4 5.6 2.6-1.1-2.4-5.5h4.9z';
/** The line round the arm, where it leaves the body. */
const ROUND = [[79, 31], [84, 34], [84, 41], [79, 45], [75, 41], [75, 35]] as const;

export function ToolPicture({ of, moves = false }: { of: PictureOf; moves?: boolean }) {
  const line = of === 'draw' || of === 'check';
  return (
    <svg className={`tool-picture is-${of}${moves ? ' moves' : ''}`} viewBox="0 0 120 72" aria-hidden="true">
      <g className="toy">
        <path d={ARM} transform="matrix(-1 0 0 1 120 0)" className="limb" />
        <circle cx="47" cy="11" r="6" /><circle cx="73" cy="11" r="6" />
        <ellipse cx="60" cy="47" rx="21" ry="20" />
        <circle cx="60" cy="21" r="16" />
        <circle cx="54" cy="19" r="1.8" className="ink" /><circle cx="66" cy="19" r="1.8" className="ink" />
      </g>
      <g className="off"><path d={ARM} className="limb" /></g>
      {of === 'check' && <rect x="74" y="35" width="11" height="6" rx="1" className="peg" />}
      {line && <><polygon points={ROUND.map((p) => p.join()).join(' ')} className="line" />{ROUND.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.4" className="dot" style={{ animationDelay: `${0.35 * i}s` }} />)}</>}
      {(of === 'straight' || of === 'split') && <path d={of === 'split' ? 'M78 28v20M42 28v20M42 36.5h36' : 'M30 38h64'} className="line cut" />}
      {of === 'stroke' && <path d="M85 24v32" className="line" />}
      {of === 'done' && <path d="M50 60l7 7 14-15" className="tick" />}
      {of !== 'done' && of !== 'split' && <g className="hand"><path d={HAND} /></g>}
    </svg>
  );
}
