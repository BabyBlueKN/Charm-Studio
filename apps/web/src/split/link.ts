/**
 * Claude or Codex at work on the model in the 3D Splitter, through the companion on this computer (`splitterBridge.ts`). It asks and the
 * app answers: only the steps the buttons also do, each of which can be undone. It cannot open, save or delete anything.
 */
import { create } from 'zustand';
import { ballKeyDefaults, magnetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { magnetsToBuy } from '@charm-studio/mesh';
import type { Vec3 } from '@charm-studio/core';
import type { Sight } from '@charm-studio/render';
import { pairingCode } from '../ai/pairing';
import { checkArgs, LIMITS, shopLink, type Advice, type Answer, type Side, type Step, type Views } from '../ai/splitContract';
import { loadCatalog, loadVendorCatalog } from '../printing/printing';
import type { BallMade } from './ballWork';
import { useOwned } from '../printing/ownedFilaments';
import { atHand, nearness, planInks, spoolName } from '../printing/spools';
import { seamHint, seamOf, seamOptions } from './shellSeam';
import { findSpool, nearestSpools } from '@charm-studio/catalog';
import {
  aim, flatCut, joinKnown, changeChoice, choiceWidths, chooseAt, clearChoice, cutModel, hidePart, handOf, inksOfModel, makeBase, modelInView, partNamed, quiet, redoModel, renamePart, repairModel, selectPart, setBase, setHollow, setLay, setPegs, setSpotSize, setStay, smoothModel, splitByItself, planParts, setPlanItem, editPlanItem, planClick, keepPlanEdit, cancelPlanEdit, changeable, chooseJoints, choiceFor, planJoin, setAllJoints, cutPlan, dropPlan, planWhy,
  splitOff, startBase, startChoosing, startMend, startSpots, undoModel, whileGoingOver, dotsDone, dotSteps, redoDots, undoDots, useModel, viewOfModel, WAYS, waysNow, type ModelPart, type ModelState,
} from './model';
import { chooseMagnet, gluedNow, jointName, magnetsEverywhere, pegsEverywhere, roomOf, saidNow, useMagnets } from './magnetActions';
import { gluedWords, hasMagnets, magnetLine } from './magnets';
import { fitsHow, plateOf, useSplitPrinter } from './plates';
import { chosenWith, handInks, isHandInk, namesBrands } from './handPaint';
import { hollowOf, jointKey } from './recipe';

export interface LinkState {
  /** `away`: turned on, but the companion does not answer. */
  link: 'off' | 'on' | 'away';
  /** Why it was turned off by itself. */
  why: string | null;
  /** The model whose pictures may be sent. */
  picturesOf: string | null;
  /** What was done, the newest first. */
  done: { id: number; of: string; text: string }[];
  advice: (Advice & { of: string }) | null;
}
export const useLink = create<LinkState>(() => ({ link: 'off', why: null, picturesOf: null, done: [], advice: null }));
const D = splitterDefaults, get = useModel.getState;
/** A name for the model in view that another file does not share, also before it is kept. */
export const modelNow = (s: ModelState = get()): string => s.info ? (names.get(s.info) ?? (names.set(s.info, `model ${++count}`), names.get(s.info)!)) : '';
const names = new WeakMap<object, string>();
let count = 0;

/* ------------------------------------------------------------------ pictures */

const FROM: Record<Side, Vec3> = { front: [0, -1, 0], back: [0, 1, 0], left: [-1, 0, 0], right: [1, 0, 0], top: [0, -0.001, 1], bottom: [0, -0.001, -1] };
/** Large enough to see an eye on a figure, small enough to send several. */
const PICTURE_PX = 768, KEPT = 60;
/** `close`: only a piece of what that side shows. */
interface Seen { sight: Sight; side: Side; close: boolean; now: ModelState['now']; hidden: string }
const pictures = new Map<number, Seen>();
let last = 0;
const stop = (say: string): never => { throw new Error(say); };
const shownKeys = (): string => [...get().hidden].sort().join();
function take(sight: Sight, side: Side, marks: boolean, close = false): { picture: number; side: Side; data: string } {
  const data = viewOfModel.view!.look(sight, PICTURE_PX, marks).replace(/^data:image\/jpeg;base64,/, '');
  pictures.set(++last, { sight, side, close, now: get().now, hidden: shownKeys() });
  pictures.delete(last - KEPT);
  return { picture: last, side, data };
}
function seenIn(picture: number): Seen {
  const p = pictures.get(picture);
  return p && p.now === get().now && p.hidden === shownKeys() ? p : stop(`Picture ${picture} is out of date, as the parts have changed, or was never taken. Take a new one with splitter_views.`);
}
function mayLook(): void {
  if (useLink.getState().picturesOf !== modelNow()) stop('The user has not allowed pictures of this model. Ask them to turn on "It may see pictures of this model" in the app. Without pictures you can still use every step that needs no points.');
  if (!viewOfModel.view) stop('This browser shows no 3D view, so there are no pictures.');
}
/** All that is shown, or one part, as large as it fits. */
const whole = (side: Side, only?: string): Sight => {
  const sight = { way: FROM[side], apart: 0, ...(only && { only }) };
  return { ...sight, box: viewOfModel.view!.around(sight) };
};
/** The app draws what changed first. */
const drawn = (): Promise<void> => new Promise((r) => { setTimeout(r, 80); });

async function views({ sides = ['front', 'back'], part, closer }: Views): Promise<Answer> {
  mayLook();
  await drawn();
  if (part) partOf(part);
  let taken;
  if (closer) {
    const { sight, side } = seenIn(closer.picture), [x0, y0, x1, y1] = closer.box, [a, b, c] = sight.box ?? [0, 0, 1, 1], wide = c - a, w = x1 - x0;
    if (w < 0.02 || Math.abs(w - (y1 - y0)) > 0.01) stop('The box must be square and at least 0.02 wide: x1 - x0 equal to y1 - y0.');
    taken = [take({ ...sight, box: [a + x0 * wide, b + y0 * wide, a + x1 * wide, b + (y0 + w) * wide] }, side, false, true)];
  } else taken = [...new Set(sides)].map((side) => take(whole(side, part), side, false));
  return { ok: true, text: JSON.stringify({ pictures: taken.map(({ picture, side }) => ({ picture, side })), left: 'Seen from the front, the figure’s left arm is on the right of the picture.' }), pictures: taken.map((t) => t.data) };
}

/* ------------------------------------------------------------------ reading */

const round = (v: number, n = 1): number => Number(v.toFixed(n));
const partOf = (key: string | undefined): ModelPart => {
  const { parts } = get().now;
  return (key === undefined && parts.length === 1 ? parts[0] : parts.find((p) => p.key === key)) ?? stop(`${key === undefined ? 'Say which part' : 'There is no such part'}. The parts are ${parts.map((p) => p.key).join(', ')}.`);
};

async function state(): Promise<object> {
  const s = get(), catalog = await loadCatalog(), plate = plateOf(catalog, useSplitPrinter.getState().id), ways = waysNow(s);
  return {
    model: s.name, hasColours: !!s.info?.coloured, canBeCut: !!s.health?.ready, ...(s.health && !s.health.ready && { faults: s.health.issues }), ...(s.problem && { problem: s.problem }),
    parts: s.now.parts.map((p) => {
      const w = ways?.parts[p.key], h = hollowOf(s.hollow, p.key), stays = s.lay.stay.includes(p.key), size = w?.[stays ? 'stands' : 'turned'].size;
      return {
        key: p.key, name: partNamed(s, p), from: p.min.map((v) => round(v)), to: p.max.map((v) => round(v)), volumeCm3: round(p.volumeMm3 / 1000), ...(s.hidden.includes(p.key) && { hidden: true }),
        ...(h.on && { hollow: { wallMm: h.wallMm, solidMm: h.solidMm, ...(s.joined?.roomsMm3[p.key] !== undefined && { roomCm3: round((s.joined.roomsMm3[p.key] ?? 0) / 1000) }) } }),
        ...(w && { supportCm3: { asItStands: round(w.now.supportMm3 / 1000), bestWayUp: round(w.best.supportMm3 / 1000) }, supportOnWhatShowsCm2: { asItStands: round(w.now.skinTouchedMm2 / 100), bestWayUp: round(w.best.skinTouchedMm2 / 100) }, staysAsItStands: stays, onPlateMm: size!.map((v) => round(v)), fitsPrinter: fitsHow(size!, plate) !== null }),
      };
    }),
    printer: plate, turnedForPrinting: s.lay.on, pegs: { on: s.pegs.on, gapMm: s.pegs.gapMm, ...(s.joined && { joints: s.joined.joints.map(({ made, ball, ...j }) => ({ ...j, ...(ball && { ball: ballSaid(ball) }), ...(made && made.ask.kind !== 'none' && { numbers: made.ask }) })) }), ...(s.joined?.magnets.length && { magnets: magnetsNow(s, s.joined) }), ...(s.pegProblem && { problem: s.pegProblem }) },
    ...(s.choice && { choice: await choiceNow() }),
    ...(s.dots?.plan && { planWaits: 'The user is changing the cut line of a planned part by its dots. The plan is there again when they choose Use this line or Back to the plan: do not plan or cut until then.' }),
    ...(s.plan && { plan: { onPart: s.plan.part, parts: s.plan.items.map((i, n) => ({ object: n + 1, name: i.name, take: i.on, recommended: i.chosen, kind: i.kind, ...(i.seam && { seam: i.seam }), connector: i.connector === 'auto' ? (joinKnown(i) ? `auto (${planJoin(i, s.pegs.all)})` : 'auto (a peg where there is room, else a taper or none)') : planJoin(i), ...(seamOf(i) && { shellSeam: { now: seamOf(i), choices: seamOptions(i).map((o) => ({ shellSeam: o.seam, means: `${o.name}. ${seamHint(o)}` })) } }), canAdjust: changeable(i), why: planWhy(i) })), mostParts: s.plan.most, notes: 'Each part of the plan that is taken is drawn in its own colour on the model. recommended: false means it does not pay on its own, or (see why) that it was left out for the part limit; take it only if the user wants it. seam: flat = cut flat along one plane, which every limb and a shell is; the plane is turned at the joint so that the part prints standing on that face with as little support as can be (see why), and limbs are cut before the shell. Flat cuts share one connector: peg or none. shellSeam: the seam of a shell can lie in two places; plan_change sets it, and it is for the user to choose. Only areas of colour that are taken can be adjusted. Nothing is cut until plan_cut.' } }),
    stepsToUndo: s.past.length, stepsToRedo: s.future.length,
    notes: 'Support figures are estimates, not from a slicer. They are only there while turnedForPrinting is on.',
  };
}
/** The joints that magnets are chosen for, what to buy, and what to tell the user with it. */
function magnetsNow(s: ModelState, { joints, magnets }: NonNullable<ModelState['joined']>): object {
  const name = (key: string): string => { const p = s.now.parts.find((q) => q.key === key); return p ? partNamed(s, p) : key; }, glued = gluedNow(s, joints, magnets).map((g) => gluedWords(g, name));
  return {
    joints: magnets.map((m) => ({ between: m.between, magnet: m.magnet, got: m.hold ?? 'none', inEachPart: m.pairs.length, says: m.text, ...(m.largest && { largestThatFits: m.largest }) })), roomMm: roomOf(s),
    ...(hasMagnets(magnets) && { buy: magnetsToBuy(magnets), warning: magnetDefaults.warning.text, notes: 'The magnets are glued into pockets in the parts. They are not printed and not in the files. How strong they hold is worked out; no pocket has been test printed.' }),
    ...(glued.length && { willNotComeApart: glued }),
  };
}
async function choiceNow(): Promise<object | null> {
  const widths = await choiceWidths(), { choice } = get();
  return choice && { part: choice.part, objects: choice.picks.map((p, i) => ({ object: i + 1, size: p.step + 1, widthsMm: widths[i]?.map((v) => round(v)) })) };
}

async function colours(most: number): Promise<Answer> {
  const owned = useOwned.getState().list, others = owned.some((o) => o.productId.startsWith('v:')) || namesBrands(get().paint);
  const inks = await inksOfModel(most), catalog = (others && (await loadVendorCatalog())) || (await loadCatalog());
  if (!catalog) return stop('The list of filaments could not be loaded.');
  const plan = inks && planInks(inks.map((i) => i.hex), owned, catalog, null, chosenWith(get().paint.chosen ?? {}, handInks(handOf()))), mine = atHand(owned, catalog);
  return { ok: true, text: JSON.stringify({
    colours: plan?.map((p, i) => ({
      colour: p.hex.slice(0, 7), ...(isHandInk(p.hex) && { paintedByHand: true }), sharePercent: round(100 * inks![i]!.share), onParts: Object.entries(inks![i]!.parts).filter(([, v]) => v >= 0.005).map(([key, v]) => ({ key, percent: round(100 * v) })),
      owned: nearestSpools(p.hex.slice(0, 7), mine, 3).map((m) => ({ name: spoolName(m.spool), colour: m.spool.hex, near: nearness(m.distance) })), nearEnough: p.has, ...(p.gone && { chosenButNotInTheListAnyMore: p.gone }), toBuy: p.buy.map((b) => ({ name: spoolName(b.spool), colour: b.spool.hex, near: nearness(b.distance) })),
    })) ?? 'This file has no colours.',
    userOwns: owned.map((o) => { const f = findSpool(catalog.filaments, o.productId, o.colour); return { name: f ? spoolName(f) : o.colour, ...(f && { colour: f.hex, finish: f.finish }), rolls: o.rolls }; }),
    notes: 'Codes in brackets are the maker’s colour codes. Whether a shop has them, and for how much, is not known here: look it up.',
  }) };
}

/* ------------------------------------------------------------------ doing */

const within = (v: number, [lo, hi]: readonly [number, number] | readonly number[], what: string): number => (v >= lo! && v <= hi! ? v : stop(`${what} must be from ${lo} to ${hi}.`));
const say = (text: string): void => useLink.setState((s) => ({ done: [{ id: (s.done[0]?.id ?? 0) + 1, of: modelNow(), text }, ...s.done.filter((d) => d.of === modelNow())].slice(0, 30) }));

/** The points as rays, before anything changes. All of them must show something. */
function aimed(at: Step['at']): { id: string; from: Vec3; way: Vec3 }[] {
  mayLook();
  if (!at) return stop('This step needs "at": points in a picture.');
  return at.map(({ picture, x, y }, i) => viewOfModel.view!.pointIn(seenIn(picture).sight, x, y) ?? stop(`Point ${i + 1} shows nothing of the model.`));
}
const wantPart = (key: string | undefined): ModelPart => {
  const p = partOf(key);
  selectPart(p.key);
  return p;
};
/** A ball joint in words: always with that it is not proven. */
export const ballSaid = ({ made, ballMm, text, largest }: Pick<BallMade, 'made' | 'ballMm' | 'text' | 'largest'>): string => (made ? `a ball joint, ${Number(ballMm.toFixed(1))} mm. ${text} Not proven yet: no ball joint of ours has been printed, so print the test plate first.` : `no ball joint. ${text}${largest === undefined ? '' : ` The largest that fits is ${largest} mm.`}`);
/** What holds two parts together, or all of them. */
async function join(a: Step): Promise<void> {
  const s = get(), { connector } = a, [across, thick] = [magnetDefaults.customMm.diameter, magnetDefaults.customMm.thick], size = useMagnets.getState().size;
  const magnet = { diameterMm: within(a.acrossMm ?? size.diameterMm, across, 'acrossMm'), thickMm: within(a.thickMm ?? size.thickMm, thick, 'thickMm') };
  if (!s.pegs.on) stop('Nothing joins the parts now. Turn pegs on first: pins, tapers and magnets are made with them.');
  if (!s.joined?.joints.length) stop('There is no joint between parts here.');
  if (connector !== 'magnet' && connector !== 'peg' && connector !== 'none' && connector !== 'auto' && connector !== 'pin' && connector !== 'taper' && connector !== 'ball') return stop('A joint takes a "connector": peg, pin, taper, magnet, ball, none or auto.');
  const sizeMm = a.ballMm === undefined ? undefined : within(a.ballMm, ballKeyDefaults.sizes.customMm, 'ballMm');
  if (a.part === undefined && a.to === undefined) {
    if (connector === 'ball') stop('A ball joint is chosen for one joint at a time: give "part" and "to".');
    else if (connector === 'magnet') await magnetsEverywhere(magnet, { smaller: true, seats: false });
    else if (connector === 'none') stop('For all joints choose magnet, or peg to take the magnets back. Give "part" and "to" for one joint, or turn pegs off for none anywhere.');
    else if (connector === 'pin' || connector === 'taper') setAllJoints(connector);
    else pegsEverywhere();
    await quiet();
    const { problem } = get();
    if (problem) stop(problem);
    say(connector === 'magnet' ? ['Chose magnets for all joints.', ...(saidNow(get(), useMagnets.getState().said) ?? [])].join(' ') : connector === 'pin' ? 'Chose round pins for all joints.' : connector === 'taper' ? 'Chose a taper for all joints.' : 'Took the magnets out of all joints.');
    return;
  }
  if (a.part === undefined || a.to === undefined) stop('A joint has two parts: give "part" and "to", or neither for all joints.');
  const key = jointKey(partOf(a.part).key, partOf(a.to).key), joint = (): NonNullable<ModelState['joined']>['joints'][number] | undefined => get().joined?.joints.find((j) => jointKey(...j.between) === key);
  if (!joint()) stop(`Those two parts do not meet. The joints are ${s.joined!.joints.map((j) => j.between.join(' and ')).join('; ')}.`);
  if (connector === 'magnet') chooseMagnet(key, magnet, a.magnets);
  else if (connector === 'ball') chooseJoints({ [key]: { mode: 'ball', ...(sizeMm !== undefined && { ballMm: sizeMm }), ...(a.tight !== undefined && { tight: a.tight - 1 }) } });
  else chooseJoints({ [key]: connector === 'auto' ? null : choiceFor(connector) });
  await quiet();
  const named = (k: string): string => partNamed(get(), get().now.parts.find((p) => p.key === k)!);
  // What came of it, not what was asked: a magnet or a peg may have no room.
  const made = get().joined?.magnets.find((m) => jointKey(...m.between) === key), now = joint();
  if (connector === 'ball') { const { problem } = get(); if (problem || !now?.ball) return stop(problem ?? 'No ball joint was made there.'); return say(`${jointName(get(), key)}: ${ballSaid(now.ball)}`); }
  say(`${jointName(get(), key)}: ${made ? magnetLine(made, now?.pegs || (now?.built?.count ?? 0), now?.why ?? null) : connector === 'auto' ? 'back to automatic' : connector === 'none' ? 'no peg' : now?.built ? (now.built.kind === 'taper' ? 'a taper' : `${now.built.count === 1 ? 'one' : now.built.count} ${now.built.kind === 'pin' ? 'round pin' : 'square peg'}${now.built.count === 1 ? '' : 's'} on ${named(now.built.on)}`) : now?.pegs ? 'a glued peg' : 'there is no room for one'}.`);
}
async function step(a: Step): Promise<Answer> {
  const s = get(), before = s.now, named = (key: string): string => partNamed(get(), get().now.parts.find((p) => p.key === key)!);
  if (!s.health?.ready) stop('This model has faults and cannot be changed here.');
  if (!s.rest.length && s.problem) useModel.setState({ problem: null });
  const was = get().problem, missed = (): void => { const { problem } = get(); if (problem && problem !== was) stop(problem); };
  const changed = (): void => { missed(); if (get().now === before) stop('Nothing was changed.'); };
  const waits = whileGoingOver(a.step);
  if (waits) stop(waits);
  switch (a.step) {
    case 'choose': case 'let_go': {
      const rays = aimed(a.at), seen = seenIn(a.at![0]!.picture);
      if (rays.some((r) => r.id !== (get().choice?.part ?? rays[0]!.id))) stop('All points must be on one part. Split off or clear what is chosen on another part first.');
      if (!get().choosing) startChoosing();
      for (const r of rays) {
        chooseAt(r.id, r.from, r.way, a.step === 'choose' ? 'add' : 'drop');
        await quiet();
        missed();
      }
      return chosen(seen);
    }
    case 'resize': {
      const pick = get().choice?.picks[(a.object ?? 1) - 1] ?? stop('There is no such object in the choice.'), to = within(a.size ?? stop('Say which "size".'), [1, pick.steps], 'size') - 1;
      if (to !== pick.step) changeChoice({ grow: pick.triangle, by: to - pick.step });
      await quiet();
      missed();
      return chosen();
    }
    case 'clear_choice': clearChoice(); break;
    case 'split_off': {
      const part = get().choice?.part ?? stop('Nothing is chosen. Use "choose" first.');
      // A list of colours is on the screen for the user to make or cancel: that is no object chosen here, and has no depth or name.
      if (get().choice?.groups) stop('The user is looking at a split by colour. Ask the user to press “Make parts” or “Cancel” in the app; after that an object can be chosen.');
      await splitOff(within(a.deeperMm ?? 0, D.deeper.rangeMm, 'deeperMm'));
      changed();
      if (a.name) renamePart(`${part}.1`, a.name);
      say(`Split off ${a.name ? `“${named(`${part}.1`)}”` : 'an object'}.`);
      break;
    }
    case 'split_by_itself': {
      await splitByItself(within(a.most ?? D.autoSplit.mostParts, D.autoSplit.mostRange, 'most'), plateOf(await loadCatalog(), useSplitPrinter.getState().id));
      missed();
      say(get().now === before ? 'Looked for cuts that save support: none is worth it.' : `Split the model by itself: now ${get().now.parts.length} parts.`);
      break;
    }
    case 'plan_parts': {
      await planParts(within(a.most ?? D.autoSplit.mostParts, D.autoSplit.mostRange, 'most'), plateOf(await loadCatalog(), useSplitPrinter.getState().id));
      missed();
      if (!get().plan) { say('Planned: no part would print better on its own.'); break; }
      await quiet();
      return planned();
    }
    case 'plan_change': {
      const plan = get().plan ?? stop('There is no plan. Use plan_parts first.'), i = within(a.object ?? stop('Say which "object".'), [1, plan.items.length], 'object') - 1;
      if (a.connector === 'magnet' || a.connector === 'ball') stop(`${a.connector === 'ball' ? 'Ball joints' : 'Magnets'} are chosen once the parts are cut, with "join".`);
      setPlanItem(i, { ...(a.on !== undefined && { on: a.on }), ...(a.name !== undefined && { name: a.name }), ...(a.connector && { connector: a.connector as Exclude<Step['connector'], 'magnet' | 'ball' | undefined> }), ...(a.shellSeam && { shellSeam: a.shellSeam }) });
      await quiet();
      missed();
      break;
    }
    case 'plan_adjust': {
      const plan = get().plan ?? stop('There is no plan. Use plan_parts first.'), i = within(a.object ?? stop('Say which "object".'), [1, plan.items.length], 'object') - 1, rays = aimed(a.at);
      if (rays.some((r) => r.id !== plan.part)) stop('All points must be on the part that is planned.');
      if (plan.edit) stop('The user is changing a part of the plan. Wait until they are done, then try again.');
      if (!changeable(plan.items[i]!)) stop(!flatCut(plan.items[i]!) ? 'Take this part into the plan first (plan_change with on: true).' : 'A flat cut goes where its plane is and cannot be adjusted. Leave it out of the plan instead.');
      let mine = -1;
      try {
        mine = editPlanItem(i);
        for (const r of rays) {
          await planClick(r.from, r.way, mine);
          if (get().problem) stop(get().problem!);
        }
        await keepPlanEdit(mine);
      } catch (e) {
        // A change that failed leaves the plan as it was, not half changed; a change the user started since is left alone.
        if (mine >= 0) cancelPlanEdit(mine);
        throw e;
      }
      await quiet();
      return planned();
    }
    case 'plan_cut': {
      if (!get().plan) stop('There is no plan. Use plan_parts first.');
      const cut = await cutPlan(a.most === undefined ? undefined : within(a.most, D.autoSplit.mostRange, 'most'));
      changed();
      say(`Cut the parts of the plan: now ${get().now.parts.length} parts.${cut?.open?.length ? ` Not cut: ${cut.open.map((o) => `${o.name}${o.text ? ` (${o.text})` : ''}`).join(', ')}.` : ''}`);
      break;
    }
    case 'plan_cancel': dropPlan(); break;
    case 'cut': {
      const p = wantPart(a.part), name = named(p.key);
      aim(WAYS[a.direction ?? stop('A cut needs a "direction".')], a.share ?? 0.5);
      await quiet();
      missed();
      if (!get().places?.length) stop('The cut does not go through this part.');
      await cutModel();
      changed();
      say(`Cut ${name} in two.`);
      break;
    }
    case 'smooth': {
      const rays = aimed(a.at), radiusMm = within(a.radiusMm ?? D.spot.radiusMm, D.spot.radiusRangeMm, 'radiusMm');
      if (rays.some((r) => r.id !== rays[0]!.id)) stop('All points must be on one part.');
      const name = named(rays[0]!.id);
      startSpots();
      setSpotSize(radiusMm);
      for (const r of rays) chooseAt(r.id, r.from, r.way);
      await quiet();
      missed();
      await smoothModel(a.keepColours ?? false);
      changed();
      say(`Made ${rays.length === 1 ? 'a spot' : `${rays.length} spots`} smooth on ${name}.`);
      break;
    }
    case 'mend': {
      const p = wantPart(a.part), name = named(p.key);
      await startMend();
      missed();
      await repairModel(within(a.aroundMm ?? D.repair.aroundMm, D.repair.aroundRangeMm, 'aroundMm'), (a.makeRoom ?? false) && before.parts.length > 1);
      changed();
      say(`Made ${name} whole again.`);
      break;
    }
    case 'base': {
      const p = wantPart(a.part), name = named(p.key);
      await startBase();
      missed();
      setBase({ ...(a.atMm !== undefined && { at: within(a.atMm, [p.min[2], p.max[2]], 'atMm') }), ...(a.upToMm !== undefined && { upTo: within(a.upToMm, [p.min[2], p.max[2]], 'upToMm') }) });
      await makeBase();
      changed();
      say(`Gave ${name} a flat, solid base.`);
      break;
    }
    case 'hollow': {
      const p = partOf(a.part), on = a.on ?? true;
      setHollow(p.key, { on, ...(a.wallMm !== undefined && { wallMm: within(a.wallMm, D.hollow.wallRangeMm, 'wallMm') }), ...(a.solidMm !== undefined && { solidMm: within(a.solidMm, [0, p.max[2] - p.min[2]], 'solidMm') }) });
      await quiet();
      missed();
      say(`Made ${named(p.key)} ${on ? 'hollow' : 'solid'}.`);
      break;
    }
    case 'pegs': setPegs({ on: a.on ?? true, ...(a.gapMm !== undefined && { gapMm: within(a.gapMm, D.pegs.gapRangeMm, 'gapMm') }) }); say(`Turned pegs ${a.on ?? true ? 'on' : 'off'}.`); break;
    case 'join': await join(a); break;
    case 'turn_for_printing': setLay(a.on ?? true); say(`${a.on ?? true ? 'Turned the parts the best way up' : 'Left the parts as they stand'}.`); break;
    case 'leave_standing': { const p = partOf(a.part); setStay(p.key, a.on ?? true); say(`${a.on ?? true ? 'Left' : 'Turned'} ${named(p.key)}${a.on ?? true ? ' as it stands' : ' the best way up'}.`); break; }
    case 'name': { const p = partOf(a.part), old = named(p.key); renamePart(p.key, a.name ?? ''); say(`Named ${old} “${named(p.key)}”.`); break; }
    case 'show': { const p = partOf(a.part), hidden = get().hidden.includes(p.key); if (hidden === (a.on ?? true)) hidePart(p.key); break; }
    case 'undo': case 'redo': {
      // While the user draws dots the steps are those of the dots, and no cut is touched.
      if (get().dots) {
        const undo = a.step === 'undo', { back, forth } = dotSteps(get()), was = get().dotEdit?.past.length ?? 0;
        if (!(undo ? back : forth)) stop(`The user is drawing dots, and there is no change to them to ${undo ? 'take back' : 'make again'}. No cut was changed.`);
        if (undo) undoDots(); else redoDots();
        await dotsDone();
        // Told by the steps, not by the dots: those also change while a dot is being moved.
        if ((get().dotEdit?.past.length ?? 0) !== was + (undo ? -1 : 1)) stop('Nothing was changed: the user is moving a dot.');
        say(undo ? 'Took the last change to the dots back. No cut was changed.' : 'Made the change to the dots again. No cut was changed.');
        break;
      }
      if (a.step === 'undo') undoModel(); else redoModel();
      missed();
      // Told by the steps, not by the parts: magnets chosen for a joint are a step that changes no part.
      if (get().past.length === s.past.length) stop('Nothing was changed.');
      say(a.step === 'undo' ? 'Took the last step back.' : 'Made the step again.');
    }
  }
  await quiet();
  return { ok: true, text: JSON.stringify({ done: a.step, ...(await state()) }) };
}
/** The plan, with pictures of it from the front and the back. */
async function planned(): Promise<Answer> {
  await drawn();
  // Pictures only when the user allows them for this model, checked now: planning takes a while.
  if (useLink.getState().picturesOf !== modelNow() || !viewOfModel.view) {
    const { plan } = (await state()) as { plan?: unknown };
    return { ok: true, text: JSON.stringify({ plan, pictures: [], notes: 'The user has not allowed pictures of this model, so there are none of the plan. Describe it to the user from the list and let them check it on the model. Cut only when the user says so.' }) };
  }
  const shots = (['front', 'back'] as const).map((side) => take(whole(side), side, true)), { plan } = (await state()) as { plan?: unknown };
  return { ok: true, text: JSON.stringify({ plan, pictures: shots.map(({ picture, side }) => ({ picture, side })), notes: 'Each part of the plan has its own colour. Check that each takes all of what it should, such as the whole eye with its light and its edge; plan_adjust if not. Cut only when the user says so.' }), pictures: shots.map((p) => p.data) };
}
/** What is chosen, with a picture of it. */
async function chosen(from?: Seen): Promise<Answer> {
  await drawn();
  const shots = (['front', 'back'] as const).map((side) => take(whole(side), side, true));
  if (from && (from.close || (from.side !== 'front' && from.side !== 'back'))) shots.push(take(from.sight, from.side, true, from.close));
  return { ok: true, text: JSON.stringify({ choice: (await choiceNow()) ?? 'Nothing is chosen.', pictures: shots.map(({ picture, side }) => ({ picture, side })), notes: 'What is chosen is purple with a white line around it. If too much or too little is chosen: resize, let_go, or choose more points.' }), pictures: shots.map((p) => p.data) };
}

function advise(a: Advice): Answer {
  const short = (t: string | undefined): string | undefined => t?.trim().slice(0, LIMITS.words) || undefined;
  const filaments = a.filaments.map((f, i) => {
    const shop = f.shop === undefined ? undefined : shopLink(f.shop) ?? stop(`The shop page of filament ${i + 1} must be a full https address.`);
    return { colour: f.colour.toLowerCase(), name: short(f.name) ?? stop(`Filament ${i + 1} needs a name.`), have: f.have, ...(shop && { shop }), ...(short(f.price) && { price: short(f.price)! }), ...(short(f.note) && { note: short(f.note)! }) };
  });
  useLink.setState({ advice: { of: modelNow(), filaments, notes: (a.notes ?? []).flatMap((n) => short(n) ?? []) } });
  say('Made a list of filaments.');
  return { ok: true, text: 'The user sees the list in the app now.' };
}

/** A step that takes longer than an answer may: it goes on, and the next question waits for it and gets its answer. */
let late: { job: Promise<Answer>; what: string; of: string; answer: Answer | null } | null = null;
/** Pictures go out only while the user still allows them for the model they were taken of, also when the answer comes late. */
function allowed(a: Answer, of: string): Answer {
  if (!a.pictures?.length || (useLink.getState().picturesOf === of && modelNow() === of)) return a;
  return { ok: a.ok, text: `${a.text}\nThe pictures of this answer were not sent: the user no longer allows pictures of this model.` };
}
const no = (e: unknown): Answer => ({ ok: false, text: e instanceof Error ? e.message : String(e) });
/** Null when it takes longer. */
async function inTime(job: Promise<Answer>, ms: number): Promise<Answer | null> {
  let timer = 0;
  const first = await Promise.race([job, new Promise<null>((r) => { timer = window.setTimeout(() => r(null), ms); })]);
  clearTimeout(timer);
  return first;
}
async function work(name: string, args: Record<string, unknown>, of: string): Promise<Answer> {
  await quiet(); // also for what the user is doing
  if (modelNow() !== of) stop('The user has opened another model.');
  switch (name) {
    case 'splitter_state': return { ok: true, text: JSON.stringify(await state()) };
    case 'splitter_colours': return colours(within((args['most'] as number | undefined) ?? D.filaments.most, D.filaments.mostRange, 'most'));
    case 'splitter_views': return views(args as Views);
    case 'splitter_advice': return advise(args as unknown as Advice);
    default: return step(args as unknown as Step);
  }
}
/** Never fails: what is wrong is said in the answer. */
export async function answer(name: string, given: unknown, ms = LIMITS.answerMs): Promise<Answer> {
  try {
    const args = checkArgs(name, given), before = late;
    if (before && !before.answer && name !== 'splitter_state') stop(`Still working on "${before.what}". Call splitter_state, which waits for it.`);
    if (before?.answer && (name === 'splitter_state' || !before.answer.ok)) {
      late = null;
      return allowed(before.answer, before.of);
    }
    if (!before && (!modelInView() || get().phase !== 'open')) stop('No 3D model is open. Ask the user to open one.');
    const what = name === 'splitter_step' ? (args as unknown as Step).step : name, of = before && !before.answer ? before.of : modelNow();
    const job = before && !before.answer ? before.job : work(name, args, of).catch(no), said = await inTime(job, ms);
    if (said) {
      late = null;
      return allowed(said, of);
    }
    if (late?.job !== job) {
      const mine = (late = { job, what, of, answer: null as Answer | null });
      void job.then((a) => { mine.answer = a; });
    }
    return { ok: true, text: JSON.stringify({ working: get().busy ?? get().finding ?? 'Still working', next: 'Call splitter_state. It waits until this is done.' }) };
  } catch (e) {
    return no(e);
  }
}

/* ------------------------------------------------------------------ the line to the companion */

let line: AbortController | null = null;
const post = (body: object, signal: AbortSignal): Promise<Response> => fetch('/__charm_splitter', { method: 'POST', redirect: 'error', signal, headers: { Authorization: `Bearer ${pairingCode()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export function unlink(why: string | null = null): void {
  line?.abort();
  line = null;
  late = null;
  useLink.setState({ link: 'off', why, picturesOf: null });
}
/** Turns the link on. Says no when there is no companion, or this browser is not paired with it. */
export async function linkUp(): Promise<void> {
  if (line) return;
  const here = (line = new AbortController()), { signal } = here;
  try {
    const r = await fetch('/__charm_status', { redirect: 'error', cache: 'no-store', signal });
    if (!r.ok || ((await r.json()) as { mcp?: unknown }).mcp !== true || !pairingCode()) throw new Error();
  } catch {
    if (line === here) unlink('no companion');
    return;
  }
  useLink.setState({ link: 'on', why: null });
  while (line === here) {
    try {
      const r = await post({ wait: true }, signal);
      if (r.status === 403) return unlink('not paired');
      if (r.status === 409) return unlink('another window');
      if (line === here && useLink.getState().link === 'away') useLink.setState({ link: 'on' });
      if (r.status === 408) continue;
      if (!r.ok) throw new Error();
      const { id, name, args } = (await r.json()) as { id: string; name: string; args: unknown };
      await post({ id, answer: await answer(name, args) }, signal);
    } catch {
      if (line !== here) return;
      useLink.setState({ link: 'away' });
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}
