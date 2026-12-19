import { expect, it } from 'vitest';
import { COOKIE_SHAPES } from '@charm-studio/contours';
import { chatTurn } from '../../chatServer';
import { COOKIE_SHAPE_IDS, parseCookie } from './cookieContract';
import { DESIGN_SHAPES } from './designContract';

it('lists the same shapes as the cutter page and the design edits', () => {
  expect([...COOKIE_SHAPE_IDS]).toEqual(COOKIE_SHAPES.map((s) => s.id));
  expect([...COOKIE_SHAPE_IDS]).toEqual([...DESIGN_SHAPES]);
});

it('accepts a shape, a name or words on a shape, and refuses anything else', () => {
  expect(parseCookie({ shape: 'heart', text: null, sizeMm: null })).toEqual({ shape: 'heart', text: null, sizeMm: null });
  expect(parseCookie({ shape: 'heart', text: ' Emma ', sizeMm: 80 })).toEqual({ shape: 'heart', text: 'Emma', sizeMm: 80 });
  expect(parseCookie({ shape: null, text: 'Mia', sizeMm: 50 })).toEqual({ shape: null, text: 'Mia', sizeMm: 50 });
  for (const bad of [null, [], { shape: null, text: null, sizeMm: null }, { shape: 'skull', text: null, sizeMm: null },
    { shape: 'star', text: null, sizeMm: 10 }, { shape: 'star', text: null, sizeMm: 400 }, { shape: 'star', text: '', sizeMm: null },
    { shape: 'star', text: 'x'.repeat(25), sizeMm: null }, { shape: 'star', text: null, sizeMm: null, extra: 1 }])
    expect(() => parseCookie(bad)).toThrow();
});

it('offers make_cookie, edit_model and design edits only when the browser asks for them', async () => {
  const signal = new AbortController().signal;
  const seen: string[][] = [];
  const run = (reply: object) => async (_: unknown, prompt?: string) => {
    if (prompt === undefined) return '{"loggedIn":true,"authMethod":"claude.ai"}';
    seen.push(JSON.parse(prompt.split('\n')[2]!).tools.map((t: { name: string }) => t.name));
    return JSON.stringify(reply);
  };
  const cookie = { reply: 'ok', tool: 'make_cookie', args: { shape: 'heart', text: 'Emma', sizeMm: 65 } };
  await expect(chatTurn({ message: 'a heart', agent: 'Claude', create: true }, run(cookie), signal)).resolves.toMatchObject({ tool: 'make_cookie' });
  await expect(chatTurn({ message: 'a heart', agent: 'Claude' }, run(cookie), signal)).rejects.toThrow();
  await expect(chatTurn({ message: 'a heart', agent: 'Claude', create: true }, run({ ...cookie, args: { shape: 'skull', text: null, sizeMm: null } }), signal)).rejects.toThrow();
  await chatTurn({ message: 'add a star', agent: 'Claude', kind: 'cutter', design: true }, run({ reply: 'ok' }), signal);
  await chatTurn({ message: 'add a star', agent: 'Claude', split: true, create: true, design: true }, run({ reply: 'ok' }), signal);
  const model = { reply: 'ok', tool: 'edit_model', args: { operations: [{ op: 'add_shape', shape: 'box' }] } };
  await expect(chatTurn({ message: 'a box', agent: 'Claude', model: true }, run(model), signal)).resolves.toMatchObject({ tool: 'edit_model' });
  await expect(chatTurn({ message: 'a box', agent: 'Claude', model: true }, run({ ...model, args: { operations: [{ op: 'Bash' }] } }), signal)).rejects.toThrow();
  await expect(chatTurn({ message: 'a box', agent: 'Claude' }, run(model), signal)).rejects.toThrow();
  expect(seen).toEqual([['make_cookie'], [], ['make_cookie'], ['set_dimensions', 'edit_design'], ['splitter_step'], ['edit_model'], ['edit_model'], []]);
});
