import { expect, test } from 'vitest';
import { isStepFile, readStepText, stepString } from '../src/step';

const file = (data: string) => `ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n${data}\nENDSEC;\nEND-ISO-10303-21;\n`;
const product = (at: number, name: string, rep: number) => `
#${at}=PRODUCT('id ${at}','${name}','',(#1));
#${at + 1}=PRODUCT_DEFINITION_FORMATION_WITH_SPECIFIED_SOURCE('','',#${at},.NOT_KNOWN.);
#${at + 2}=PRODUCT_DEFINITION('design','',#${at + 1},#2);
#${at + 3}=PRODUCT_DEFINITION_SHAPE('','',#${at + 2});
#${at + 4}=SHAPE_DEFINITION_REPRESENTATION(#${at + 3},#${rep});`;

test('names a solid after its product, also through a related representation', () => {
  const { names } = readStepText(file(`${product(10, 'Lid', 20)}${product(30, "Hinge; #41 = PRODUCT(''x'')", 40)}
#20=SHAPE_REPRESENTATION('',(#3),#9);
#21=SHAPE_REPRESENTATION_RELATIONSHIP('','',#20,#22);
#22=ADVANCED_BREP_SHAPE_REPRESENTATION('',(#3,#23),#9);
/* #23=MANIFOLD_SOLID_BREP('commented out',#24); */
#23 = MANIFOLD_SOLID_BREP('NONE',#24);
#40=ADVANCED_BREP_SHAPE_REPRESENTATION('',(#41,#42),#9);
#41=MANIFOLD_SOLID_BREP('Left',#43);
#42=BREP_WITH_VOIDS('',#44,(#45));`));
  // One solid in a product has the product's name; one of several has its own where there is one.
  expect([...names]).toEqual([[23, 'Lid'], [41, 'Left'], [42, "Hinge; #41 = PRODUCT('x')"]]);
});

test('reads letters written as codes', () => {
  expect(stepString("B\\X2\\00FC\\X0\\chse \\X\\E9 \\S\\d ''a'' C:\\\\x")).toBe("Büchse é ä 'a' C:\\x");
  expect(stepString('\\X4\\0001F600\\X0\\')).toBe('😀');
});

test('says the unit of the shapes, not one that is only mentioned', () => {
  const unit = (text: string) => readStepText(file(text)).unit;
  const context = '#5=( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNIT_ASSIGNED_CONTEXT((#6,#7)) REPRESENTATION_CONTEXT(\'\',\'\') );\n#7=( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) );\n';
  expect(unit(context + '#6=( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.CENTI.,.METRE.) );')).toBe('centimetres');
  expect(unit(context + '#6=(NAMED_UNIT(*)LENGTH_UNIT()SI_UNIT($,.METRE.));')).toBe('metres');
  // An inch is defined by a millimetre, which is a unit in the file too.
  expect(unit(context + "#6=( CONVERSION_BASED_UNIT('INCH',#8) LENGTH_UNIT() NAMED_UNIT(#9) );\n#10=( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) );")).toBe('inches');
  expect(unit(context + `#6=( CONVERSION_BASED_UNIT('${'CUBIT'.repeat(20)}',#8) LENGTH_UNIT() NAMED_UNIT(#9) );`)).toHaveLength(40);
  expect(unit('#6=( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.CENTI.,.METRE.) );')).toBeNull();
});

test('knows a file that only points to others, and STEP file names', () => {
  expect(readStepText(file("#1=DOCUMENT_FILE('lid.stp','',$,#2,'',$);")).elsewhere).toBe(true);
  expect(readStepText(file("#1=DOCUMENT_FILE('lid.stp','',$,#2,'',$);\n#3=MANIFOLD_SOLID_BREP('',#4);")).elsewhere).toBe(false);
  expect(['a.STP', 'a.step', 'a.stl', 'step'].map(isStepFile)).toEqual([true, true, false, false]);
});
