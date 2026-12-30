/** What a bar has no room for, under one button (W-27): in a narrow window, or on a phone in the layout of a computer. */
import { CircleHelp, FilePlus, FolderOpen, Moon, Package, Printer, Save, Settings, Smartphone, Sun } from 'lucide-react';
import * as A from '../state/actions';
import { useApp } from '../state/app';
import { keyLabel } from '../state/keyBindings';
import { openPage } from '../state/pages';
import { chooseLayout, useOnPhone } from '../state/phoneLayout';
import { openSettings } from '../state/settingsUi';
import { INVENTORY_TAB, PRINTERS_TAB, useAppTab } from '../state/uiMode';
import { resolveTheme, setPrefs, useWorkspace } from '../state/workspace';
import { usePrinters } from '../printers/printers';
import { goToTab } from './AppTabs';
import { MenuButton, type MenuEntries } from './ContextMenu';
import { insideEntries, useInside } from './LookInside';
import { useSystemDark } from './theme';

/** From which step of `useFit` what goes under More: the project, help and settings first, then the tabs beside the work, then the word on the main button, last the views. */
export const MORE = { some: 7, tabs: 8, main: 9, views: 10 } as const;

/** On a phone it is always there: the way back to the phone layout is in it. */
export const needsMore = (step: number, phone: boolean): boolean => phone || step >= MORE.some;

/** New, open and save, in the menu File and under More. `kept`: why there is no file to save here. */
export const fileEntries = (kept?: string | false): MenuEntries => [
  { label: 'New', hint: 'This design stays open in its tab', icon: FilePlus, keys: keyLabel('newProject'), testId: 'new-project', run: () => A.newProject() },
  { label: 'My designs', hint: 'Open one again, or a file', icon: FolderOpen, keys: keyLabel('open'), testId: 'open', run: () => openPage('designs') },
  { label: 'Save', hint: 'As a file, to keep a copy or move it', icon: Save, keys: keyLabel('save'), testId: 'save', why: kept, run: () => void A.saveProject() },
];

/** `file` and `views`: what this bar has besides, when it has no room for it. */
export function MoreMenu({ step, file, inside, views }: { step: number; file?: () => MenuEntries; inside?: boolean; views?: () => MenuEntries }) {
  const phone = useOnPhone(), place = useAppTab(), printers = usePrinters((s) => s.added), ready = useInside((s) => s.ready);
  const dark = resolveTheme(useWorkspace((s) => s.theme), useSystemDark()) === 'dark';
  if (!needsMore(step, phone)) return null;
  return (
    <MenuButton title="More: what this narrow window has no room for" menu="More" label="More" testId="more-menu" entries={() => [
      phone && { label: 'Phone layout', hint: 'Large buttons, one step after the other', icon: Smartphone, testId: 'to-phone', run: () => chooseLayout('phone') },
      phone && 'separator',
      ...(step >= MORE.views && views ? [{ heading: 'View' }, ...views(), 'separator' as const] : []),
      ...(inside && step >= MORE.some && ready ? [...insideEntries(), 'separator' as const] : []),
      ...(file && step >= MORE.some ? [...file(), 'separator' as const] : []),
      ...(step >= MORE.tabs ? [
        place !== INVENTORY_TAB.id && { label: INVENTORY_TAB.label, icon: Package, testId: 'more-inventory', run: () => goToTab(INVENTORY_TAB.id) },
        printers && place !== PRINTERS_TAB.id && { label: PRINTERS_TAB.label, icon: Printer, testId: 'more-printers', run: () => goToTab(PRINTERS_TAB.id) },
        'separator' as const,
      ] : []),
      { label: 'Help', icon: CircleHelp, keys: keyLabel('help'), testId: 'help', run: () => useApp.setState({ helpOpen: true }) },
      { label: dark ? 'Light theme' : 'Dark theme', icon: dark ? Sun : Moon, testId: 'theme-toggle', run: () => setPrefs({ theme: dark ? 'light' : 'dark' }) },
      { label: 'Settings', icon: Settings, testId: 'open-settings', run: () => openSettings() },
    ]} />
  );
}
