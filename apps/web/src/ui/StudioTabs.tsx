/**
 * The three starting points of Cookie Cutter Studio (W-14 S2). The shape, picture and text pages are
 * one generator: each new-set page shows these tabs, so the left panel and top bar need only one
 * "Cookie Cutter Studio" entry.
 */
import { ImagePlus, Shapes, Type } from 'lucide-react';
import { openPage } from '../state/pages';

export type StudioTab = 'shape' | 'picture' | 'name';

export function StudioTabs({ active }: { active: StudioTab }) {
  const tab = (id: StudioTab, label: string, icon: React.ReactNode, title: string, testId: string, go: () => void) => (
    <button type="button" aria-current={active === id ? 'page' : undefined} className={active === id ? 'on' : ''} data-testid={testId} title={title} onClick={active === id ? undefined : go}>
      {icon} {label}
    </button>
  );
  return (
    <div className="segmented studio-tabs" role="group" aria-label="Starting point">
      {tab('shape', 'Shape', <Shapes size={15} />, 'A heart, star, circle and other cookie shapes', 'studio-shape', () => openPage('studio'))}
      {tab('picture', 'Picture', <ImagePlus size={15} />, 'A PNG, JPEG or SVG becomes a stamp, a fitting cutter and a handle; untick the cutter for a dough stamp', 'studio-picture', () => openPage('picture'))}
      {tab('name', 'Name or text', <Type size={15} />, 'Letters as a stamp with a cutter, or 3D letters, in any installed or imported font', 'studio-name', () => openPage('text'))}
    </div>
  );
}
