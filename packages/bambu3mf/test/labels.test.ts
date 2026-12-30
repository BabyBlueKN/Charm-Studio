import { describe, expect, it } from 'vitest';
import { labelsOf, readLabels } from '../src/labels';

const settings = (objects: string, instances: string): string => `<config>\n${objects}<plate>\n${instances}</plate>\n</config>\n`;
const object = (id: number, name: string, parts: string[] = []): string => `<object id="${id}"><metadata key="name" value="${name}"/>${parts.map((n) => `<part id="1" subtype="normal_part"><metadata key="name" value="${n}"/></part>`).join('')}</object>\n`;
const instance = (objectId: number, label: number): string => `<model_instance><metadata key="object_id" value="${objectId}"/><metadata key="instance_id" value="0"/><metadata key="identify_id" value="${label}"/></model_instance>\n`;

describe('the names a label in the file goes by', () => {
  it('one name for each object, found by its label', () => {
    expect(readLabels(settings(object(2, 'Mouth') + object(4, 'Skirt'), instance(2, 1001) + instance(4, 1002)))).toEqual(new Map([[1001, ['Mouth']], [1002, ['Skirt']]]));
  });
  it('the names of its parts too, once each, for a part that is joined to it', () => {
    expect(readLabels(settings(object(2, 'Dress', ['Dress', 'Pocket', 'Pocket']), instance(2, 1005)))).toEqual(new Map([[1005, ['Dress', 'Pocket']]]));
  });
  it('a name with & in it, as it was typed', () => {
    expect(readLabels(settings(object(2, 'Salt &amp; Pepper'), instance(2, 1003))).get(1003)).toEqual(['Salt & Pepper']);
  });
  it('whatever the order of what is said in a tag, and with a number that is no sign', () => {
    const said = `<config><object extruder="1" id="2"><metadata value="Caf&#233; &#x1F600;" key="name"/><part subtype='normal_part' id='1'><metadata value='Ear &#x110000;' key='name'/></part></object><plate><model_instance><metadata value="2" key="object_id"/><metadata value="1004" key="identify_id"/></model_instance></plate></config>`;
    expect(readLabels(said)).toEqual(new Map([[1004, ['Café 😀', 'Ear &#x110000;']]]));
  });
  it('an object that is not on a plate has no label', () => {
    expect(readLabels(settings(object(2, 'Mouth'), ''))).toEqual(new Map());
  });
  it('nothing, rather than an error, for a file that cannot be read', () => {
    expect(labelsOf(new Uint8Array([1, 2, 3]))).toEqual(new Map());
  });
});
