/** The picture of a sliced plate up to a layer, for the Print page and for the phone (W-65): the 3D view, the layer that is shown, and going to a place. */
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { LayersView } from '@charm-studio/render';
import type { Place } from '../printing/lookFor';
import { LINE_GROUPS, type LineGroup, type ShownPlate } from '../printing/shownLayers';
import { useShownTheme } from '../ui/theme';

export type ColourBy = 'kind' | 'filament';
/** The words of the lines and their colours, the same in the picture and beside it. */
export const GROUP_LOOK: Readonly<Record<LineGroup, { name: string; colour: string }>> = {
  outside: { name: 'Outside wall', colour: '#ee8a33' }, inside: { name: 'Inside wall', colour: '#f8cb59' }, air: { name: 'Over air: leans out or spans a gap', colour: '#3d62e0' }, skin: { name: 'Top and underside', colour: '#a06fd0' },
  filling: { name: 'Filling', colour: '#b5684f' }, support: { name: 'Support, to break off', colour: '#45b063' }, tower: { name: 'Tower for filament changes', colour: '#b0b096' }, piece: { name: 'Purge piece or post, to throw away', colour: '#7f8a99' },
  brim: { name: 'Brim, holds it on the plate', colour: '#2f9a9a' }, other: { name: 'Other', colour: '#d977a8' },
};
const KINDS = LINE_GROUPS.map((g) => GROUP_LOOK[g].colour);

export interface LayersOf {
  plate: ShownPlate;
  /** Of the plate: with another one the view starts from the front again. */
  name: string;
  widthMm: number;
  depthMm: number;
  by: ColourBy;
  /** A place of this plate to go to; the same one again is another object. */
  look: { plate: ShownPlate; place: Place } | null;
  /** Two fingers turn and zoom, one is left to the page. */
  twoFingers?: boolean;
}
export interface LayersNow {
  host: RefObject<HTMLDivElement | null>;
  /** This browser has no 3D. */
  lost: boolean;
  /** Counted from 1. */
  layer: number;
  most: number;
  /** "12.4 mm": the top of the layer above the plate. */
  high: string;
  go: (layer: number) => void;
  /** All of it in view again, from the front. */
  fit: () => void;
}

export function useLayersView({ plate, name, widthMm, depthMm, by, look, twoFingers = false }: LayersOf): LayersNow {
  const host = useRef<HTMLDivElement>(null), view = useRef<LayersView | null>(null), before = useRef<string | null>(null), theme = useShownTheme(), [lost, setLost] = useState(false);
  const most = plate.layers.length, [at, setAt] = useState({ plate, layer: most }), layer = at.plate === plate ? at.layer : most;
  useLayoutEffect(() => {
    let v: LayersView;
    try {
      v = new LayersView(host.current!, { twoFingers });
    } catch {
      setLost(true); // no graphics in this browser
      return;
    }
    view.current = v;
    before.current = null;
    // For tests and measurements.
    (window.__charmStudio ??= {}).layers = v;
    return () => {
      view.current = null;
      delete window.__charmStudio?.layers;
      v.dispose();
    };
  }, [twoFingers]);
  useEffect(() => view.current?.setTheme(theme), [theme]);
  useEffect(() => view.current?.setPlate(widthMm, depthMm), [widthMm, depthMm]);
  useEffect(() => {
    view.current?.setLines(plate, before.current !== name);
    before.current = name;
  }, [plate, name]);
  useEffect(() => {
    const colours: string[] = [];
    for (const f of plate.filaments) colours[f.at] = f.colour;
    view.current?.setColours({ by, kinds: KINDS, filaments: Array.from(colours, (c) => c ?? '#808080') });
  }, [plate, by]);
  useEffect(() => view.current?.setLayer(layer - 1), [plate, layer]);
  useEffect(() => {
    if (look?.plate !== plate) return view.current?.showPlace(null);
    setAt({ plate, layer: Math.min(plate.layers.length, look.place.layer + 1) });
    view.current?.showPlace(look.place);
  }, [look, plate]);
  const go = (to: number): void => { view.current?.showPlace(null); setAt({ plate, layer: Math.max(1, Math.min(most, Math.round(to) || 1)) }); };
  return { host, lost, layer, most, high: `${(plate.layers[layer - 1]?.z ?? 0).toFixed(2).replace(/0$/, '')} mm`, go, fit: () => view.current?.fit() };
}
