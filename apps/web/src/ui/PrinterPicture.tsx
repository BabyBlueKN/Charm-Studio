/** Small drawings of printers (W-16d): an open frame or a closed box, so people recognise theirs. */
import type { PrinterShape } from './printerChoice';

export function PrinterPicture({ shape, dual }: PrinterShape) {
  const head = (x: number, y: number) => (
    <>
      <rect x={x - 6} y={y} width="12" height="9" rx="2" className="pp-fill" />
      {dual ? <path d={`M${x - 3} ${y + 9}v3M${x + 3} ${y + 9}v3`} /> : <path d={`M${x} ${y + 9}v3`} />}
    </>
  );
  return (
    <svg className="printer-picture" viewBox="0 0 64 56" aria-hidden="true">
      {shape === 'box' ? (
        <>
          <rect x="8" y="4" width="48" height="48" rx="5" />
          <rect x="14" y="12" width="36" height="32" rx="3" className="pp-soft" />
          <path d="M14 20h36" />
          {head(32, 16)}
          <path d="M19 38h26" className="pp-bed" />
        </>
      ) : (
        <>
          <path d={shape === 'arm' ? 'M14 46V8M14 18h34' : 'M12 46V8h40v38M12 18h40'} />
          {head(shape === 'arm' ? 36 : 32, 14)}
          <path d="M18 38h30" className="pp-bed" />
          <rect x="8" y="43" width="48" height="8" rx="3" className="pp-soft" />
        </>
      )}
    </svg>
  );
}
