import AxeBuilder from './axe';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { ribbonTool } from './ribbon';
import { strFromU8, unzipSync } from 'fflate';

type Studio = {
  docStore: unknown;
  commands: Record<string, (...args: unknown[]) => string>;
  actions: { setSelection(ids: string[]): void };
  kernel: { whenIdle(): Promise<boolean> };
};

for (const shape of ['Cone', 'Bracket', 'Hook']) {
  test(shape + ' offers all three ways up and saves Tree supports', async ({ page }, info) => {
    await page.goto('/');
    await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
    await page.evaluate(async name => {
      const cs = (window as unknown as { __charmStudio: Studio }).__charmStudio;
      const outer = name === 'Bracket'
        ? [[0,0],[30,0],[30,5],[5,5],[5,35],[0,35]]
        : [[0,0],[25,0],[25,13],[20,13],[20,5],[5,5],[5,35],[0,35]];
      const mirror = [false, false, false];
      const id = name === 'Cone'
        ? cs.commands.addPrimitive!(cs.docStore, 'cone', {
          params: { bottomDiameter: 44, topDiameter: 0, height: 15 },
          transform: { position: [0,0,15], rotation: [180,0,0], mirror },
        })
        : cs.commands.addProfile!(cs.docStore, {
          name, regions: [{ outer, holes: [] }], height: 6,
          transform: { position: [0,0,0], rotation: [90,0,0], mirror },
        });
      cs.actions.setSelection([id]);
      await cs.kernel.whenIdle();
    }, shape);
    await ribbonTool(page, 'arrange', 'rb-way-up');
    const panel = page.getByRole('dialog', { name: 'Get ready to print' });
    const pick = panel.getByTestId('way-pick-0');
    await panel.getByLabel('Supports in the 3MF').selectOption('tree');
    for (const mode of ['No support', 'Strongest', 'Least support']) {
      await panel.getByRole('button', { name: mode, exact: true }).click();
      if (mode === 'Strongest') {
        await panel.getByLabel('How is it used?').selectOption(shape === 'Cone' ? 'Stands on it' : shape);
        await expect(pick).toContainText('to layers');
      }
      await expect(pick).toContainText('on plate');
      await expect(pick.locator('img')).toHaveJSProperty('complete', true);
      if (mode !== 'No support') await expect(panel.getByTestId('way-pick-2')).toBeVisible();
      if (shape === 'Cone' && mode === 'Strongest') {
        const scan = await new AxeBuilder({ page }).include('dialog').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect(scan.violations.map(v => v.id)).toEqual([]);
      }
      console.log(shape, mode, await pick.innerText());
    }
    await pick.click();
    await page.getByTestId('export-menu').click();
    await page.getByTestId('export-bambu').click();
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-3mf').click()]);
    await file.saveAs(info.outputPath(shape + '.3mf'));
    const zip = unzipSync(readFileSync(await file.path()));
    const xml = strFromU8(zip['Metadata/model_settings.config']!);
    expect(xml).toContain('key="enable_support" value="1"');
    expect(xml).toContain('key="support_type" value="tree(auto)"');
    expect(xml).toContain('key="support_threshold_angle" value="40"');
  });
}
