import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ruler, X } from 'lucide-react';
import * as Comlink from 'comlink';
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector2 } from 'three';
import { vec3, type Vec3 } from '@charm-studio/core';
import { smallGapDefaults } from '@charm-studio/defaults';
import { kernel, onShownSide, useApp, viewportRef } from '../state/app';
import { seenSpan } from '@charm-studio/render';
import { arrived } from '../state/sharedModel';
import { useAppTab } from '../state/uiMode';
import { shownStep, toStored, useLengths } from '../state/units';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { roundRing, type Ring } from './around';
import { gap, type Reading, type Spot, type Scan } from './surface';
import type { Inspect } from './inspect.worker';
import { Tap } from '../ui/Tap';
import './measure.css';

const length = (r: Reading) => vec3.length(vec3.sub(r.b!.point, r.a.point));
/** What is measured: from place to place, how thick a wall is, or how thick an arm or a leg is all round. */
type Mode = 'distance' | 'wall' | 'around';
const MODES: readonly [Mode, string][] = [['distance', 'Distance'], ['wall', 'Wall thickness'], ['around', 'Arm or leg']];
const close = () => useApp.setState({ tool: 'select', measure: { a: null, b: null } });

export function MeasureTile({ edit, disabled }: { edit: () => void; disabled: boolean }) {
  const place = useAppTab(), { unit } = useLengths(), project = useApp(s => s.project), measuring = useApp(s => s.tool === 'measure');
  const [active, setActive] = useState(false);
  const open = active && measuring && place === 'editor';
  async function toggle() {
    if (open) return close();
    if (place !== 'editor') { edit(); await arrived(); }
    setActive(true);
    useApp.setState({ tool: 'measure', measure: { a: null, b: null } });
  }
  useEffect(() => {
    if (!measuring || place !== 'editor') setActive(false);
  }, [measuring, place]);
  return <>
    <button className="tile measure-tile" type="button" data-testid="tile-measure" disabled={disabled} aria-pressed={open} onClick={() => void toggle()}><Ruler aria-hidden /><span>Measure</span></button>
    {open && createPortal(<Panel key={`${project.id} ${unit}`} />, document.body)}
  </>;
}

function Panel() {
  const project = useApp(s => s.project), side = useApp(s => s.side), L = useLengths(), size = (v: number) => L.len(v, 2);
  const [mode, setMode] = useState<Mode>('distance'), wall = mode === 'wall', round = mode === 'around', [limit, setLimit] = useState({ text: L.num(smallGapDefaults.wallMm), mm: smallGapDefaults.wallMm as number });
  const [reading, setReading] = useState<Reading | null>(null), [map, setMap] = useState<Scan | null>(null);
  /** The ring under the pointer, and those kept with a click. */
  const [over, setOver] = useState<Ring | null>(null), [kept, setKept] = useState<readonly Ring[]>([]);
  const thick = (r: Ring) => (roundRing(r) ? `≈ ${size((r.narrow + r.wide) / 2)}` : `≈ ${L.num(r.narrow, 2)} × ${size(r.wide)}`);
  const [busy, setBusy] = useState('Getting ready…'), [error, setError] = useState('');
  const scan = useRef<(limit: number) => void>(() => { });
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.help-text')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      }
    };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, []);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) { setError('Open the 3D view first.'); setBusy(''); return; }
    const worker = new Worker(new URL('./inspect.worker.ts', import.meta.url), { type: 'module' });
    const api = Comlink.wrap<Inspect>(worker);
    const original = vp.onPick, hover = vp.onHover;
    let alive = true, ready = false, picking = false, first: Spot | undefined, follow = () => { };
    setReading(null);
    setMap(null);
    setOver(null);
    setKept([]);
    setError('');
    setBusy('Getting ready…');
    const fail = () => {
      if (!alive) return;
      setBusy('');
      setError('Couldn’t measure this part. Try a closed solid.');
    };
    worker.onerror = fail;
    async function load() {
      const visible = project.rootIds.filter(id => project.nodes[id]?.visible && onShownSide(id));
      const files = visible.flatMap(id => { const node = project.nodes[id]; return node?.kind === 'mesh' ? [node] : []; });
      const ids = visible.filter(id => project.nodes[id]?.kind !== 'mesh');
      const solids = ids.length ? await kernel.exportMeshes(project, ids) : [];
      if (!alive) return;
      const count = await api.load(Comlink.transfer(solids, solids.flatMap(m => [m.positions.buffer, m.indices.buffer])), files);
      if (round && count) await api.rings();
      if (!alive) return;
      ready = count > 0;
      setBusy('');
      // The pointer may rest on a place since before it was ready.
      follow();
      if (!ready) setError('Add a visible solid or open a model first.');
    }
    const loading = load().catch(fail);
    // Null: too near an edge to say exactly which side was meant.
    async function exact(id: string, s: Spot): Promise<Spot | null> {
      if (project.nodes[id]?.kind === 'mesh' || s.kind === 'Center') return s;
      const hit = await kernel.resolveFace({ nodes: project.nodes, rootIds: project.rootIds, id, point: s.point, normal: s.normal, describe: true });
      if (!hit) return null;
      return { ...s, point: hit.point, normal: hit.normal, kind: s.kind === 'Face' && !hit.face?.planar ? 'Surface' : s.kind };
    }
    if (round) {
      // One at a time, and always the last place next: the ring keeps up with the pointer, however large the model is.
      let next: { id: string; point: Vec3 } | null = null, asking = false;
      vp.onHover = hit => {
        next = hit && !hit.inner ? { id: hit.id, point: hit.point } : null;
        if (!next) setOver(null);
        follow();
      };
      follow = () => { if (!asking) void ask().catch(fail); };
      const ask = async () => {
        asking = true;
        try {
          while (ready && alive && next) {
            const { id, point } = next;
            next = null;
            const ring = await api.around(id, point);
            if (alive) setOver(ring);
          }
        } finally { asking = false; }
      };
    }
    vp.onPick = async (hit, ev) => {
      if (round) {
        if (!hit) return;
        setError('');
        if (hit.inner) { setError('Click a side of the part, not where it is cut open.'); return; }
        try {
          if (!ready) await loading;
          if (!alive || !ready) return;
          const ring = await api.around(hit.id, hit.point);
          if (!alive) return;
          if (ring) setKept(all => [...all, ring]); else setError('No ring closes here. Click another place.');
        } catch { fail(); }
        return;
      }
      if (picking || (wall && !hit)) return;
      picking = true;
      setError('');
      try {
        const box = vp.renderer.domElement.getBoundingClientRect(), caster = new Raycaster();
        caster.setFromCamera(new Vector2((ev.clientX - box.left) * 2 / box.width - 1, 1 - (ev.clientY - box.top) * 2 / box.height), vp.camera);
        // Looked inside: from the cut on, as what is cut away is not clicked. On the cut itself there is no side.
        const { origin, direction } = caster.ray, span = seenSpan(vp.inside.cut, origin, direction);
        if (hit?.inner || !span) { setError('Click a side of the part, not where it is cut open.'); return; }
        if (span.near) origin.addScaledVector(direction, span.near - 0.0001);
        const near = hit ? vp.mmPerPixel(hit.point) * 8 : 0;
        // A click while the part is still being read counts: it is answered as it was made, as soon as that is done.
        if (!ready) await loading;
        if (!alive || !ready) return;
        setBusy('Measuring…');
        const r = await api.pick(hit?.id ?? null, origin.toArray(), direction.toArray(), near, wall);
        if (!alive) return;
        if (!r && !hit) return;
        if (!r) { setError(wall ? 'No wall straight across here. Click another place.' : 'Click closer to the middle of a side.'); return; }
        // How thick a wall is, is said as about: there the place on the picture will do.
        const a = await exact(r.id, r.a) ?? (wall ? r.a : null), b = r.b && (await exact(r.id, r.b) ?? r.b);
        if (!alive) return;
        if (!a) { setError('Click closer to the middle of a side.'); return; }
        if (wall || !first) {
          first = wall ? undefined : a;
          setReading({ id: r.id, a, b });
        } else {
          setReading({ id: r.id, a: first, b: { ...a, point: gap(first, a) } });
          first = undefined;
        }
      } catch { fail(); }
      finally { picking = false; if (alive && ready) setBusy(''); }
    };
    scan.current = async limit => {
      if (!ready || picking) return;
      picking = true;
      setBusy('Checking walls…');
      setError('');
      try {
        const result = await api.scan(limit);
        if (!alive) return;
        setMap(result);
        if (!result.min && result.missed) setError('No opposite sides found. Try a closed solid.');
        setBusy('');
      } catch { fail(); }
      finally { picking = false; }
    };
    return () => {
      alive = false;
      worker.terminate();
      vp.onPick = original;
      vp.onHover = hover;
      vp.setMeasure(null, null);
      vp.setMarks([]);
    };
  }, [project, side, wall, round]);

  useEffect(() => {
    const vp = viewportRef.current, last = over ?? kept.at(-1);
    if (!round || !vp) return;
    vp.setMarks([...kept, ...(over ? [over] : [])].map(r => r.ring));
    vp.setMeasure(last?.a ?? null, last?.b ?? null, () => thick(last!));
  }, [round, over, kept, L]); // eslint-disable-line react-hooks/exhaustive-deps -- `thick` changes with the units alone

  useEffect(() => {
    if (!round) viewportRef.current?.setMeasure(reading?.a.point ?? null, reading?.b?.point ?? null, v => L.len(v, 2));
  }, [round, reading, L]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || !map?.thin.length) return;
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(map.thin, 3));
    const mat = new MeshBasicMaterial({ color: 0xe42e58, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const overlay = new Mesh(geo, mat);
    overlay.renderOrder = 2;
    vp.scene.add(overlay);
    vp.requestRender();
    return () => { vp.scene.remove(overlay); geo.dispose(); mat.dispose(); vp.requestRender(); };
  }, [map]);

  function look(r: Reading) {
    const room = Math.max(3, length(r) * 3), pad: Vec3 = [room, room, room];
    viewportRef.current?.fit({ min: vec3.sub(r.a.point, pad), max: vec3.add(r.a.point, pad) }, r.a.normal);
    setReading(r);
  }
  const d = reading?.b && vec3.sub(reading.b.point, reading.a.point);
  const diameter = reading?.b?.diameter ?? reading?.a.diameter;
  const min = map?.min;
  return <section className="measure-desk" aria-label="Measure" data-testid="measure-desk">
    <div><strong>Measure</strong>
      <HelpMark what="Measure">{helpLines('Click near a corner or edge to snap. Click the rim or side of a round hole or pin for its center and diameter. Parallel flat sides give the gap straight across.',
        'Wall thickness goes straight in from the surface. Red marks walls thinner than your limit: places where two sides face each other. A slanted edge is not one. The check samples each triangle in the model and can miss small details. Curves and diameters are approximate. Use closed parts.',
        `The starting limit of ${L.len(smallGapDefaults.wallMm)} leaves room for two lines of ${L.len(smallGapDefaults.wallMm / 2)}. Adjust it for your printer and material.`, 'Arm or leg shows a ring round what is under the pointer, and how thick it is there. A click keeps it. Two numbers mean that it is flatter one way.', 'Press Esc to finish.')}</HelpMark>
      <button className="icon-btn" aria-label="End measuring" onClick={close}><X size={16} /></button>
    </div>
    <div className="segmented">{MODES.map(([of, label]) => <button type="button" key={of} aria-pressed={mode === of} className={mode === of ? 'on' : ''} onClick={() => setMode(of)}>{label}</button>)}</div>
    <output aria-live="polite">
      <Tap>{busy || error || (round ? over || kept.length ? null : 'Point at an arm, a leg or a braid' : !reading ? wall ? 'Click a wall' : 'Click the first place' : !d ? reading.a.kind + ' · Click the next place' : null)}</Tap>
      {round && !busy && !error && (over || kept.length > 0) && <div>Thickness <b data-testid="measure-around">{thick(over ?? kept.at(-1)!)}</b></div>}
      {reading && !busy && !error && <>
        {diameter && <div>Diameter <b>≈ {size(diameter)}</b></div>}
        {d && <><div>{wall ? 'Wall' : 'Distance'} <b>{wall ? '≈ ' : ''}{size(vec3.length(d))}</b></div>
          {!wall && ['Across', 'Deep', 'Up'].map((label, i) => <div key={label}>{label}<span>{size(Math.abs(d[i]!))}</span></div>)}</>}
      </>}
    </output>
    {round && !busy && <span className="hint"><Tap>{kept.length ? `${kept.length} kept. Click for more.` : 'Click to keep the ring.'}</Tap></span>}
    {round && kept.length > 0 && <button className="btn" onClick={() => setKept([])}>Remove the rings</button>}
    {wall && <>
      <label>Thinner than <input id="wall-guide" type="number" min="0" step={shownStep(0.01, L.unit)} value={limit.text} disabled={!!busy} onChange={e => { setLimit({ text: e.target.value, mm: toStored(Number(e.target.value), L.unit) }); setMap(null); }} /> {L.unit}</label>
      <button className="btn primary" disabled={!!busy || !(limit.mm > 0 && Number.isFinite(limit.mm))} onClick={() => map ? setMap(null) : scan.current(limit.mm)}>{map ? 'Hide thin places' : 'Show thin places'}</button>
      {map && !error && <div>{map.thin.length ? 'Red · Thinner than your limit' : 'No thin places found'}</div>}
      {min && <>
        <span>Thinnest wall found · {project.nodes[min.id]?.name} · <b>≈ {size(length(min))}</b></span>
        <button className="btn" onClick={() => look(min)}>Look here</button>
      </>}
      {!!map?.missed && <span>Some sides couldn’t be checked.</span>}
    </>}
  </section>;
}
