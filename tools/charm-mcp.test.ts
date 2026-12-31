/** The local link for Claude and Codex, started as a program: what is too long is refused while it is read, and the next message is still answered. */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { shortLines } from './short-lines.mjs';

const ping = (id: number) => `${JSON.stringify({ jsonrpc: '2.0', id, method: 'ping' })}\n`;

it('refuses a message that is too long before its end has come, and answers the next one', async () => {
  const link = spawn(process.execPath, [fileURLToPath(new URL('./charm-mcp.mjs', import.meta.url))], { env: { ...process.env, CHARM_MCP_TOKEN: 'a'.repeat(32) }, stdio: ['pipe', 'pipe', 'inherit'] });
  try {
    const answers = createInterface({ input: link.stdout })[Symbol.asyncIterator]();
    const answer = async (): Promise<unknown> => JSON.parse((await answers.next()).value as string);
    link.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' })}\n`);
    expect(await answer()).toMatchObject({ id: 1, result: {} });
    // No end of the line yet: whoever waits for it keeps all of this, however much comes.
    link.stdin.write('x'.repeat(300_000));
    expect(await answer()).toMatchObject({ id: null, error: { message: 'Invalid request' } });
    link.stdin.write(`${'x'.repeat(300_000)}\n${ping(2)}`);
    expect(await answer()).toMatchObject({ id: 2, result: {} });
  } finally {
    link.kill();
  }
}, 20_000);

const read = async (parts: (string | Uint8Array)[], most: number) => { const out: (string | null)[] = []; for await (const line of shortLines(parts.map((p) => (typeof p === 'string' ? Buffer.from(p) : p)), most)) out.push(line); return out; };

it('puts lines together from pieces that end anywhere, also inside a letter', async () => {
  const text = Buffer.from('Bánh quy\r\n{"a":1}\n\nlast');
  expect(await read([...text].map((b) => Uint8Array.of(b)), 100)).toEqual(['Bánh quy', '{"a":1}', '', 'last']);
  expect(await read([text], 100)).toEqual(['Bánh quy', '{"a":1}', '', 'last']);
});

it('counts bytes, and says once of a long line that it is one', async () => {
  expect(await read(['12345\n123456\n', '1234', '567', '8\nok\nééé\n'], 5)).toEqual(['12345', null, null, 'ok', null]);
});
