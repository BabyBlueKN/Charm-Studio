import { expect, it } from 'vitest';
import { slicedBy } from './slicedBy';

const plate = (version: string) => `; HEADER_BLOCK_START\n; BambuStudio ${version}\n; total layer number: 3\n; HEADER_BLOCK_END\n`;

it('takes the version from the G-code, not the one that the file was made for', () => {
  const info = '<header_item key="X-BBL-Client-Version" value="02.09.02.65"/>';
  expect(slicedBy({ 'Metadata/slice_info.config': info, 'Metadata/plate_1.gcode': plate('02.10.00.50'), 'Metadata/plate_2.gcode': plate('02.10.00.50') })).toEqual({ version: '02.10.00.50' });
});

it('says so when that cannot be told', () => {
  expect(slicedBy({ 'Metadata/slice_info.config': '' })).toMatchObject({ problem: expect.stringContaining('no G-code') });
  expect(slicedBy({ 'Metadata/plate_1.gcode': plate('02.10.00.50'), 'Metadata/plate_2.gcode': 'G28\n' })).toEqual({ problem: 'no version in Metadata/plate_2.gcode' });
  expect(slicedBy({ 'Metadata/plate_1.gcode': plate('02.10.00.50'), 'Metadata/plate_2.gcode': plate('02.09.02.65') })).toMatchObject({ problem: expect.stringContaining('02.10.00.50, 02.09.02.65') });
});
