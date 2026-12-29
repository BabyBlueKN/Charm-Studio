/** The settings of the Print page in their groups (W-65), the same for a design and for a split model. All are in sight by scrolling. */
import { useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { RinseSaid } from '../printing/contact';
import { ownPrintDefaults } from '@charm-studio/defaults';
import { glossCounts, HOW_KEYS, isUnchanged, NO_CHANGES, withoutKeys, type OwnChanges, type OwnKey } from '@charm-studio/printopt';
import { MY_NAME_MAX, removeMine, saveMine, useOwnPrint, type MySettings } from '../printing/ownPrint';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Group, Pick } from './parts';
import { byKey, ChoiceRow, countOf, goOn, NumberRow, SpeedRow, SwitchRow, valueOf, type SettingsHost } from './SettingRows';

const density = (h: SettingsHost, part: string | null): number => Number.parseFloat(valueOf(h, 'sparse_infill_density', part) ?? '0');
/** The filling. With one of 100 % there is nothing else that is solid, and only few patterns can do it. */
function Inside({ h, part = null }: { h: SettingsHost; part?: string | null }) {
  const solid = density(h, part) >= 100;
  return (
    <>
      <NumberRow h={h} k="sparse_infill_density" part={part} />
      {density(h, part) > 0 && <ChoiceRow h={h} k="sparse_infill_pattern" part={part} {...(solid && { only: ownPrintDefaults.solidPatterns })} />}
      {!solid && <><NumberRow h={h} k="top_shell_layers" part={part} /><NumberRow h={h} k="bottom_shell_layers" part={part} /></>}
    </>
  );
}
function Brim({ h, part = null }: { h: SettingsHost; part?: string | null }) {
  return (
    <>
      <ChoiceRow h={h} k="brim_type" part={part} />
      {valueOf(h, 'brim_type', part) === 'outer_only' && <NumberRow h={h} k="brim_width" part={part} />}
    </>
  );
}

/** Layers, walls, filling, tops and hold. `parts`: those that can have settings of their own, when there are several. `more`: what else can be chosen for one of them. `figure`: rows for the parts of a figure, with what even gloss takes. */
export function SettingGroups({ h, parts, more, figure, one }: { figure?: { gloss: string | null }; /** The part that is chosen elsewhere too, such as on the plate. */ one?: { part: string | null; choose: (part: string | null) => void }; h: SettingsHost; parts: readonly { id: string; name: string; /** Something of `more` is chosen for it. */ chosen?: boolean }[]; more?: (part: string) => ReactNode }) {
  const [here, setHere] = useState(''), chosen = one ? one.part ?? '' : here, setChosen = (v: string): void => (one ? one.choose(v || null) : setHere(v)), part = parts.find((p) => p.id === chosen);
  if (!h.base || !h.plan) return <p className="print-hint" role="status">Getting the settings of the profile…</p>;
  const { plan } = h, mine = plan.objects.filter((o) => h.base!.parts[o.id]), zones = mine.some((o) => o.ranges.some((r) => 'layer_height' in r.settings)), file = !!plan.fromFile, gloss = !!figure && glossCounts(h.process);
  return (
    <>
      <Group title="Layers" testId="set-layers">
        {/* An opened file with heights of its own keeps them: they were made for these parts. */}
        {!(file && zones) && <NumberRow h={h} k="layer_height" {...(zones && { label: 'Walls and base' })} />}
        {!file && zones && <NumberRow h={h} k="fine_layer_height" />}
        {!(file && zones) && <NumberRow h={h} k="initial_layer_print_height" />}
        <NumberRow h={h} k="initial_layer_speed" />
      </Group>
      <Group title="Walls and filling" testId="set-filling"><NumberRow h={h} k="wall_loops" /><Inside h={h} /></Group>
      <Group title="Surface and hold" testId="set-surface">
        {gloss && <SwitchRow h={h} k="even_gloss" note={figure.gloss} />}
        {figure && <SwitchRow h={h} k="reduce_crossing_wall" />}
        <ChoiceRow h={h} k="seam_position" />
        <ChoiceRow h={h} k="ironing_type" />
        <Brim h={h} />
      </Group>
      {parts.length > 1 && (
        <Group title="For one part only" testId="set-part">
          <Pick label="Part" value={part?.id ?? ''} disabled={h.disabled} testId="set-part-choice" onChoose={setChosen}
            options={[{ id: '', name: 'Choose a part…' }, ...parts.map(({ id, name, chosen: too }) => { const n = Object.keys(h.own.parts[id] ?? {}).length + (too ? 1 : 0); return { id, name: n ? `${name} (${n} changed)` : name }; })]} />
          {part && <>{more?.(part.id)}<NumberRow h={h} k="wall_loops" part={part.id} /><Inside h={h} part={part.id} />{gloss && <SwitchRow h={h} k="even_gloss" part={part.id} />}<Brim h={h} part={part.id} /></>}
        </Group>
      )}
    </>
  );
}
/** Under the choice of support, while Bambu Studio makes some. */
const SUPPORT_KEYS = ['support_on_build_plate_only', 'support_threshold_angle', 'support_top_z_distance', 'support_interface_top_layers', 'support_interface_spacing'] as const;
/** Closed: few need them. What was changed there is said on the outside. `contact`: the layers that touch are of another material, which sets the gap, the layers and their lines. */
export const SupportRows = ({ h, contact, back }: { h: SettingsHost; contact?: boolean; /** Of an opened file: support without a gap would stick to a part now. */ back?: boolean }) => { const n = SUPPORT_KEYS.slice(0, contact ? 2 : undefined).filter((k) => h.own.all[k] !== undefined).length; return h.base && h.plan ? (
  <details className="print-more" data-testid="support-more"><summary><span>More about support</span>{n > 0 && <small>{n} changed</small>}</summary>
    <ChoiceRow h={h} k="support_on_build_plate_only" />
    <NumberRow h={h} k="support_threshold_angle" />
    {!contact && <><NumberRow h={h} k="support_top_z_distance" /><NumberRow h={h} k="support_interface_top_layers" /><ChoiceRow h={h} k="support_interface_spacing" />
      {back && <p className="print-hint" data-testid="support-gap-back">The file had support without a gap. As something was changed since, some parts get the usual gap, else support would stick to them.</p>}</>}
  </details>
) : null; };
/** Where a plate has several colours. `tower`: whether Bambu Studio would make one, which it never does part by part. */
/** `stops`: why nothing is rinsed out inside the parts, on some plates or on all. */
export const ChangeRows = ({ h, tower, stops }: { h: SettingsHost; tower: boolean; stops?: RinseSaid | null }) => (h.base && h.plan ? <>{tower && <SwitchRow h={h} k="enable_prime_tower" />}<SwitchRow h={h} k="flush_into_infill" note={stops && !stops.kept ? stops.why : null} off={!!stops?.all} />{stops?.kept && <p className="print-hint" data-testid="rinse-kept">{stops.why}</p>}</> : null);

const at = (id: string): string => `[data-testid="${id}"]`;
/**
 * Under the profiles: the speed, settings of one's own under a name, and the way back to the profile. `profile`: the one that is chosen, and
 * `onProfile` takes the one that saved settings were made on. `tested`: these parts have settings that were tested, so others are said.
 */
export function MyRows({ h, profile, onProfile, tested }: { h: SettingsHost; profile: NonNullable<MySettings['profile']>; onProfile: (id: string) => void; tested: boolean }) {
  const mine = useOwnPrint((s) => s.mine), [name, setName] = useState<string | null>(null), [problem, setProblem] = useState<string | null>(null), [before, setBefore] = useState<OwnChanges | null>(null);
  const n = countOf(h.own), waiting = countOf(h.wanted) - n, all = Object.entries(h.own.all) as [OwnKey, string][], list = Object.keys(h.own.parts).length;
  /** How each part prints is only for figures. */
  const valuesOf = (m: MySettings): MySettings['values'] => (profile.kind === 'model' ? m.values : withoutKeys(m.values, HOW_KEYS));
  const chosen = mine.find((m) => { const v = Object.entries(valuesOf(m)); return !list && v.length === all.length && v.every(([k, x]) => h.own.all[k as OwnKey] === x) && (m.profile?.kind !== profile.kind || m.profile.id === profile.id); });
  const save = (): void => {
    const bad = saveMine({ name: name!.trim(), values: h.own.all, profile });
    setProblem(bad);
    if (bad) return;
    setName(null);
    goOn(at('my-settings-choice'));
  };
  const take = (to: string): void => {
    const m = mine.find((x) => x.name === to);
    if (!m) return;
    if (m.profile?.kind === profile.kind && m.profile.id !== profile.id) onProfile(m.profile.id);
    h.setAll({ all: valuesOf(m), parts: {} });
  };
  return (
    <>
      <SpeedRow h={h} />
      {mine.length > 0 && (
        <div className={`print-set-row${chosen ? ' changed' : ''}`} data-testid="my-settings">
          <Pick label="My settings" help={helpLines('Settings you saved under a name, for any design. Colours, order, support on or off and the printer are not part of them.')} value={chosen?.name ?? ''} disabled={h.disabled} testId="my-settings-choice" onChoose={take}
            options={[{ id: '', name: 'Choose…' }, ...mine.map((m) => ({ id: m.name, name: m.name }))]} />
          {chosen && <button type="button" className="print-set-back" disabled={h.disabled} aria-label={`Remove ${chosen.name} from my settings`} title="Remove it from my settings" data-testid="my-settings-remove" onClick={(e) => { removeMine(chosen.name); if (byKey(e)) goOn(at('my-settings-choice'), at('my-settings-name'), `${at('set-speed')} [aria-checked="true"]`); }}><X aria-hidden /></button>}
        </div>
      )}
      {n > 0 && (
        <p className="print-set-changed" data-testid="set-changed">
          <span role="status">{n === 1 ? 'One setting' : `${n} settings`} changed</span>
          {tested && <span className="print-set-tested" data-testid="set-untested">Not the tested settings <HelpMark name="What does that mean?">{helpLines('The settings for cookie parts come from the Charm standard and were chosen for them. With others, look closely at the layers and at the first print.')}</HelpMark></span>}
          <span className="print-set-links">
            {all.length > 0 && !chosen && name === null && <button type="button" className="link-btn" disabled={h.disabled} data-testid="my-settings-name" onClick={() => setName('')}>Save as my settings</button>}
            <button type="button" className="link-btn" disabled={h.disabled} data-testid="set-back-all" onClick={(e) => { setBefore(h.wanted); h.setAll(NO_CHANGES); if (byKey(e)) goOn(at('set-undo')); }}>Back to the profile</button>
          </span>
        </p>
      )}
      {waiting > 0 && <p className="print-hint" data-testid="set-waiting">{waiting === 1 ? 'One of your settings does' : `${waiting} of your settings do`} not fit this nozzle, so {waiting === 1 ? 'it is' : 'they are'} not used.</p>}
      {!n && before && !isUnchanged(before) && <p className="print-set-changed"><span role="status">Back to the profile.</span><span className="print-set-links"><button type="button" className="link-btn" disabled={h.disabled} data-testid="set-undo" onClick={(e) => { h.setAll(before); setBefore(null); if (byKey(e)) goOn(at('set-back-all')); }}>Undo</button></span></p>}
      {name !== null && n > 0 && (
        <form className="print-set-name" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label><span>Name</span><input autoFocus value={name} maxLength={MY_NAME_MAX} autoComplete="off" data-testid="my-settings-text" aria-invalid={problem ? true : undefined} onChange={(e) => { setName(e.target.value); setProblem(null); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setName(null); setProblem(null); goOn(at('my-settings-name')); } }} /></label>
          <button type="submit" className="btn" disabled={!name.trim()} data-testid="my-settings-save">Save</button>
          {problem && <p role="alert">{problem}</p>}
        </form>
      )}
    </>
  );
}
