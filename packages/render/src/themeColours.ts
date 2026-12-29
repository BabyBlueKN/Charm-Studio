/** The colours of the 3D views that go with the light and the dark interface theme (display only): near-black and one green in the dark one, as in workspace.css. */
export const GROUND = { light: '#e9edf3', dark: '#0d0e0f' } as const;
/** What is chosen or in use: the active plate, a workplane. */
export const ACCENT = { light: '#2f6fed', dark: '#45e685' } as const;
/** Laid over a chosen part as a glow, so darker than the accent. */
export const GLOW = { light: '#2f6fed', dark: '#1c9c50' } as const;
export const themeName = (dark: boolean): 'light' | 'dark' => (dark ? 'dark' : 'light');
