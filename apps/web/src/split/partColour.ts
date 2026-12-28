/**
 * The one way to give a part, or some skin of it, a filament. `setPartColour` is for a whole part in one colour, wherever that is asked for.
 * What was painted stays with the model as steps to undo; its shape and the colours of the file stay as they are.
 */
import { findSpool } from '@charm-studio/catalog';
import { useOwned } from '../printing/ownedFilaments';
import { usePrinting } from '../printing/printing';
import type { OwnedSpool } from '../printing/spools';
import { firstWay } from './inkChoice';
import { handInks, handNow, settledPaint, type FilamentCoat, type HandPaint } from './handPaint';
import { askModel, setPaint, useModel } from './model';
import type { PaintAsk } from './worker';

export const hexOfSpool = (s: OwnedSpool): string | undefined => { const cat = usePrinting.getState().catalog; return (cat && findSpool(cat.filaments, s.productId, s.colour)?.hex) || undefined; };
const plain = ({ productId, colour, hex }: FilamentCoat): FilamentCoat => ({ productId, colour, hex });

/** One step to undo. `spool` null: the skin has the filaments of its own colours again. What came of it. */
export async function paintParts(keys: readonly string[], ask: PaintAsk, spool: FilamentCoat | null): Promise<'done' | 'same' | 'missed' | 'gone'> {
  const { now, paint: was } = useModel.getState(), settled = settledPaint(was, handInks(handNow({ paint: was, parts: now.parts, cuts: now.cuts })), hexOfSpool), from = handNow({ paint: settled, parts: now.parts, cuts: now.cuts });
  if (!keys.every((k) => now.parts.some((p) => p.key === k))) return 'gone';
  const hand = { ...settled.hand };
  let said: 'done' | 'same' | 'missed' = 'missed';
  for (const key of keys) {
    const r = await askModel((a) => a.paintPut(key, ask, spool && plain(spool), from) as Promise<HandPaint | 'same' | 'missed'>);
    if (typeof r === 'string') { if (said !== 'done') said = r; } else { hand[key] = r; said = 'done'; }
  }
  const s = useModel.getState();
  if (s.now !== now || s.paint !== was) return 'gone';
  if (said !== 'done') return said;
  // Several filaments on a part are only printed when the parts are painted: also on those that it is split into later.
  const several = ask.tool !== 'part' && spool !== null;
  setPaint({ ...settled, way: settled.way ?? firstWay(useOwned.getState().list.length), on: true, ...(several && { painted: true }), hand });
  return 'done';
}
/** All of these parts in one filament, or with null as they were. */
export const setPartColour = (keys: readonly string[], spool: FilamentCoat | null): Promise<'done' | 'same' | 'missed' | 'gone'> => paintParts(keys, { tool: 'part' }, spool);
