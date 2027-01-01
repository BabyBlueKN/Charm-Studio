/** "Look at these" in words (W-65, slice 4): one row for each fault, the worst first. What is found comes from `printing/lookFor.ts` and from Bambu Studio. */
import { lookDefaults } from '@charm-studio/defaults';
import type { Fault, FaultKind, Place } from '../printing/lookFor';
import type { ShownPlate, SlicerWord } from '../printing/shownLayers';
import { wasteOf } from './fewer';

export type LookKind = FaultKind | 'waste' | SlicerWord;
export interface LookRow {
  key: string;
  kind: LookKind;
  /** 3: may spoil the print. 2: may spoil a place. 1: a blemish, or a waste. */
  grade: 1 | 2 | 3;
  line: string;
  /** Behind the "?", each a line of its own. */
  help: string[];
  /** To go to, the worst first. */
  places: Place[];
  fault?: Fault;
  /** Told, but it does not hold up a file: no print has failed of it yet. */
  tells?: true;
}

const mm = (v: number): string => `${v < 10 ? Math.round(v) || '1' : 5 * Math.round(v / 5)} mm`;
const tall = (v = 0): string => `${v.toFixed(1)} mm`;
const area = (mm2: number): string => (mm2 >= 100 ? `${(mm2 / 100).toFixed(mm2 < 1000 ? 1 : 0)} cm²` : `${Math.max(1, Math.round(mm2))} mm²`);
/** "A and B", "A, B and 3 more". */
const listed = (l: readonly string[]): string => (l.length < 3 ? l.join(' and ') : `${l[0]}, ${l[1]} and ${l.length - 2} more`);
const OURS = 'Our estimate from the layers, not tested in print.', THEIRS = 'Bambu Studio says so. It does not say where.';

/** "Starts in the air: Body", or "4 places in the air: Body". */
function words(f: Fault): Pick<LookRow, 'grade' | 'line' | 'help' | 'tells'> {
  const n = f.places.length, on = f.part ? `: ${f.part.name}` : '', most = Math.max(0, ...f.places.map((p) => p.mm));
  // Whole pieces: the nozzle takes them along, and on a small part that is the end of it. Seen on a real plate.
  const name = f.part?.name ?? 'A part', torn = f.small ? 'The nozzle can pull it along, and so small a part is spoilt then.' : 'The nozzle can pull it along.', flat = 'Lying on its flat side it has no such places. Else support has to hold it, wide enough for the first lines.';
  switch (f.kind) {
    case 'perch': return { grade: f.small ? 3 : 1, line: `${name} starts on a speck of support: lay it flat or hold it`, help: [`${n > 1 ? `${n} pieces of it begin` : 'A piece of it begins'} on support alone, the smallest with ${f.much < 1 ? 'less than 1 mm²' : area(f.much)}. ${torn}`, flat, OURS] };
    case 'air': if (f.piece) return { grade: f.small || f.much >= lookDefaults.airBadMm ? 3 : 2, line: `${name} starts in the air: lay it flat or hold it`, help: [`${n > 1 ? `${n} pieces of it begin` : 'A piece of it begins'} with nothing below${f.tall ? `, and ${n > 1 ? 'the tallest ' : ''}grows ${tall(f.tall)} before it joins the rest` : ''}. ${torn}`, flat, OURS] };
      return { grade: f.much >= lookDefaults.airBadMm ? 3 : 2, line: `${n > 1 ? `${n} places start` : 'Starts'} in the air${on}`, help: [`About ${mm(f.much)} of line has nothing below it, so it sags or comes loose.`, 'Support there helps, or turn the part.', OURS] };
    case 'stem': return { grade: f.much >= lookDefaults.stemBad ? 3 : 2, line: `${name} grows tall on something thin: hold it`, help: [`${n > 1 ? `${n} pieces of it stand` : 'A piece of it stands'} alone on very little, ${n > 1 ? 'the tallest for' : 'for'} ${tall(f.tall)}. The nozzle can push it over. One like that broke off in a real print.`, 'Give it a broad foot, a second support beside it, or turn the part. One thin post is not enough.', 'Measured in the layers. The limit comes from one print.'] };
    case 'rough': return { grade: 2, tells: true, line: `Rough underside${on}`, help: [`About ${area(f.much)} of the outside hangs out over the layer below${n > 1 ? `, in ${n} places` : ''}. It comes out with small loops there.`, 'Support right below, thinner layers there, or turning the part helps.', 'Measured in the layers. The limit comes from one print.'] };
    case 'sags': return { grade: 2, line: `Long bridge may sag${on}`, help: [`A line spans about ${mm(f.much)} with nothing below. Over ${lookDefaults.bridgeMaxMm} mm it often hangs through.`, 'Support there helps, or turn the part.', OURS] };
    case 'falls': case 'wobbles': return { grade: f.kind === 'falls' ? 3 : 2, line: `${f.kind === 'falls' ? 'May be knocked over' : 'May wobble'}${on}`, help: [f.thin ? `It is thin for its height: from about ${mm(f.places[0]!.at[2])} up the nozzle can push it aside.` : `It touches the plate on ${area(f.much)} only, which is little for its height.`, f.brim ? 'A brim, a prop or another side down helps.' : 'A prop or another side down helps. A brim alone is not enough.', 'Our estimate from its shape, not tested in print.'] };
    case 'bare': return { grade: 3, line: `Hardly touches the plate${on}`, help: [`Its first layer covers only ${area(f.much)}, so it may come off.`, 'A brim, support or another side down helps.', OURS] };
    case 'ring': return { grade: 3, line: `${f.much < 0.1 ? 'No brim' : 'Half a brim'}${on}`, help: [`Bambu Studio printed only ${Math.round(100 * f.much)} % of the ring that was asked for. It leaves it out where supports are in the way.`, 'A joined foot is part of the file, so nothing takes it away.', OURS] };
    case 'joined': return { grade: 2, tells: true, line: `Joined in the first layer: ${listed([name, ...f.others ?? []])}`, help: [f.ring ? 'The brim of one reaches the other, so they come off the plate as one piece.' : 'Their first lines touch, so they come off the plate as one piece.', 'Put more room between them, or cut them apart after printing.', OURS] };
    case 'stuck-foot': return { grade: 2, tells: true, line: `Support sticks to the first layer: ${listed([name, ...f.others ?? []])}`, help: [f.ring ? 'The brim joins the part and our support on the plate, though they were drawn apart.' : 'The part and our support are one on the plate, though they were drawn apart.', 'It has to be cut there after printing.', OURS] };
    case 'loose': return { grade: 3, line: `Brim does not touch: ${listed([name, ...f.others ?? []])}`, help: ['There is a thin gap between the brim and the foot, so the brim holds nothing. Small parts came off the plate that way in a real print.', 'Leave the brim to the app, or choose a joined foot.'] };
    case 'tine': return { grade: f.bad ? 3 : 2, tells: true, line: `${f.bad ? 'Its fins do not hold it' : 'Its fins hold less than drawn'}${on}`, help: [`${f.much} of ${f.of} small bridges between the fins and the part end in the gap.`, 'Thinner layers or our own support helps, or turn the part.', OURS] };
    case 'low-support': return { grade: 2, tells: true, line: `Our support ends too low: ${listed([name, ...f.others ?? []])}`, help: [`The slicer left out the top of it${n > 1 ? ` in ${n} places` : ''}, so the part sags there or starts in the air.`, 'Another kind of support or another side down helps.', OURS] };
    case 'fused': return { grade: 2, tells: true, line: `Our support is stuck to it: ${listed([name, ...f.others ?? []])}`, help: [`On about ${area(f.much)} there is no empty layer between the two${n > 1 ? `, in ${n} places` : ''}, so it is hard to take off.`, 'Another kind of support or another side down helps.', OURS] };
    case 'layers': return { grade: 2, tells: true, line: `Printed in other layers than asked${on}`, help: [`Bambu Studio did not take the layer heights of this part, on about ${mm(f.much)} of its height. Where thin layers were asked for, steps show more.`, 'It can still be printed. For thin layers, save the file and set them in Bambu Studio with Variable layer height.', 'Read from the layers.'] };
    case 'skin': return { grade: 1, line: `Support marks what shows${on}`, help: [`Support touches about ${area(f.much)} of it that can be seen${n > 1 ? `, in ${n} places` : ''}. It leaves a rough surface there.`, 'Turn the part so that it lies on a cut face, or keep it.', OURS] };
    case 'hot': return { grade: 1, line: `${n > 1 ? 'Tips' : 'Tip'} may stay soft${on}`, help: [`Each layer there takes only about ${Math.max(1, Math.round(f.much))} s, too little to cool${most < 3 ? ' so small a tip' : ''}. It may come out blobby.`, 'Something as tall beside it gives it time to cool, such as a thin post. A second one of the same hardly does.', OURS] };
  }
}
const SAYS: Readonly<Record<SlicerWord, Pick<LookRow, 'grade' | 'line' | 'help'>>> = {
  'empty-layer': { grade: 3, line: 'Too thin to print somewhere', help: ['A part has layers with nothing in them: it is too thin there, or has a hole. What is above would start in the air.', THEIRS] },
  floating: { grade: 2, line: 'Something starts in the air', help: ['A small piece has nothing below it.', 'Support helps, or turn the part.', THEIRS] },
  'leans-out': { grade: 2, line: 'Something leans out far', help: ['A piece leans out with nothing below it.', 'Support helps, or turn the part.', THEIRS] },
  unsupported: { grade: 1, line: 'An overhang without support', help: ['Some of a part leans out where no support was made. Often it is small.', THEIRS] },
  other: { grade: 2, line: 'Bambu Studio has a warning', help: ['It is one we do not know. Save the file and slice it in Bambu Studio to read it.'] },
};
/** What the slicer warns of that the layers show as well, with the place. */
const SAME: Partial<Record<SlicerWord, readonly FaultKind[]>> = { floating: ['air'], 'leans-out': ['air', 'sags'], unsupported: ['air', 'sags'], 'empty-layer': ['air'] };

/** Much of it goes into the bin: more than half, or a good deal and a third. */
export function wastes(p: ShownPlate): boolean {
  const bin = wasteOf(p);
  return p.changes > 0 && (bin > lookDefaults.wasteShare * p.grams || (bin >= lookDefaults.wasteGrams && bin > p.grams / 3));
}

/** `own`: parts of the project have support made here. */
export function looksOf(p: ShownPlate, own = false): LookRow[] {
  const rows: (LookRow & { much: number })[] = [], seen = new Map<string, number>();
  for (const f of p.faults) {
    const id = `${f.kind} ${f.part?.id ?? ''}`, n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    rows.push({ key: n ? `${id} ${n}` : id, kind: f.kind, ...words(f), places: f.places, fault: f, much: f.much });
  }
  // On our own support it is meant to: the slicer does not know that it is one.
  for (const w of p.words) if (!(w === 'floating' && own && p.sinks) && !SAME[w]?.some((k) => p.faults.some((f) => f.kind === k))) rows.push({ key: w, kind: w, ...SAYS[w], places: [], much: 0 });
  if (wastes(p)) {
    const bin = wasteOf(p);
    rows.push({ key: 'waste', kind: 'waste', grade: 1, line: `${Math.round(bin)} of ${Math.round(p.grams)} g is thrown away`, help: ['Mostly plastic flushed out of the nozzle when the filament changes.', 'Fewer filaments, or parts on plates of their own, need fewer changes.', 'The total is Bambu Studio’s, the share is worked out here.'], places: [], much: 1e9 });
  }
  const ORDER: readonly LookKind[] = ['empty-layer', 'stem', 'air', 'perch', 'floating', 'leans-out', 'falls', 'bare', 'loose', 'ring', 'wobbles', 'rough', 'sags', 'tine', 'low-support', 'fused', 'layers', 'joined', 'stuck-foot', 'other', 'waste', 'skin', 'unsupported', 'hot'];
  return rows.sort((a, b) => b.grade - a.grade || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.much - a.much).map(({ much: _, ...r }) => r);
}
/** The part that a row is about, never by its name: a figure has two eyes. */
export const partOf = <P extends { key: string }>(row: Pick<LookRow, 'fault'>, parts: readonly P[], keyOf?: (part: string) => string | undefined): P | undefined => { const key = row.fault?.part?.id ? keyOf?.(row.fault.part.id) : undefined; return key === undefined ? undefined : parts.find((p) => p.key === key); };
export interface Held { row: LookRow; plate: ShownPlate; name: string; key: string }
/** What holds up a file: what may spoil the print or a place, the worst first. A blemish or a waste does not: a warning that comes each time is not read. */
export const holdsUp = (plates: readonly { key: string; name: string; sliced: ShownPlate }[], own?: boolean): Held[] =>
  plates.flatMap((p) => looksOf(p.sliced, own).filter((r) => r.grade > 1 && !r.tells).map((row) => ({ row, plate: p.sliced, name: p.name, key: p.key }))).sort((a, b) => b.row.grade - a.row.grade);
