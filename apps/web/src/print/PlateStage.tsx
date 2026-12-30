/** The plate that is chosen, in 3D. Uses the view of the 3D Splitter as it is: it only draws. */
import { InsidePanel } from '../ui/LookInside';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PartsView, type PartItem } from '@charm-studio/render';
import type { Vec3 } from '@charm-studio/core';
import { useShownTheme } from '../ui/theme';
import { PurgeCard, type PurgeHost } from './PurgeCard';
import type { ByHand } from './PrintTab';
import type { HowShown } from './HowParts';
import { pieceTo, plateFromAbove, type PlatePart, type PlatesShown, type PrintPlate, type ShownPiece } from './plates';

const AS_IT_IS: [Vec3, Vec3, Vec3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const nothing = (): void => {};
/** What is broken off after printing, in one colour that no filament has by chance: as in the picture of the layers. */
const AID = '#e8890c';
/** How much of the plate is seen round the part that was asked for. */
const NEAR = 0.2;
const PIECE = 'purge ', POST = 'post ', FOOT = 'foot ', NO_PIECES: ShownPiece[] = [], NO_POSTS: PlatePart[] = [], NO_TAGS: ReturnType<HowShown['tags']> = [];

/** `purge`: what can be done with the purge pieces, where there can be some. `seen`: the part to come near to and mark; each new one is a new wish. `onLost`: this browser draws nothing. */
export function PlateStage({ shown, plate, purge, hand, how, seen = null, onLost }: { /** What is chosen for single parts: a click chooses one. */ how?: Pick<HowShown, 'picked' | 'onPart' | 'tags'> | undefined; shown: PlatesShown; plate: PrintPlate; purge?: PurgeHost | undefined; /** Parts that can be moved by hand. */ hand?: Pick<ByHand, 'pick' | 'movable' | 'disabled' | 'move' | 'choose'>; seen?: { part: string } | null; onLost?: () => void }) {
  const host = useRef<HTMLDivElement>(null), view = useRef<PartsView | null>(null), theme = useShownTheme(), [lost, setLost] = useState(false);
  const { widthMm, depthMm } = shown, { key, parts, pieces = NO_PIECES, posts = NO_POSTS, feet = NO_POSTS } = plate;
  /** A piece that is dragged, or was and waits for the plates to be laid out with it. */
  const [held, setHeld] = useState<{ piece: ShownPiece; to: [number, number] } | null>(null), now = useRef({ key, parts, hand, how, pieces, purge, widthMm, depthMm, onLost });
  now.current = { key, parts, hand, how, pieces, purge, widthMm, depthMm, onLost };
  /** A part that is dragged, or was and waits for the plates to be laid out again. */
  const [drawn, setDrawn] = useState<{ id: string; by: Vec3 } | null>(null);
  useLayoutEffect(() => {
    let v: PartsView;
    try {
      v = new PartsView(host.current!, { onPart: (id) => { const { key, parts, how } = now.current, on = id === null ? null : parts.find((p) => id === `${key} ${p.id}`)?.id; if (on !== undefined) how?.onPart(on); }, onPlace: nothing, onLine: nothing, onSpot: nothing, onPartDrag: (id, by, done, back) => {
        if (back) { setDrawn(null); setHeld(null); return; }
        const { pieces: list, purge: host, key, parts, hand, onLost: _, how: _how, ...room } = now.current, part = hand && parts.find((p) => id === `${key} ${p.id}`), piece = list.find((p) => id.endsWith(`${PIECE}${p.id}`));
        if (part) {
          const moved = Math.hypot(by[0], by[1]) >= 0.5;
          // Only touched: that chooses it, as for a part that cannot be moved.
          if (done && !moved) hand.choose(part.id);
          if (hand.disabled || !hand.movable(part.id)) return;
          setDrawn(done && !moved ? null : { id: part.id, by: [by[0], by[1], 0] });
          if (done && moved) hand.move(part.id, [by[0], by[1]]);
          return;
        }
        if (!piece || !host || host.disabled) return;
        const to = pieceTo(piece, [piece.corner[0] + by[0], piece.corner[1] + by[1]], room);
        setHeld({ piece, to });
        // Only touched: it stays.
        if (done && Math.hypot(by[0], by[1]) < 0.5) setHeld(null);
        else if (done) host.move(piece.id, [to[0] - piece.from[0], to[1] - piece.from[1]]);
      } });
    } catch {
      setLost(true); // no graphics in this browser
      now.current.onLost?.();
      return;
    }
    view.current = v;
    return () => {
      view.current = null;
      v.dispose();
    };
  }, []);
  useEffect(() => view.current?.setTheme(theme), [theme]);
  useEffect(() => {
    const id = (p: { id: string }): string => `${key} ${p.id}`;
    const blocks = [...pieces.map((p) => ({ ...p, id: `${PIECE}${p.id}` })), ...posts.map((p) => ({ ...p, id: `${POST}${p.id}` })), ...feet.map((p) => ({ id: `${FOOT}${p.id}`, shape: { positions: p.shape.positions, normals: p.shape.normals, indices: p.shape.indices, cut: p.shape.cut }, tint: AID }))], move = (p: ShownPiece): Vec3 => (held?.piece === p ? [held.to[0] - p.corner[0], held.to[1] - p.corner[1], 0] : p.at);
    view.current?.setParts([...parts, ...blocks].map((p): PartItem => ({ id: id(p), shape: p.shape, way: [0, 0, 0], visible: true, tint: p.tint, places: (p as Partial<PlatePart>).places, ...(('zones' in p || (!!hand && parts.some((q) => q === p) && hand.movable(p.id))) && { movable: true }) })));
    view.current?.setLaid({ parts: Object.fromEntries([...parts.map((p) => [id(p), { turn: AS_IT_IS, at: drawn?.id === p.id ? p.at.map((v, k) => v + drawn.by[k]!) as Vec3 : p.at }] as const), ...pieces.map((p) => [id({ id: `${PIECE}${p.id}` }), { turn: AS_IT_IS, at: move(p) }] as const), ...posts.map((p) => [id({ id: `${POST}${p.id}` }), { turn: AS_IT_IS, at: p.at }] as const), ...feet.map((p) => [id({ id: `${FOOT}${p.id}` }), { turn: AS_IT_IS, at: p.at }] as const)]), plates: [{ x: 0, y: 0, widthMm, depthMm }], filled: true });
  }, [key, parts, pieces, posts, feet, held, drawn, widthMm, depthMm]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setDrawn(null), [parts]);
  const pick = (hand ? hand.pick : how?.picked) ?? null, picking = !!hand || !!how;
  useEffect(() => { if (picking) view.current?.select(pick === null ? null : `${key} ${pick}`); }, [picking, pick, key, parts]);
  const tags = how?.tags(plate) ?? NO_TAGS, said = JSON.stringify(tags);
  useEffect(() => view.current?.setTags(tags), [said]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setHeld(null), [pieces]);
  // Another plate or printer, or one more part on it: from the front again. A new colour or place leaves the view as it was turned.
  const on = `${parts.map((p) => p.id).join()} ${pieces.length} ${posts.length}`;
  useEffect(() => view.current?.fitPlate(), [key, on, widthMm, depthMm]);
  const marked = seen && parts.some((p) => p.id === seen.part) ? seen : null, was = useRef(marked);
  useEffect(() => {
    const v = view.current, id = marked && `${key} ${marked.part}`;
    if (id || was.current) v?.select(id, true);
    if (id) { v?.fitPlate(NEAR, id); host.current?.scrollIntoView({ block: 'nearest' }); } else if (was.current) v?.fitPlate();
    was.current = marked;
  }, [marked, key]);
  return (
    <>
      <div className="print-view" ref={host} role="img" aria-label={`${plate.name}: ${[...parts.map((p) => p.name), ...pieces.map((p) => `purge piece for ${p.name}`), ...posts.map((p) => `thin post beside ${p.name}`), ...feet.map((p) => `support and foot of ${p.name}`)].join(', ') || 'empty'}`} data-testid="print-view" data-parts={parts.length} data-pieces={pieces.length} data-posts={posts.length} data-feet={feet.length} data-seen={marked ? parts.find((p) => p.id === marked.part)!.name : undefined}>
        {lost && <p className="print-note">This browser shows no 3D here. Saving works all the same.</p>}
      </div>
      {!lost && parts.length > 0 && <InsidePanel view={view} />}
      {purge && pieces.length > 0 && <PurgeCard pieces={pieces} room={shown} host={purge} />}
    </>
  );
}

/** As much of the plate as its parts need, and at least this share of it: small parts are still seen in a small picture. */
const LEAST = 0.4;
function around(parts: PrintPlate['parts'], widthMm: number, depthMm: number): { mm: number; parts: PrintPlate['parts'] } {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const { shape: { positions: p }, at } of parts) for (let i = 0; i < p.length; i += 3) {
    const x = p[i]! + at[0], y = p[i + 1]! + at[1];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (!(x1 > x0)) return { mm: Math.max(widthMm, depthMm), parts };
  const by = [(x0 + x1) / 2, (y0 + y1) / 2] as const;
  return { mm: Math.min(Math.max(widthMm, depthMm), Math.max(1.1 * Math.max(x1 - x0, y1 - y0), LEAST * widthMm)), parts: parts.map((p) => ({ ...p, at: [p.at[0] - by[0], p.at[1] - by[1], p.at[2]] })) };
}
/** The parts of a plate from above, small. */
export function PlatePicture({ shown, plate }: { shown: Pick<PlatesShown, 'widthMm' | 'depthMm'>; plate: PrintPlate }) {
  const canvas = useRef<HTMLCanvasElement>(null), { widthMm, depthMm } = shown, { parts, pieces = NO_PIECES, posts = NO_POSTS } = plate;
  useEffect(() => {
    // After the page is on screen: the picture is only nice to have.
    const soon = setTimeout(() => {
      const c = canvas.current, near = around([...parts, ...pieces, ...posts], widthMm, depthMm), { w, h, pixels } = plateFromAbove(near.parts, near.mm, near.mm, 112);
      if (!c) return;
      c.width = w;
      c.height = h;
      c.getContext('2d')?.putImageData(new ImageData(pixels, w, h), 0, 0);
    }, 30);
    return () => clearTimeout(soon);
  }, [parts, pieces, posts, widthMm, depthMm]);
  return <canvas ref={canvas} className="plate-picture" aria-hidden />;
}
