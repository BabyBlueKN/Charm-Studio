/** What the file of the support test says of each sample, under the names Bambu Studio knows. */
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { buildFigureProject } from '@charm-studio/bambu3mf';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { letGoDefaults } from '@charm-studio/defaults';
import { LET_GO, letGoPiece, loadEngine } from '@charm-studio/mesh';
import { samplePart } from './samplePart';

describe('the file of the support test', () => {
  // The X2D has a value for each kind of nozzle where the A1 has one.
  it.each(['N2S', 'N6'])('%s: each sample is held in its own way', async (printerId) => {
    const matte = catalog.filaments.find((f) => f.name === 'Bambu PLA Matte')!, samples = letGoPiece(await loadEngine(), letGoDefaults);
    const r = buildFigureProject({ title: 'Support test', catalog, presets, printerId, filaments: [slotFor(matte, matte.colours[0]!)], own: { layer_height: String(letGoDefaults.layerMm) }, parts: samples.map(samplePart) });
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    expect(r.plates).toHaveLength(1);
    const files = unzipSync(r.bytes), text = (n: string): string => strFromU8(files[n]!), usual = (JSON.parse(text('Metadata/project_settings.config')) as Record<string, string | string[]>).bridge_speed!;
    const objects = new Map(text('Metadata/model_settings.config').split('<object ').slice(1).map((o) => [/key="name" value="([^"]*)"/.exec(o)![1]!, o]));
    LET_GO.forEach(({ way }, i) => {
      const o = objects.get(`Sample ${i + 1}`)!, own = (k: string): string | undefined => new RegExp(`key="${k}" value="([^"]*)"`).exec(o)?.[1], slow = way === 'bridge' || way === 'free';
      expect(own('enable_support'), way).toBe(way === 'tree' ? undefined : '0');
      expect(own('bridge_flow'), way).toBe(slow ? '1.5' : undefined);
      expect(own('bridge_speed')?.split(','), way).toEqual(slow ? [usual].flat().map(() => '10') : undefined);
      expect(own('ironing_type'), way).toBe(way === 'lid' ? 'top' : undefined);
      expect(o.split('<part ').length - 1, way).toBe(['tree', 'free', 'usual'].includes(way) ? 1 : 2);
    });
  });
});
