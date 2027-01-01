/**
 * The way from a file to a print as somebody goes it who has never seen the app (docs/design/ONE_3D_EDITOR.md): everything is found by the words on the
 * screen, never by the names the other tests use. The presses are counted: a way that gets longer than it was is no better way. SHOTS=<folder> saves pictures.
 */
import { expect, test, type Page } from '@playwright/test';
import { bear } from '../clips/figure';
import AxeBuilder from './axe';

/** Presses for each job, from the end of the one before it, as they were counted before the one layout (2026-12-29). Typing is not counted. The line: the shortest way that held, two dots in front and two behind. */
const BEFORE = { 'open a 3D file': 2, 'make it 90 mm tall': 1, 'fix a wrong color': 3, 'repair it': 1, 'let it split itself': 3, 'leave one part on': 1, 'choose filaments': 2, 'choose a connector': 3, 'hide a part and find it': 2, 'save for the printer': 3, 'cut off along a line': 9 } as const;
type Job = keyof typeof BEFORE;

class Person {
  readonly presses = new Map<Job, number>();
  private job: Job = 'open a 3D file';
  constructor(readonly page: Page, private readonly name: string) {}
  /** What comes next. A picture of where the last job ended. */
  async starts(job: Job): Promise<void> {
    if (process.env.SHOTS) await this.page.screenshot({ path: `${process.env.SHOTS}/words-${this.name}-${this.presses.size}.png` });
    this.job = job;
    this.presses.set(job, 0);
  }
  pressed(job: Job = this.job): void { this.presses.set(job, (this.presses.get(job) ?? 0) + 1); }
  async press(name: string | RegExp, role: 'button' | 'tab' | 'checkbox' | 'radio' = 'button'): Promise<void> {
    await this.page.getByRole(role, { name, exact: true }).first().click({ timeout: 60_000 });
    this.pressed();
  }
  async types(what: string, value: string): Promise<void> {
    const field = this.page.getByRole('textbox', { name: what }).first();
    await field.click({ timeout: 60_000 });
    this.pressed();
    await field.fill(value);
    await field.press('Enter');
  }
  /** Millimetres to the right of the middle and above the floor of the figure's own middle, as in clips/figure.ts. */
  async clicksOnModel(right: number, up: number): Promise<void> {
    const b = (await this.page.getByRole('application', { name: /^The model in 3D/ }).boundingBox())!, mm = 0.004587 * b.height;
    await this.page.mouse.click(b.x + b.width / 2 + right * mm, b.y + 0.5057 * b.height - (up - 6) * mm);
    this.pressed();
  }
  async waits(): Promise<void> {
    await this.page.waitForTimeout(400);
    await expect(this.page.getByRole('progressbar')).toHaveCount(0, { timeout: 120_000 });
  }
}

const errors: string[] = [];
test.beforeEach(({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); });
test.afterEach(() => expect(errors).toEqual([]));

/** The step that is open, and that its panel leads on from it. */
const leadsTo = (page: Page, name: string, timeout = 60_000) => expect(page.getByRole('button', { name: `Next: ${name}`, exact: true })).toBeEnabled({ timeout });

for (const [name, size] of [['computer', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
  const small = name === 'phone';
  const open = async (page: Page): Promise<Person> => {
    await page.setViewportSize(size);
    // On a phone the 3D tools are in the layout for computers, which its page offers.
    if (small) await page.addInitScript(() => localStorage.setItem('charm-studio:computer-layout', 'yes'));
    await page.goto('/');
    const person = new Person(page, name);
    await person.starts('open a 3D file');
    await person.press('3D Imagine', 'tab');
    const chooser = page.waitForEvent('filechooser');
    await person.press('Open a 3D file');
    await (await chooser).setFiles({ name: 'Bear.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(await bear({ edge: 3, fault: 'patch' })) });
    await leadsTo(page, 'Split');
    return person;
  };
  const same = (person: Person): void => {
    // One more on a phone since its list of parts got rows to tap, before this layout. One more to save: a part that may fall over is said first.
    const before = (job: Job): number => BEFORE[job] + ((small && job === 'hide a part and find it') || job === 'save for the printer' ? 1 : 0);
    const said = [...person.presses].map(([job, n]) => `${job}: ${n}, before ${before(job)}`);
    test.info().annotations.push({ type: 'presses', description: said.join('; ') });
    console.log(`${name}: ${said.join('; ')}`);
    for (const [job, n] of person.presses) expect.soft(n, job).toBeLessThanOrEqual(before(job));
  };

  test(`from a file to a print by the words on the screen (${name})`, async ({ page }) => {
    test.setTimeout(600_000);
    const person = await open(page);
    await person.starts('make it 90 mm tall');
    await person.types('Height', '90');
    await expect(page.getByRole('textbox', { name: 'Height' }).first()).toHaveValue('90');
    await leadsTo(page, 'Split');

    await person.starts('repair it');
    await person.press('Do it all for me');
    await expect(page.getByRole('button', { name: 'After', exact: true })).toBeVisible({ timeout: 120_000 });
    await leadsTo(page, 'Split');

    await person.starts('let it split itself');
    await person.press('Next: Split');
    await person.press('Split it for me');
    const cut = page.getByRole('button', { name: 'Cut it', exact: true });
    await expect(cut).toBeEnabled({ timeout: 120_000 });

    await person.starts('leave one part on');
    await person.press('Cut off Left arm', 'checkbox');
    await expect(page.getByRole('checkbox', { name: 'Cut off Left arm' })).not.toBeChecked();
    await cut.click();
    person.pressed('let it split itself');
    // Its own time, whatever the computer has to do beside it.
    await leadsTo(page, 'Paint', 240_000);
    // A phone has the size only at the part that is chosen.
    const part = (its: string) => page.getByRole('button', { name: new RegExp(small ? `^${its}\\b` : `^${its} .*\\d mm`) });
    await expect(part('Head')).toBeVisible();
    await expect(part('Left arm')).toHaveCount(0);

    await person.starts('hide a part and find it');
    // A phone has the buttons of a part only once it is chosen.
    if (small) await person.press(/^Head\b/);
    await person.press('Hide Head');
    await person.press('Show Head');
    await expect(page.getByRole('button', { name: 'Hide Head', exact: true })).toBeVisible();

    await person.starts('choose filaments');
    await person.press('Next: Paint');
    await person.press('Paint with these filaments');
    await leadsTo(page, 'Join');
    // Nothing the way leads over is wrong for somebody who hears the page.
    const { violations } = await new AxeBuilder({ page }).exclude('.view-cube').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);

    await person.starts('choose a connector');
    await person.press('Next: Join');
    const joint = page.getByRole('button', { name: /^(Head and Body|Body and Head)/ });
    await expect(joint).toBeVisible({ timeout: 120_000 });
    await person.press(/^(Head and Body|Body and Head)/);
    await page.getByRole('radiogroup', { name: 'Connector for these two parts' }).getByRole('radio', { name: 'Round pin' }).click({ timeout: 60_000 });
    person.pressed();
    await expect(page.getByRole('radiogroup', { name: 'Connector for these two parts' }).getByRole('radio', { name: 'Round pin' })).toBeChecked();
    await leadsTo(page, 'Print');

    await person.starts('save for the printer');
    await person.press('Next: Print');
    await page.getByRole('combobox', { name: 'Printer' }).first().selectOption({ label: 'Bambu Lab A1' });
    person.pressed();
    // The bear has tiny parts, which get a file of their own.
    await expect(page.getByRole('button', { name: /^Save both files/ })).toBeEnabled({ timeout: 120_000 });
    const file = page.waitForEvent('download', { timeout: 240_000 });
    await person.press(/^Save both files/);
    // Save waits for the checks now, so what they found is said before the file goes out.
    await expect(page.getByRole('alert', { name: 'Before it is saved' })).toContainText('It may fall over', { timeout: 120_000 });
    await person.press('Save anyway');
    expect((await file).suggestedFilename()).toMatch(/\.3mf$/);
    same(person);
  });

  test(`a wrong color, and a part cut off along a line, by the words on the screen (${name})`, async ({ page }) => {
    test.setTimeout(300_000);
    const person = await open(page), from = (side: string) => page.getByRole('button', { name: `Look from the ${side}`, exact: true }).first().click();
    if (!small) await from('front');
    await person.waits();
    await person.starts('fix a wrong color');
    await person.press('Touch up colors');
    await page.waitForTimeout(1500);
    await person.clicksOnModel(7, 6);
    await person.waits();
    await person.press('Done');
    await leadsTo(page, 'Split');

    // The arm, just beside the shirt: two dots in front, two behind. On a phone the six views are not there, so nothing says how to get behind.
    if (!small) {
      await page.getByRole('button', { name: 'Next: Split', exact: true }).click();
      await person.starts('cut off along a line');
      await person.press('Draw around it');
      await from('front');
      await page.waitForTimeout(900);
      await person.clicksOnModel(35.3, 16);
      await person.clicksOnModel(35.3, 7);
      await person.press('Look from the back');
      await page.waitForTimeout(900);
      await person.clicksOnModel(-35.3, 8);
      await person.clicksOnModel(-35.3, 15.1);
      await person.press('Close the line');
      await expect(page.getByRole('button', { name: 'Cut it off', exact: true })).toBeEnabled({ timeout: 60_000 });
      await person.press('Cut it off');
      await expect(page.getByRole('textbox', { name: 'Name of the new part' })).toBeVisible({ timeout: 120_000 });
      await person.press('Finish');
      await leadsTo(page, 'Paint');
    }
    same(person);
  });
}
