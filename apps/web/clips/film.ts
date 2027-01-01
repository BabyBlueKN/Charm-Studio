/**
 * Films the real app picture by picture. The page's clock is ours: it goes on by one picture at a time, so a clip is smooth however slow the
 * computer is, and what is worked out in between takes no time in it. The pointer is drawn in afterwards, as a screenshot has none.
 */
import type { Locator, Page } from '@playwright/test';
import { mp4, type Coded, type Colours } from './mp4';

/** Size of a clip and pictures in a second. */
export const SIZE = [480, 300] as const, PER_SECOND = 15;
const STEP = 1000 / PER_SECOND;
/** A little over one frame of the page's clock, ms. */
const FRAME = 17;
type Spot = readonly [number, number];
/** `round`: of its corners, as a share of its height. */
interface Pressed { picture: string; down: boolean; round: number }
interface Shot { picture: string; at: Spot | null; /** How far the ring of a press has come, 0 to 1. */ ring: number | null; button: Pressed | null; ms: number }
interface Area { x: number; y: number; width: number; height: number }

export class Film {
  readonly shots: Shot[] = [];
  /** The picture that stands for the clip where nothing may move. */
  private poster: number | null = null;
  private button: Pressed | null = null;
  private ring: number | null = null;
  private at: Spot | null = null;
  constructor(readonly page: Page, private readonly area: Area) {}

  /** The clock of the page stands still from here on. */
  static async start(page: Page, area: Area): Promise<Film> {
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 100);
    return new Film(page, area);
  }
  /** Where a share of the picture is on the page. */
  private on = ([x, y]: Spot): Spot => [this.area.x + x * this.area.width, this.area.y + y * this.area.height];

  /** The share of the picture that a place on the page is. */
  share = ([x, y]: Spot): Spot => [(x - this.area.x) / this.area.width, (y - this.area.y) / this.area.height];

  async shoot(ms = STEP): Promise<void> {
    await this.page.clock.runFor(Math.max(1, Math.round(ms) - FRAME));
    // What a worker answers comes in its own time. The app draws again at its next frame, also after a small picture for the list of models, which is taken from another side.
    await this.page.waitForTimeout(20);
    await this.page.clock.runFor(FRAME);
    const picture = await this.page.screenshot({ type: 'jpeg', quality: 95, clip: this.area });
    this.shots.push({ picture: picture.toString('base64'), at: this.at, ring: this.ring, button: this.button && { ...this.button }, ms });
  }
  /** Films on for a while, with what moves by itself. */
  async run(ms: number): Promise<void> { for (let left = ms; left > 0; left -= STEP) await this.shoot(); }
  /** One picture that stays: nothing moves in it. */
  async hold(ms: number): Promise<void> { await this.shoot(); this.shots.at(-1)!.ms += ms; }
  still(): void { this.poster = this.shots.length - 1; }

  /** The pointer goes there, faster in the middle, as a hand does. The first time it comes in from the edge. */
  async to(spot: Spot, ms = 600): Promise<void> {
    const from = this.at ?? [1.02, 0.9], n = Math.max(1, Math.round(ms / STEP));
    for (let i = 1; i <= n; i++) {
      const t = i / n, k = t * t * (3 - 2 * t);
      this.at = [from[0] + k * (spot[0] - from[0]), from[1] + k * (spot[1] - from[1])];
      if (!this.button) await this.page.mouse.move(...this.on(this.at));
      await this.shoot();
    }
  }
  private async press(act: () => Promise<void>): Promise<void> {
    this.ring = 0;
    await act();
    for (this.ring = 0.15; this.ring < 1; this.ring += 0.2) await this.shoot();
    this.ring = null;
  }
  /** `done`: what comes of it is waited for, and is seen at once. */
  async click(spot: Spot, ms?: number, done?: () => Promise<boolean>): Promise<void> {
    await this.to(spot, ms);
    await this.press(async () => {
      await this.page.mouse.click(...this.on(spot));
      if (!done) return;
      await this.page.waitForTimeout(300);
      await this.until(done);
      await this.page.clock.runFor(400);
    });
  }
  async drag(spots: readonly Spot[], ms = 700): Promise<void> {
    await this.to(spots[0]!);
    await this.page.mouse.down();
    for (const s of spots.slice(1)) await this.to(s, ms / (spots.length - 1));
    await this.page.mouse.up();
  }
  /** Goes out of the picture. */
  async leave(): Promise<void> { await this.to([1.05, 0.95], 400); this.at = null; }

  /** A button of the panel is pressed, which is beside the picture: it is shown in its corner for that long, as it looks in the app. */
  async pressButton(which: string | Locator): Promise<void> {
    const own = typeof which === 'string' ? this.page.getByTestId(which) : which, was = await own.getAttribute('style');
    // As wide as its words, so that they can be read, and in the picture also when it lies over the model.
    await own.evaluate((e) => { for (const [k, v] of [['visibility', 'visible'], ['width', 'max-content'], ['min-width', '0'], ['flex', 'none'], ['justify-self', 'start'], ['align-self', 'start']] as const) (e as HTMLElement).style.setProperty(k, v, 'important'); });
    const b = (await own.boundingBox())!, wide = Math.min(OVER, (HIGH * b.width) / b.height);
    this.button = { picture: (await own.screenshot({ type: 'png' })).toString('base64'), down: false, round: Math.min(0.5, (await own.evaluate((e) => parseFloat(getComputedStyle(e).borderRadius) || 0)) / b.height) };
    await own.evaluate((e, was) => { if (was === null) e.removeAttribute('style'); else e.setAttribute('style', was); }, was);
    // Beside the words, not on them.
    await this.to([BUTTON[0] + (0.38 * wide) / SIZE[0], BUTTON[1] + 0.03], 500);
    this.button.down = true;
    await this.press(() => own.dispatchEvent('click'));
    this.button = null;
    this.at = null;
  }
  /** A slider of the panel is drawn along, shown in the corner like a button: `whole` is all that is shown of it. */
  async slide(testId: string, whole: string, from: number, to: number, ms: number): Promise<void> {
    const own = this.page.getByTestId(testId), all = this.page.locator(whole), most = Number(await own.getAttribute('max')), n = Math.round(ms / STEP);
    const set = async (share: number): Promise<void> => {
      await own.fill(String(Math.round(share * most)));
      const b = (await all.boundingBox())!, s = (await own.boundingBox())!, wide = OVER / SIZE[0], high = (wide * b.height * SIZE[0]) / (b.width * SIZE[1]);
      this.button = { picture: (await all.screenshot({ type: 'png' })).toString('base64'), down: false, round: 0.15 };
      this.at = [BUTTON[0] + wide * ((s.x - b.x + 8 + share * (s.width - 16)) / b.width - 0.5), BUTTON[1] + high * ((s.y - b.y + s.height / 2) / b.height - 0.5)];
    };
    for (let i = 0; i <= n; i++) { const t = i / n; await set(from + t * t * (3 - 2 * t) * (to - from)); await this.shoot(); }
    await this.hold(300);
    this.button = null;
  }
  /** What takes its time is not filmed: the clock goes on only so that the app does. */
  async until(done: () => Promise<boolean>, most = 90_000): Promise<void> {
    for (const start = Date.now(); !(await done());) {
      if (Date.now() - start > most) throw new Error(`Waited ${most / 1000} s for: ${done}`);
      await this.page.waitForTimeout(30);
      await this.page.clock.runFor(30);
    }
  }
  seen = (testId: string) => async (): Promise<boolean> => this.page.getByTestId(testId).isVisible();

  /** Made into a file by the browser itself, on a page of its own. */
  async develop(): Promise<{ clip: Uint8Array; still: Uint8Array; seconds: number }> {
    const page = await this.page.context().newPage();
    try {
      await page.route('**/clip-maker', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
      await page.goto('/clip-maker');
      const made = await page.evaluate(develop, { shots: this.shots, poster: this.poster ?? this.shots.length - 1, size: [...SIZE] as [number, number], corner: [...BUTTON] as [number, number], most: OVER, tall: HIGH });
      const bytes = (s: string): Uint8Array => new Uint8Array(Buffer.from(s, 'base64')), frames: Coded[] = made.frames.map((f) => ({ ...f, data: bytes(f.data) }));
      return { clip: mp4({ width: SIZE[0], height: SIZE[1], setup: bytes(made.setup), colours: made.colours, frames }), still: bytes(made.still), seconds: frames.reduce((s, f) => s + f.ms, 0) / 1000 };
    } finally { await page.close(); }
  }
}
/** The middle of a pressed button, as shares of the picture. */
const BUTTON: Spot = [0.76, 0.88];
/** The most it is wide, in points of the clip. */
const OVER = 210;
/** How high it is, in points of the clip. */
const HIGH = 44;

/** Runs in the browser. */
async function develop({ shots, poster, size: [w, h], corner, most, tall }: { shots: Shot[]; poster: number; size: [number, number]; corner: [number, number]; most: number; tall: number }) {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true })!, load = async (s: string, kind: string) => createImageBitmap(await (await fetch(`data:image/${kind};base64,${s}`)).blob());
  const base = async (b: Blob | Uint8Array<ArrayBuffer>): Promise<string> => { const all = new Uint8Array(b instanceof Blob ? await b.arrayBuffer() : b); let s = ''; for (const x of all) s += String.fromCharCode(x); return btoa(s); };
  const HAND = new Path2D('M0 0v14l3.6-3.2 2.4 5.6 2.6-1.1-2.4-5.5h4.9z');
  const frames: { data: string; key: boolean; ms: number }[] = [], waiting: Promise<void>[] = [];
  let setup = '', colours: Colours = { primaries: 1, transfer: 1, matrix: 1, full: false }, still = '', wrong: DOMException | null = null, last = -1;
  const coder = new VideoEncoder({
    error: (e) => { wrong = e; },
    output: (chunk, about) => {
      if (chunk.timestamp < last) wrong = new DOMException('The pictures came out of order');
      last = chunk.timestamp;
      const own = about?.decoderConfig, data = new Uint8Array(chunk.byteLength), i = frames.length;
      chunk.copyTo(data);
      if (own?.description) waiting.push(base(new Uint8Array(own.description as ArrayBuffer)).then((s) => { setup = s; }));
      if (own?.colorSpace) { const s = own.colorSpace, bt601 = s.matrix === 'smpte170m'; colours = { primaries: s.primaries === 'smpte170m' ? 6 : 1, transfer: s.transfer === 'iec61966-2-1' ? 13 : bt601 && s.transfer === 'smpte170m' ? 6 : 1, matrix: bt601 ? 6 : 1, full: !!s.fullRange }; }
      frames.push({ data: '', key: chunk.type === 'key', ms: shots[i]!.ms });
      waiting.push(base(data).then((s) => { frames[i]!.data = s; }));
    },
  });
  // An even look for the fewest bytes where the computer can do that, else so many bytes in a second.
  const plain = { codec: 'avc1.64001e', width: w, height: h, framerate: 15, latencyMode: 'realtime', avc: { format: 'avc' } } as const, even = { ...plain, bitrateMode: 'quantizer' } as const, isEven = !!(await VideoEncoder.isConfigSupported(even)).supported;
  coder.configure(isEven ? even : { ...plain, bitrateMode: 'variable', bitrate: 500_000 });
  let time = 0;
  for (const [i, s] of shots.entries()) {
    const picture = await load(s.picture, 'jpeg');
    g.imageSmoothingQuality = 'high';
    g.drawImage(picture, 0, 0, w, h);
    picture.close();
    if (s.button) {
      // Larger than in the app beside the model, so that it can be read in a small clip.
      const b = await load(s.button.picture, 'png'), wide = Math.min(most, (tall * b.width) / b.height), high2 = (wide * b.height) / b.width, [x, y] = [corner[0] * w - wide / 2, corner[1] * h - high2 / 2 + (s.button.down ? 1.5 : 0)];
      g.save();
      g.shadowColor = 'rgb(0 0 0 / 0.35)'; g.shadowBlur = 10; g.shadowOffsetY = 2;
      g.beginPath(); g.roundRect(x, y, wide, high2, s.button.round * high2); g.fill();
      g.shadowColor = 'transparent'; g.clip();
      g.drawImage(b, x, y, wide, high2);
      g.restore();
    }
    if (s.at) {
      const [x, y] = [s.at[0] * w, s.at[1] * h];
      if (s.ring !== null) { g.beginPath(); g.arc(x, y, 5 + 17 * s.ring, 0, 7); g.lineWidth = 3; g.strokeStyle = `rgb(255 59 107 / ${1 - s.ring})`; g.stroke(); }
      g.save();
      g.translate(x, y); g.scale(1.7, 1.7);
      g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 1.1; g.lineJoin = 'round';
      g.fill(HAND); g.stroke(HAND);
      g.restore();
    }
    if (i === poster) still = await base(await c.convertToBlob({ type: 'image/webp', quality: 0.82 }));
    const frame = new VideoFrame(c, { timestamp: 1000 * time, duration: 1000 * s.ms });
    coder.encode(frame, { keyFrame: i === 0, ...(isEven && { avc: { quantizer: 25 } }) } as VideoEncoderEncodeOptions);
    if (wrong) throw wrong;
    frame.close();
    time += s.ms;
  }
  await coder.flush();
  await Promise.all(waiting);
  if (wrong) throw wrong;
  return { frames, setup, colours, still };
}
