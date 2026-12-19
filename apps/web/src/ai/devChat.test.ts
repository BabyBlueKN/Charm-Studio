import { join } from 'node:path';
import type { IncomingMessage } from 'node:http';
import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { chatCommand, claudeCommand, devChatEnabled, localDevRequest } from '../../chatServer';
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

it('finds Claude Code on Windows without a shell', () => {
  const env = { USERPROFILE: 'C:\\Users\\me', APPDATA: 'C:\\Users\\me\\AppData\\Roaming' };
  const native = join(env.USERPROFILE, '.local', 'bin', 'claude.exe');
  const js = join(env.APPDATA, 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'cli.js');
  expect(claudeCommand(env, 'win32', p => p === native)).toEqual({ command: native, args: [] });
  expect(claudeCommand(env, 'win32', p => p === js)).toEqual({ command: process.execPath, args: [js] });
  expect(claudeCommand(env, 'win32', () => false)).toEqual({ command: 'claude', args: [] });
  expect(claudeCommand(env, 'linux', () => true)).toEqual({ command: 'claude', args: [] });
  expect(claudeCommand({ ...env, CHARM_CLAUDE: 'D:\\c\\cli.js' }, 'win32', () => true)).toEqual({ command: process.execPath, args: ['D:\\c\\cli.js'] });
  expect(claudeCommand({ CHARM_CLAUDE: 'D:\\c\\claude.exe' }, 'win32')).toEqual({ command: 'D:\\c\\claude.exe', args: [] });
  // The chosen path reaches the chat command, which still passes no credentials through.
  const probe = chatCommand('Claude', true, { ...env, CHARM_CLAUDE: 'D:\\c\\claude.exe', ANTHROPIC_API_KEY: 'private' });
  expect(probe.command).toBe('D:\\c\\claude.exe');
  expect(probe.args).toEqual(['auth', 'status', '--json']);
  expect(probe.env).not.toHaveProperty('ANTHROPIC_API_KEY');
  expect(probe.env).not.toHaveProperty('CHARM_CLAUDE');
});
