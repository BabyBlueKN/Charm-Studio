/** Whether the Settings window is open, and on which section. The window itself is ui/SettingsDialog.tsx. */
import { create } from 'zustand';

export const SETTINGS_SECTIONS = [
  { id: 'look', label: 'Look' },
  { id: 'mouse', label: 'Mouse and keys' },
  { id: 'toolbar', label: 'Toolbar' },
  { id: 'snapping', label: 'Snapping' },
  { id: 'printer', label: 'Printer and plate' },
  { id: 'saving', label: 'Saving and backups' },
  { id: 'learned', label: 'What I learned' },
  { id: 'assistant', label: 'Claude and Codex' },
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]['id'];

export const useSettingsUi = create<{ section: SettingsSection | null }>(() => ({ section: null }));
export const openSettings = (section: SettingsSection = 'look'): void => useSettingsUi.setState({ section });
export const closeSettings = (): void => useSettingsUi.setState({ section: null });
