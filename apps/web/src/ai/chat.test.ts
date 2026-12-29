import { expect, it } from 'vitest';
import { commands, createProject, designFromOutlines, DocumentStore } from '@charm-studio/document';
import { designArtwork, rect } from '@charm-studio/contours';
import { chatCommand, chatTurn } from '../../chatServer';
import { chatContext } from './chatContext';
import { EDITOR_NAME } from '../state/uiMode';

it('shares selected sizes, step and view without artwork paths or source data', () => {
  const store = new DocumentStore(createProject());
  const d = designFromOutlines([rect(0, 0, 10, 8)], { heightMm: 2, draftDeg: 4, crownMm: 0.5, silhouette: [rect(-2, -2, 12, 12)] });
  const generated = designArtwork(d);
  const { stampId } = commands.addCookieSet(store, { name: 'Bunny', artwork: { ...generated, source: null } });
  commands.setStampDesign(store, stampId, d, { label: 'design', generated });
  const data = chatContext('cookie', '2d', 'artwork', store.project, [stampId], [d.entities[0]!.id], () => null);
  expect(data).toMatchObject({ workspace: 'Cookie Cutter', view: '2D', step: 'artwork', parts: [
    { kind: 'stamp', pieces: [{ selected: true, sizeMm: [10, 8], raisedMm: 2 }] },
  ] });
  expect(JSON.stringify(data)).not.toMatch(/outer|source|path|picture|data:image/);
  expect(chatContext('editor', 'split', 'check', store.project, [], [], () => null)).toMatchObject({ view: 'split', parts: [], step: undefined });
  const split = { model: 'Ball', selected: null, parts: [], cuts: 2, pegs: false, turned: false, canCut: true };
  expect(chatContext('splitter', '2d', 'start', store.project, [stampId], [], () => null, undefined, split))
    .toEqual({ workspace: `${EDITOR_NAME}, splitting`, view: '3D', split });
});

it('starts ephemeral, restricted clients without inheriting credentials', () => {
  const env = { PATH: 'test', CHARM_PAIRING_CODE: 'private', OPENAI_API_KEY: 'private', ANTHROPIC_API_KEY: 'private', NODE_OPTIONS: 'private' };
  const c = chatCommand('Codex', false, env), a = chatCommand('Claude', false, env);
  expect(c.args.join(' ')).toContain('--sandbox read-only');
  expect(c.args).toEqual(expect.arrayContaining(['exec', '--ephemeral', '--ignore-user-config', 'web_search="disabled"', 'features.shell_tool=false', 'mcp_servers={}']));
  expect(a.args).toEqual(expect.arrayContaining(['-p', '--strict-mcp-config', '--no-session-persistence', 'dontAsk']));
  expect(a.args[a.args.indexOf('--tools') + 1]).toBe('');
  for (const cmd of [a,c]) expect(cmd.env).toEqual({ PATH: 'test' });
});

it('rejects other tools, wrong targets and non-subscription logins', async () => {
  const signal = new AbortController().signal;
  const body = { message: 'change it', agent: 'Claude', kind: 'cutter' };
  for (const tool of ['Bash', 'splitter_step', 'edit_design', 'set_dimensions']) {
    await expect(chatTurn(body, async (_, prompt) => JSON.stringify(prompt
      ? { reply: 'ok', tool, args: { changes: [{ field: 'detailMm', value: 2 }] } }
      : { loggedIn: true, authMethod: 'claude.ai' }), signal)).rejects.toThrow();
  }
  await expect(chatTurn(body, async () => '{"loggedIn":true,"authMethod":"other"}', signal)).rejects.toThrow();
});
