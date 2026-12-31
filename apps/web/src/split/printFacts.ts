/** What is kept of a saved figure for the question after its print (W-72 b, c, g): how each part stood, what held it, and how its connectors were made. */
import { holdDefaults } from '@charm-studio/defaults';
import { weakestOf, type Hold } from '@charm-studio/bambu3mf/hold';
import type { Stand } from '@charm-studio/bambu3mf';
import type { JointFacts, PartFacts, PrintFacts, SupportKind } from '../state/learnedUse';
import { fileFacts } from './fileFacts';
import { goalOf, jointKey, lyingJoint, partNamed, type ModelState } from './model';

/** The connectors of the parts in view, each under both its parts. Magnets, and joints without one, have none. */
export function jointsByPart(s: ModelState): Map<string, JointFacts[]> {
  const out = new Map<string, JointFacts[]>();
  for (const j of s.joined?.now === s.now ? s.joined.joints : []) {
    const ask = j.made?.ask;
    if (!ask || ask.kind === 'none') continue;
    const fact: JointFacts = { kind: ask.kind, gapMm: ask.kind === 'taper' ? ask.shape.gapMm : ask.gapMm, ...(ask.kind !== 'taper' && { sizeMm: ask.widthMm }), lying: lyingJoint(s, jointKey(...j.between)) };
    for (const key of j.between) out.set(key, [...(out.get(key) ?? []), fact]);
  }
  return out;
}
export interface FigureFacts {
  printer: string;
  nozzle: number;
  /** As they went into the file, with the numbers of their filaments in `filaments`; `holds` and `ours` in the same order. Loose pegs may follow. */
  parts: readonly { name: string; filament: number; support?: false | undefined }[];
  filaments: readonly { name: string }[];
  holds: readonly Hold[];
  stands?: readonly (Stand | null)[];
  /** Our own support was made for it. */
  ours: readonly boolean[];
  /** The smooth support stands below it: it touches nowhere, so it is neither support that holds nor none. */
  lids?: readonly boolean[];
  noSupport: boolean;
  /** The filament that only the contact of the support is printed in. */
  contact: string | null;
  result: Parameters<typeof fileFacts>[2];
}
export function figureFacts(s: ModelState, f: FigureFacts): PrintFacts {
  const names = s.now.parts.map((p) => ({ key: p.key, name: partNamed(s, p) })), joints = jointsByPart(s);
  // Two parts of one name cannot be told apart, so nothing of the model is said of either.
  const keyOf = (name: string): string | null => { const all = names.filter((n) => n.name === name); return all.length === 1 ? all[0]!.key : null; };
  const parts = f.parts.map((p, i): PartFacts => {
    const h = f.holds[i], st = f.stands?.[i], key = keyOf(p.name), material = f.filaments[p.filament - 1]?.name, its = key === null ? undefined : joints.get(key);
    const support: SupportKind = f.ours[i] ? 'own' : f.lids?.[i] ? 'lid' : f.noSupport || p.support === false ? 'none' : f.contact ? 'contact' : 'studio';
    return { name: p.name, ...(h && { lever: h.lever, heightMm: h.heightMm, brim: h.has.brimMm > 0, foot: h.has.foot }), ...(st && { airPlaces: st.count, airMm2: st.mm2, legSlim: st.leg?.slim ?? 0, legMm: st.leg?.aloneMm ?? 0, beside: st.beside, passes: st.passes }), ...(material && { material }), support, ...(key !== null && { way: s.lay.on ? goalOf(s, key) ?? 'laid' : 'as-it-stands' }), ...(its?.length && { joints: its }) };
  });
  return { ...fileFacts(f.printer, f.nozzle, f.result), ...weakestOf(f.holds, holdDefaults.lever, holdDefaults.lowMm), ...(f.contact && { contact: f.contact }), parts };
}
