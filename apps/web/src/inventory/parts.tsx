/** The pieces that the list of filaments and the table to check what was read share (W-71). */
import { Swatch } from '../ui/FilamentFinish';
import type { Filament } from './filaments';
import { nameWith } from './filaments';
import { noColour, type Ref } from './known';

export const words = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
export const kilos = (g: number): string => (g < 1000 ? `${g} g` : `${(Math.round(g / 100) / 10).toLocaleString('en')} kg`);
export const spoken = (f: Filament): string => [nameWith(f.brand, f.product || f.material), f.colour].filter(Boolean).join(' ');

/** What the columns are. Every field says it by itself to a screen reader. */
export const Heads = () => <div className="stock-top" aria-hidden><span>Filament</span><span>Color</span><span>Rolls</span><span>Grams left</span></div>;

/** Its colour, its brand and name, and the colour in words and as a hex code. */
export function StockName({ item, at, planned = 0, low, onOpen }: { item: Filament; at: Ref | undefined; /** By saved prints that wait, g. */ planned?: number; low?: boolean; /** The arrow at the end of the row does the same, and is what the keys and a screen reader use. */ onOpen?: () => void }) {
  // The gray that stands for a color nobody knows is not a value to read.
  const hex = at ? (noColour(at) ? [] : at.spool.hex) : item.hex;
  return (
    <>
      {at ? <Swatch p={at.product} c={at.spool} /> : <span className="swatch" aria-hidden style={{ background: item.hex[0] ?? 'transparent' }} />}
      <span className={`stock-name${onOpen ? ' opens' : ''}`} onClick={onOpen}><strong>{item.product || item.material || item.brand}</strong><small className="stock-times">{item.rolls !== 1 && words(item.rolls, 'roll')}</small><small>{[item.product || item.material ? item.brand : '', item.product ? item.material : ''].filter(Boolean).join(' · ')}</small></span>
      <span className={`stock-colour${onOpen ? ' opens' : ''}`} onClick={onOpen}><span>{item.colour || item.code || 'No color'}</span>{(hex.length > 0 || low || planned >= 0.5) && <small className="stock-marks">{hex.length > 0 && <code>{hex.join(' ')}{at?.guessed && ' guessed'}</code>}{low && <b data-testid="stock-is-low">Running low</b>}{planned >= 0.5 && <span data-testid="stock-planned">{Math.round(planned)} g planned</span>}</small>}</span>
    </>
  );
}
