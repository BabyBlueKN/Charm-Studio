import { expect, it } from 'vitest';
import { FIRST_LABEL } from '../../packages/bambu3mf/src/labels';
import { matchParts, plateFacts, toolValue } from './cookieFacts';

const read = (commands: string) => plateFacts(`; EXECUTABLE_BLOCK_START
; Z_HEIGHT: 0.2
; FEATURE: Outer wall
${commands}`).parts;

it('records only the printing tool even when the idle tool heats first', () => {
  const parts = read(`T0
M109 S200
M104 T1 S245
; OBJECT_ID: 1
G1 X10 E1
T1
; OBJECT_ID: 2
G1 X20 E1
M109 S215 T0
G1 X30 E1
T0
; OBJECT_ID: 3
G1 X40 E1`);
  expect(parts.map((p) => [...p.nozzleC])).toEqual([[200], [245], [215]]);
});

it('does not inherit a temperature when a newly selected tool has none', () => {
  expect([...read('M104 S210\nT1\n; OBJECT_ID: 1\nG1 X10 E1')[0]!.nozzleC]).toEqual([0]);
});

const roots = ['a', 'b'];
const instance = (id: number, label: number) =>
  `<model_instance><metadata key="object_id" value="${id}"/><metadata key="identify_id" value="${label}"/></model_instance>`;
const objects = [2, 4].map((id) => `<object id="${id}"><metadata key="name" value="Part"/><metadata key="test" value="${id}"/><part id="1"/></object>`).join('');
const model = objects + instance(2, FIRST_LABEL) + instance(4, FIRST_LABEL + 1);
const parts = read(`; start printing object, unique label id: ${FIRST_LABEL + 1}
G1 X10 Y10 E1
G1 X0 Y0 E1
; stop printing object
; start printing object, unique label id: ${FIRST_LABEL}
G1 X10 Y10 E1
G1 X0 Y0 E1`);

it('matches equal sizes and names in reverse printing order by file label', () => {
  const reordered = model.replace(objects, objects.match(/<object .*?<\/object>/g)!.reverse().join(''));
  const matches = matchParts(parts, roots, reordered, model);
  expect([...matches.values()].map((m) => m.id)).toEqual(['b', 'a']);
  expect(matches.get(parts[0]!)?.settings).toContain('key="test" value="4"');
});

it('keeps a targeted preheat for the next tool without changing the current tool', () => {
  const [part] = read('M104 S200\nM104 T1 S235 ; pre heating\n; OBJECT_ID: 1\nG1 X10 E1\nT1\nG1 X20 E1');
  expect([...part!.tools.get(0)!.nozzleC]).toEqual([200]);
  expect([...part!.tools.get(1)!.nozzleC]).toEqual([235]);
});

it('rejects absent, duplicate or reused labels instead of guessing', () => {
  expect(() => matchParts(parts, roots, model, objects)).toThrow(/identity/);
  expect(() => matchParts(parts, roots, model, model + instance(2, FIRST_LABEL))).toThrow(/identity/);
  expect(() => matchParts([parts[0]!, parts[0]!], roots, model, model)).toThrow(/identity/);
});

it('keeps temperature and volume separate across a tool change within a part', () => {
  const [part] = read('M104 M S210\nM109 T1 S222.5\n; OBJECT_ID: 1\nG1 X10 E1\nT1\nG1 X20 E2\nT0\nG1 X30 E3');
  const a = part!.tools.get(0)!, b = part!.tools.get(1)!;
  expect([...a.nozzleC]).toEqual([210]);
  expect([...b.nozzleC]).toEqual([222.5]);
  expect(a.volumeMm3).toBeCloseTo(2 * b.volumeMm3);
});

it('uses the matching variant and refuses conflicting values without identification', () => {
  const settings = { filament_self_index: ['1', '1'], filament_extruder_variant: ['A', 'B'], value: ['200', '215'] };
  expect(toolValue(settings, 'value', 0, 'B')).toBe('215');
  expect(toolValue(settings, 'value', 0)).toBeUndefined();
  expect(toolValue(settings, 'value', 1)).toBeUndefined();
});

it('follows labels after Studio renumbers the objects and rejects an unknown G-code label', () => {
  const sliced = objects + instance(4, FIRST_LABEL) + instance(2, FIRST_LABEL + 1);
  expect(matchParts(parts, roots, model, sliced).get(parts[0]!)?.settings).toContain('key="test" value="2"');
  expect(() => matchParts([{ ...parts[0]!, id: '42' }, parts[1]!], roots, model, sliced)).toThrow(/identity/);
});
