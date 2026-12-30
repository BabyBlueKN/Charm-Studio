/**
 * Claude or Codex and the list of filaments, through the companion on this computer (W-71, `splitterBridge.ts`). It can read the list and propose rows. A proposal
 * only waits here for the table "Check before adding": nothing in this file changes the list.
 */
import { create } from 'zustand';
import type { BambuCatalog } from '@charm-studio/catalog';
import { connect, pairingCode } from '../ai/pairing';
import type { Answer } from '../ai/splitContract';
import { checkStockArgs, type Proposal, type ProposedRow } from '../ai/stockContract';
import { loadVendorCatalog } from '../printing/printing';
import { toast } from '../state/app';
import { FILAMENTS, gramsLeft, NEW_FILAMENT, enteredLeft, withRolls, type Filament } from './filaments';
import type { Given, Reading } from './given';
import { materialIn, matchRow, plainCatalogue, rowOf } from './known';
import { sameRow, useStock, type Row } from './stock';
import { NOTE_MAX, plainText } from './table';

export const useAssistant = create<{
  /** `away`: turned on, but the companion does not answer. */
  link: 'off' | 'on' | 'away';
  /** Why it was turned off by itself. */
  why: 'no companion' | 'not paired' | 'another window' | null;
  /** Waits to be checked. */
  proposed: Reading | null;
  /** Whether the person has the filaments open, or a table to check. */
  page: 'closed' | 'open' | 'checking';
}>(() => ({ link: 'off', why: null, proposed: null, page: 'closed' }));

const no = (text: string): never => { throw new Error(text); };
/** What the assistant is told: nothing of prices, shops, days or notes. */
export const listFor = (rows: readonly Row[]): string => JSON.stringify({
  filaments: rows.map(({ key, item: f }) => ({ id: key, brand: f.brand, product: f.product, material: f.material, colour: f.colour, ...(f.hex.length && { hex: f.hex.join(' ') }), ...(f.code && { code: f.code }), rolls: f.rolls, gramsLeft: gramsLeft(f) })),
});

function added(r: ProposedRow, cat: BambuCatalog): Pick<Given, 'item' | 'unsure'> {
  const said = (s: string | undefined): string => plainText(s ?? ''), rough: Filament = { ...NEW_FILAMENT, more: {}, brand: said(r.brand), product: said(r.product), material: said(r.material), colour: said(r.colour), code: said(r.code), hex: r.hex ? [r.hex.toUpperCase()] : [] };
  const all = plainCatalogue(cat), { known } = matchRow(rough, all), f = known && all.find((p) => p.id === known.productId), c = f?.colours.find((x) => x.name === known!.colour);
  const base = f && c ? rowOf(f, c) : { ...rough, material: rough.material || materialIn(rough.product, cat) || '' };
  const full = withRolls({ ...base, price: said(r.price), bought: said(r.bought), shop: said(r.shop), grams: r.gramsPerRoll ?? NEW_FILAMENT.grams }, r.rolls ?? 1);
  return { item: r.gramsLeft === undefined ? full : enteredLeft(full, r.gramsLeft), unsure: f ? [] : ['Not in the catalogue. Check its brand, name and colour.'] };
}
/** Rows for the table, or what is wrong, to tell the assistant. */
export function readingOf({ kind, rows }: Proposal, cat: BambuCatalog, list: readonly Row[]): Reading {
  const taken = new Set<string>();
  const out = rows.map((r, id): Given => {
    let of: Pick<Given, 'item' | 'unsure' | 'left'>;
    if (kind === 'left') {
      const base = added(r, cat).item, had = r.id !== undefined ? list.find((x) => x.key === r.id) : sameRow(base, list);
      if (r.id === undefined && had && sameRow(base, list.filter((x) => x !== had))) return no(`There are several of row ${id + 1} on the list. Give its id from filament_list.`);
      if (!had) return no(`Row ${id + 1} is not on the list. Take its id from filament_list.`);
      if (r.gramsLeft === undefined) return no(`Row ${id + 1} needs "gramsLeft".`);
      if (taken.has(had.key)) return no(`Row ${id + 1} is there twice.`);
      taken.add(had.key);
      of = { item: enteredLeft(had.item, r.gramsLeft), unsure: [], left: { key: had.key, was: had.item } };
    } else of = added(r, cat);
    if (!FILAMENTS.keyOf(of.item)) return no(`Row ${id + 1} needs a product and a colour.`);
    const unsure = [...of.unsure, ...(r.unsure ?? []).map((u) => plainText(u, NOTE_MAX)).filter(Boolean)];
    return { id, item: of.item, unsure, on: !unsure.length, ...(of.left && { left: of.left }) };
  });
  return { rows: out, bad: [], stock: kind === 'left' };
}

/** Never fails: what is wrong is said in the answer. */
export async function answerStock(name: string, given: unknown): Promise<Answer> {
  try {
    const args = checkStockArgs(name, given);
    if (name === 'filament_list') return { ok: true, text: listFor(useStock.getState().rows) };
    const { page, proposed } = useAssistant.getState();
    if (page === 'checking' || proposed) no('The user is still checking the rows before. Ask them to finish that, then propose again.');
    const cat = await loadVendorCatalog() ?? no('The list of all filaments did not load. Ask the user to reload the page.');
    const reading = readingOf(args as unknown as Proposal, cat, useStock.getState().rows), marked = reading.rows.filter((r) => r.unsure.length).length;
    useAssistant.setState({ proposed: reading });
    if (page === 'closed') toast('Your assistant proposes filaments. Open Inventory to check them.', 'info', 10_000);
    return { ok: true, text: `Shown to the user to check: ${reading.rows.length} rows, ${marked} of them marked and not chosen. Nothing is on the list yet. The user decides in the app.` };
  } catch (e) {
    return { ok: false, text: e instanceof Error ? e.message : String(e) };
  }
}

let line: AbortController | null = null;
const post = (body: object, signal: AbortSignal): Promise<Response> => fetch('/__charm_inventory', { method: 'POST', redirect: 'error', cache: 'no-store', signal, headers: { Authorization: `Bearer ${pairingCode()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
export function unlinkStock(why: ReturnType<typeof useAssistant.getState>['why'] = null): void {
  line?.abort();
  line = null;
  useAssistant.setState({ link: 'off', why });
}
/** Turns it on. Says no when there is no companion, or this browser is not paired with it. */
export async function linkStock(): Promise<void> {
  if (line) return;
  const here = (line = new AbortController()), { signal } = here;
  try {
    // The AI window pairs this browser when it is on a page; here it may not have been.
    if (!pairingCode()) await connect();
    const r = await fetch('/__charm_status', { redirect: 'error', cache: 'no-store', signal });
    if (!r.ok || ((await r.json()) as { mcp?: unknown }).mcp !== true || !pairingCode()) throw new Error();
  } catch {
    if (line === here) unlinkStock('no companion');
    return;
  }
  useAssistant.setState({ link: 'on', why: null });
  while (line === here) {
    try {
      const r = await post({ wait: true }, signal);
      if (r.status === 403) return unlinkStock('not paired');
      if (r.status === 409) return unlinkStock('another window');
      if (line === here && useAssistant.getState().link === 'away') useAssistant.setState({ link: 'on' });
      if (r.status === 408) continue;
      if (!r.ok) throw new Error();
      const { id, name, args } = (await r.json()) as { id: string; name: string; args: unknown };
      await post({ id, answer: await answerStock(name, args) }, signal);
    } catch {
      if (line !== here) return;
      useAssistant.setState({ link: 'away' });
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}
