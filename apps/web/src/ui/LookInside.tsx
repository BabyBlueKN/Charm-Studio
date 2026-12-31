import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Eye, ScanEye, X } from 'lucide-react';
import { create } from 'zustand';
import { insideDirection, type InsideRange, type InsideSettings, type PartsView, type Viewport } from '@charm-studio/render';
import { MenuButton } from './ContextMenu';
import { toast } from '../state/app';
import { useLengths } from '../state/units';
import './lookInside.css';

type View = PartsView | Viewport;
export const useInside = create<{ open: boolean; ready: boolean }>(() => ({ open: false, ready: false }));
export const toggleInside = () => useInside.setState(({ open }) => ({ open: !open }));
const close = () => useInside.setState({ open: false });

/** What stands on the button. */
export const InsideWords = () => <><Eye /><span>View</span><ChevronDown /></>;

/** What the menu View has. */
export const insideEntries = () => [{ label: 'Look inside', icon: ScanEye, checked: useInside.getState().open, testId: 'look-inside', run: toggleInside }];

export function InsideMenu() {
  const ready = useInside((s) => s.ready);
  return ready && <MenuButton title="View" menu="View" testId="rb-fold-view" label={<InsideWords />}
    entries={insideEntries} />;
}

export function InsidePanel({ view }: { view: { current: View | null } }) {
  const open = useInside((s) => s.open);
  useEffect(() => {
    useInside.setState({ ready: true });
    return () => useInside.setState({ ready: false, open: false });
  }, []);
  return open && <Controls view={view} />;
}

function Controls({ view }: { view: { current: View | null } }) {
  const [settings, set] = useState<InsideSettings>({ axis: 'y', reverse: false, share: 0.5 });
  const [range, report] = useState<InsideRange | null>(null);
  const stays = useRef(false);
  const { axis, reverse, share } = settings, L = useLengths(), at = range && `${L.fixed(range.mm, 2).replace(/^-(?=0\.0*$)/, '')} ${L.unit}`;
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const before = v.cameraView();
    const stillMounted = () => view.current === v;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      event.preventDefault();
      close();
    };
    window.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('keydown', escape, true);
      v.inside.set(null, () => {});
      if (stillMounted() && !stays.current) v.setCameraView(before);
    };
  }, [view]);
  useEffect(() => {
    const [x, y, z] = insideDirection({ axis, reverse, share: 0.5 });
    // Straight from above there is no way up: a hair from the front, the front is below, as with the Top button.
    view.current?.lookTo(axis === 'z' ? [0, -0.001, z] : [x, y, z], false);
  }, [view, axis, reverse]);
  useEffect(() => {
    view.current?.inside.set(settings, (next, stopped) => {
      if (stopped) toast(stopped === 'around' ? 'Look inside is off while you draw around a place.' : 'Look inside is off while you look behind something.');
      // What to look behind is there on the screen now.
      if (stopped === 'behind') stays.current = true;
      if (!next) return close();
      report((old) => old?.mm === next.mm && old.min === next.min && old.max === next.max ? old : next);
    });
  }, [view, settings]);
  return (
    <section className="inside-panel" aria-label="Look inside" onPointerDown={(e) => e.stopPropagation()}>
      <div><strong>Look inside</strong>
        <button className="btn" type="button" onClick={() => set({ ...settings, reverse: !reverse })}>Turn round</button>
        <button className="btn" type="button" title="Close" aria-label="Close" onClick={close}><X size={16} /></button>
      </div>
      <div className="segmented">
        {(['x', 'y', 'z'] as const).map((a, i) => <button type="button" key={a} aria-pressed={axis === a} className={axis === a ? 'on' : ''}
          onClick={() => set({ axis: a, share: 0.5, reverse: false })} title={['From the side', 'From the front', 'From above'][i]}>{['Side', 'Front', 'Above'][i]}</button>)}
      </div>
      <div>
        <input type="range" aria-label="Look inside" min={0} max={10000} step={1} value={Math.round(share * 10000)}
          aria-valuetext={at ?? undefined}
          onChange={(e) => set({ ...settings, share: e.target.valueAsNumber / 10000 })} />
        <output>{at}</output>
      </div>
    </section>
  );
}
