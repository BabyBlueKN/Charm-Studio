/**
 * Which filaments come together at the underside of a part and in a nozzle (W-65). One list for all who ask: the check of an opened file, the saved
 * file and the page. Whoever leaves one out lets support weld itself to a part, or a mix of two materials into it.
 */
import { touchFilamentDefaults } from '@charm-studio/defaults';

const LETS_GO: Readonly<Record<string, readonly string[]>> = touchFilamentDefaults.letsGo;
/** The type of a filament for all that is asked here. Support material for PLA is PLA by its own type, so it is known by its name. */
export const touchTypeOf = (f: { type: string; name: string }): string => (f.type === 'PLA' && /\bsupport\b/i.test(f.name) ? 'PLA-S' : f.type);
/** Made to come off, so that nothing has to be left between it and the part. */
export const letsGo = (type: string): boolean => type in LETS_GO;
/** The material a type is made of: PLA-CF is PLA. Null: none of those that are known to part from each other. */
export function materialOf(type: string): string | null {
  const known = touchFilamentDefaults.pairs.flat();
  return letsGo(type) ? type : known.find((m) => type === m || type.startsWith(`${m}-`)) ?? null;
}
/** Whether a filament comes off all of these again. Only a plain one: what is filled with fibres has no place there. */
export function mayTouch(touch: string, parts: readonly string[]): boolean {
  if (letsGo(touch)) return parts.length > 0 && parts.every((p) => LETS_GO[touch]!.includes(materialOf(p) ?? ''));
  return touchFilamentDefaults.pairs.flat().includes(touch as never) && parts.length > 0 && parts.every((p) => { const m = materialOf(p); return m !== null && touchFilamentDefaults.pairs.some((pair) => (pair as readonly string[]).includes(m) && (pair as readonly string[]).includes(touch) && m !== touch); });
}
/**
 * Whether it is offered for the layers these parts lie on. `ownNozzles`: each filament has a nozzle of its own: there it is what is made to come off. With one nozzle for all, or a second one for a roll
 * outside, it is the other of two materials that hardly stick to each other.
 */
export const offersTouch = (touch: string, parts: readonly string[], ownNozzles: boolean): boolean => letsGo(touch) === ownNozzles && mayTouch(touch, parts);
/** Whether these filaments are of materials that must not get into each other. */
export const mixes = (types: readonly string[]): boolean => new Set(types.map((t) => materialOf(t) ?? t)).size > 1;

type Values = Readonly<Record<string, unknown>> | undefined;
/** What a place prints with besides its own filament. What the whole file says of these does not count: every object names its filament, and that goes before it. */
const PRINTS = ['extruder', 'wall_filament', 'sparse_infill_filament', 'solid_infill_filament'] as const;
const named = (v: unknown): string | null => (v === undefined || v === null || String(v) === '0' || String(v) === '' ? null : String(v));

/** Filaments by whatever name the settings have for them: a number in a file, an id in a design. Null: that of the part. */
export interface Touching {
  /** All a part prints with. */
  prints: string[];
  /** Of the layers it lies on, and of the rest of its support. */
  contact: string | null;
  body: string | null;
  /** The one of the two that lies against it. */
  touches: string | null;
}
/**
 * `own`: its filament, those it is painted with, and those that go on from a height on. `places`: the values of the object, of the part, of its
 * heights and of the modifiers in it. `all`: of the whole file. `object`: of the object, which go before those.
 */
export function touchingOf({ own, places, all, object }: { own: readonly string[]; places: readonly Values[]; all: Values; object: Values }): Touching {
  const now = (k: string): unknown => object?.[k] ?? all?.[k], contact = named(now('support_interface_filament')), body = named(now('support_filament')), layers = now('support_interface_top_layers');
  return { prints: [...new Set([...own, ...places.flatMap((v) => PRINTS.flatMap((k) => named(v?.[k]) ?? []))])], contact, body, touches: layers !== undefined && Number(layers) === 0 ? body : contact };
}

/** The gaps between a part and what holds it: the support below it, support that stands on it, and a raft. */
export const GAPS = ['support_top_z_distance', 'support_bottom_z_distance', 'raft_contact_distance'] as const;
export type Gap = (typeof GAPS)[number];
/** Nothing is left between the two. What a file does not say is as in its profile, which always leaves something. */
export const noGap = (v: unknown): boolean => v !== undefined && !(Number.parseFloat(String(v)) >= touchFilamentDefaults.sameLeastMm);
/**
 * Where a part would weld itself to what holds it: no gap, and a material that does not come off. `value`: each setting as it counts for the object.
 * `prints`: the materials of the part, and `typeOf` that of a filament. A support without a filament of its own is made in that of the part.
 */
export function weldsAt({ value, prints, typeOf }: { value: (key: string) => unknown; prints: readonly string[]; typeOf: (filament: string) => string }): Gap[] {
  const contact = named(value('support_interface_filament')), body = named(value('support_filament')), none = (k: string): boolean => value(k) !== undefined && Number(value(k)) === 0;
  const against: Record<Gap, (string | null)[]> = {
    support_top_z_distance: [none('support_interface_top_layers') ? body : contact],
    // How many smooth layers lie there may follow those on top, so both have to come off.
    support_bottom_z_distance: [contact, body],
    raft_contact_distance: [contact, body],
  };
  return GAPS.filter((g) => noGap(value(g)) && !against[g].every((f) => f !== null && mayTouch(typeOf(f), prints)));
}
