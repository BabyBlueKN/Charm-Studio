/**
 * Font registry for the text tools: bundled fonts (shipped with their licences in /fonts) and
 * fonts the user imports (kept in this browser's storage only, never redistributed). Parsing and
 * layout run in the text worker; previews in lists use the browser's FontFace API.
 */
import * as Comlink from 'comlink';
import { textDefaults } from '@charm-studio/defaults';
import { FontLibrary } from '@charm-studio/persistence';
import type { TextArtwork, TextSettings } from '@charm-studio/typography';
import { splitResults } from '../split/splitResults';
import type { FontReport, TextWorkerApi } from './worker';

export interface FontEntry {
  id: string;
  name: string;
  source: 'bundled' | 'user';
  license: string;
  fileName?: string;
  /** The weight drawn, for a font file that holds several. */
  weight?: number;
}

const base = import.meta.env.BASE_URL;
const BUNDLED: (FontEntry & { url: string })[] = [
  { id: 'but-lua', name: 'Bút Lụa', source: 'bundled', license: 'SIL Open Font License 1.1 · Nhật Phúc, derived from Parisienne by Astigmatic', url: `${base}fonts/but-lua/ButLua-Regular.ttf` },
  { id: 'baloo-2', name: 'Baloo 2', source: 'bundled', license: 'SIL Open Font License 1.1 · Ek Type', url: `${base}fonts/baloo-2/Baloo2-wght.ttf`, weight: 700 },
  { id: 'nunito', name: 'Nunito', source: 'bundled', license: 'SIL Open Font License 1.1 · Vernon Adams and others', url: `${base}fonts/nunito/Nunito-wght.ttf`, weight: 800 },
  { id: 'quicksand', name: 'Quicksand', source: 'bundled', license: 'SIL Open Font License 1.1 · Andrew Paglinawan', url: `${base}fonts/quicksand/Quicksand-wght.ttf`, weight: 700 },
  { id: 'grandstander', name: 'Grandstander', source: 'bundled', license: 'SIL Open Font License 1.1 · Etcetera Type Co', url: `${base}fonts/grandstander/Grandstander-wght.ttf`, weight: 700 },
  { id: 'mali', name: 'Mali', source: 'bundled', license: 'SIL Open Font License 1.1 · Cadson Demak', url: `${base}fonts/mali/Mali-Bold.ttf` },
  { id: 'itim', name: 'Itim', source: 'bundled', license: 'SIL Open Font License 1.1 · Cadson Demak', url: `${base}fonts/itim/Itim-Regular.ttf` },
  { id: 'patrick-hand', name: 'Patrick Hand', source: 'bundled', license: 'SIL Open Font License 1.1 · Patrick Wagesreiter', url: `${base}fonts/patrick-hand/PatrickHand-Regular.ttf` },
  { id: 'pacifico', name: 'Pacifico', source: 'bundled', license: 'SIL Open Font License 1.1 · The Pacifico Project Authors', url: `${base}fonts/pacifico/Pacifico-Regular.ttf` },
  { id: 'dejavu-sans', name: 'DejaVu Sans', source: 'bundled', license: 'Bitstream Vera / DejaVu license (free to redistribute)', url: `${base}fonts/dejavu-sans/DejaVuSans.ttf` },
];
if (!BUNDLED.some((f) => f.id === textDefaults.defaultFontId)) throw new Error('The default font is not bundled');

export class FontService {
  private worker!: Worker;
  private remote!: Comlink.Remote<TextWorkerApi>;
  private ready!: Promise<void>;
  private library = new FontLibrary(undefined, splitResults);
  private loading = new Map<string, Promise<FontReport>>();
  private faces = new Set<string>();
  private seq = 0;
  private busyFinal = false;
  /** Imports in progress: the worker is never restarted under them. */
  private importing = 0;
  private cache = new Map<string, ArrayBuffer>();

  constructor() {
    this.spawn();
  }

  private spawn(): void {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'text' });
    this.ready = new Promise((resolve, reject) => {
      const onMsg = (e: MessageEvent) => {
        if (e.data !== 'charm-studio-text-ready') return;
        w.removeEventListener('message', onMsg);
        resolve();
      };
      w.addEventListener('message', onMsg);
      w.addEventListener('error', (e) => reject(new Error(`The text engine failed to start: ${e.message || 'unknown error'}`)), { once: true });
    });
    this.worker = w;
    this.remote = Comlink.wrap<TextWorkerApi>(w);
  }

  /** The worker API, once the worker has finished loading. */
  private async api(): Promise<Comlink.Remote<TextWorkerApi>> {
    await this.ready;
    return this.remote;
  }

  async list(): Promise<FontEntry[]> {
    let user: FontEntry[] = [];
    try {
      user = (await this.library.list()).map((f) => ({ id: f.id, name: f.style && f.style !== 'Regular' ? `${f.family} ${f.style}` : f.family, source: 'user' as const, license: f.license || 'No license text in the file', fileName: f.fileName }));
    } catch {
      /* storage unavailable: bundled fonts still work */
    }
    return [...BUNDLED.map(({ url: _u, ...e }) => e), ...user];
  }

  /** CSS family name for previews (the font is registered with the browser on first use). */
  previewFamily(id: string): string {
    const family = `charm-studio-${id.replace(/[^a-z0-9-]/gi, '_')}`;
    if (!this.faces.has(id)) {
      this.faces.add(id);
      void this.bytes(id)
        .then(async (b) => {
          if (!b) return;
          const face = new FontFace(family, b, { weight: BUNDLED.find((f) => f.id === id)?.weight ? '200 900' : 'normal' });
          await face.load();
          document.fonts.add(face);
        })
        .catch(() => undefined);
    }
    return family;
  }

  /** CSS for words shown in a font, in the weight that is built. */
  previewStyle(id: string): { fontFamily: string; fontWeight: number } {
    return { fontFamily: `${this.previewFamily(id)}, sans-serif`, fontWeight: BUNDLED.find((f) => f.id === id)?.weight ?? 400 };
  }

  private async bytes(id: string): Promise<ArrayBuffer | null> {
    const c = this.cache.get(id);
    if (c) return c.slice(0);
    const got = await this.fetchBytes(id);
    if (got) this.cache.set(id, got.slice(0));
    return got;
  }

  private async fetchBytes(id: string): Promise<ArrayBuffer | null> {
    const b = BUNDLED.find((f) => f.id === id);
    if (b) {
      const r = await fetch(b.url);
      if (!r.ok) throw new Error(`Could not load ${b.name} (${r.status})`);
      return r.arrayBuffer();
    }
    const u = await this.library.get(id).catch(() => undefined);
    return u ? u.bytes.slice(0) : null;
  }

  /** Load a font into the worker. Rejects with a message when the font is not on this computer. */
  ensure(id: string): Promise<FontReport> {
    let p = this.loading.get(id);
    if (!p) {
      p = (async () => {
        const b = await this.bytes(id);
        if (!b) throw new Error('This font is not installed in this browser. Import the font file, or choose another font; the stored letter outlines are kept until you change the text.');
        return (await this.api()).addFont(id, Comlink.transfer(b, [b]), BUNDLED.find((f) => f.id === id)?.weight);
      })();
      this.loading.set(id, p);
      p.catch(() => this.loading.delete(id));
    }
    return p;
  }

  /** Validate and store a user font (TTF/OTF). The id is the file's SHA-256, so re-importing is harmless. */
  async import(file: File): Promise<{ entry: FontEntry; report: FontReport }> {
    if (file.size > textDefaults.limits.maxFontBytes) throw new Error(`Font files are limited to ${Math.round(textDefaults.limits.maxFontBytes / 1e6)} MB`);
    const bytes = await file.arrayBuffer();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (x) => x.toString(16).padStart(2, '0')).join('');
    const id = `user:${hash}`;
    const copy = bytes.slice(0);
    this.importing++;
    const report = await (await this.api()).addFont(id, Comlink.transfer(copy, [copy])).finally(() => this.importing--);
    this.loading.set(id, Promise.resolve(report));
    this.cache.set(id, bytes.slice(0));
    const { family, style, license } = report.info;
    await this.library.put({ id, family: family || file.name, style: style || '', fileName: file.name, license: license ?? '', bytes, addedAt: new Date().toISOString() });
    const name = style && style !== 'Regular' ? `${family} ${style}` : family || file.name;
    return { entry: { id, name, source: 'user', license: license || 'No license text in the file', fileName: file.name }, report };
  }

  async remove(id: string): Promise<void> {
    if (!id.startsWith('user:')) throw new Error('Bundled fonts cannot be removed');
    await this.library.remove(id);
    this.cache.delete(id);
  }

  /**
   * Outlines for text settings, in two stages: the shaped letters at once ('layout', tens of
   * milliseconds), then with thin strokes thickened ('final', seconds for script fonts). A newer
   * request supersedes an older one; a superseded thickening is stopped by restarting the worker.
   */
  generate(fontId: string, s: TextSettings, onResult: (r: TextArtwork & { ms: number; stage: 'layout' | 'final' }) => void, onError: (e: unknown) => void): void {
    const gen = ++this.seq;
    if (this.busyFinal && this.importing === 0) this.restart();
    void (async () => {
      try {
        await this.ensure(fontId);
        if (gen !== this.seq) return;
        const a = await (await this.api()).artwork(fontId, s, 'layout');
        if (gen !== this.seq) return;
        if (!a.regions.length) return onResult({ ...a, stage: 'final' });
        onResult({ ...a, stage: 'layout' });
        this.busyFinal = true;
        const f = await (await this.api()).artwork(fontId, s, 'final').finally(() => {
          if (gen === this.seq) this.busyFinal = false;
        });
        if (gen === this.seq) onResult({ ...f, stage: 'final' });
      } catch (e) {
        if (gen === this.seq) onError(e);
      }
    })();
  }

  /**
   * Finished outlines for one text, in turn with other requests (a list of names). Never supersedes the live preview.
   * 'layout': without the look for thin strokes. The outlines are the same where the text does not ask for thicker ones.
   */
  async outlines(fontId: string, s: TextSettings, stage: 'layout' | 'final' = 'final'): Promise<TextArtwork> {
    await this.ensure(fontId);
    return (await this.api()).artwork(fontId, s, stage);
  }

  /** Ends the worker of a service of one's own, in the middle of its work too. What was asked of it is never answered. */
  dispose(): void {
    this.worker.terminate();
  }

  /** Stop whatever the worker is doing (fonts are reloaded on demand from the cache). */
  private restart(): void {
    this.worker.terminate();
    this.spawn();
    this.loading.clear();
    this.busyFinal = false;
  }
}

let service: FontService | null = null;
export const fonts = (): FontService => (service ??= new FontService());
