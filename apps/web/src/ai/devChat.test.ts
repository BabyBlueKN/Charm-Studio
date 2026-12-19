import type { IncomingMessage } from 'node:http';
import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { chatCommand, devChatEnabled, localDevRequest } from '../../chatServer';
import { codexCommand } from '../../redrawServer';

it('defaults to chat only on a loopback listener and respects explicit overrides', () => {
  for (const host of [undefined, false, 'localhost', '127.0.0.1', '::1']) {
    expect(devChatEnabled(host, '::1')).toBe(true);
    expect(devChatEnabled(host, '0.0.0.0')).toBe(false);
    expect(devChatEnabled(host, '127.0.0.1', '0')).toBe(false);
  }
  for (const host of [true, '::', '0.0.0.0', 'example.com']) {
    expect(devChatEnabled(host, '127.0.0.1')).toBe(false);
    expect(devChatEnabled(host, '::', '1')).toBe(true);
  }
});

it('requires loopback sockets, the actual port and same-origin browser posts', () => {
  const socket = { localAddress: '::1', remoteAddress: '::1', localPort: 5873 };
  const check = (host: string, origin?: string, method = 'POST', overrides = {}) =>
    localDevRequest({ method, socket: { ...socket, ...overrides }, headers: { host, origin } } as IncomingMessage);
  for (const host of ['localhost:5873', '127.0.0.1:5873', '[::1]:5873']) {
    expect(check(host, 'http://' + host)).toBe(true);
    expect(check(host, undefined, 'GET')).toBe(true);
    expect(check(host)).toBe(false);
    expect(check(host, 'null')).toBe(false);
    expect(check(host, 'http://other.test', 'GET')).toBe(false);
    expect(check(host, 'http://' + host, 'POST', { remoteAddress: '192.168.1.2' })).toBe(false);
    expect(check(host, 'http://' + host, 'POST', { localAddress: '192.168.1.2' })).toBe(false);
  }
  expect(check('localhost:5873', 'http://127.0.0.1:5873')).toBe(false);
  for (const host of ['localhost:5173', 'localhost.evil:5873', '127.0.0.2:5873', 'localhost']) {
    expect(check(host, 'http://' + host)).toBe(false);
  }
});

// Relevant option lines recorded from the desktop codex exec --help (0.179 alpha).
// Keep this subset compatible with 0.177, which lacks --no-subagents.
const help = `
  -c, --config <key=value>
  -s, --sandbox <SANDBOX_MODE>
      --skip-git-repo-check
      --ephemeral
      --ignore-user-config
`;
function checkFlags(output: string) {
  const options = output.split('\n').flatMap(line => line.match(/^\s*(-\w, )?--[\w-]+/)?.[0].trim().split(', ') ?? []);
  const args = chatCommand('Codex', false, {}).args;
  for (const arg of args.slice(args.indexOf('exec') + 1)) {
    if (arg.startsWith('-') && arg !== '-') expect(options).toContain(arg);
  }
}

it('uses only recorded Codex exec flags', () => checkFlags(help));
const installed = codexCommand();
it.skipIf(!installed)('also checks installed Codex exec help for CLI drift', ({ skip }) => {
  const { command, args } = installed!;
  const result = spawnSync(command, [...args, 'exec', '--help'], { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'ignore'] });
  if ((result.error as NodeJS.ErrnoException)?.code === 'ENOENT') skip();
  expect(result.status).toBe(0);
  checkFlags(result.stdout);
});
