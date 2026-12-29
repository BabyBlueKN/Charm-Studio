import { execFileSync } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import { photoDefaults } from '@charm-studio/defaults';

export type Program = { command: string; args: string[] };

/** A script is only read (by Node); a program must be allowed to run. Windows knows no such difference, Mac and Linux do. */
function usable(path: string, script = false) {
  try {
    accessSync(path, script ? constants.R_OK : constants.X_OK);
    return statSync(path).isFile();
  } catch { return false; }
}

export function installed(base: Program, env = process.env, platform = process.platform, exists = usable): Program | null {
  const script = base.args[0];
  if (script) return exists(resolve(script), true) ? { command: process.execPath, args: [resolve(script)] } : null;
  const file = base.command;
  if (isAbsolute(file) || /[/\\]/.test(file)) return exists(resolve(file)) ? { command: resolve(file), args: [] } : null;
  const name = platform === 'win32' && !file.toLowerCase().endsWith('.exe') ? file + '.exe' : file;
  for (const dir of (env.PATH ?? env.Path ?? '').split(platform === 'win32' ? ';' : delimiter)) {
    const path = join(dir.replace(/^"|"$/g, ''), name);
    if (isAbsolute(path) && exists(path)) return { command: path, args: [] };
  }
  return null;
}

// Ask Windows once, including on timeout or when no package is registered.
// Only the fixed command below goes to PowerShell. Never enumerate WindowsApps.
export function storeLookup(run = (script: string) => execFileSync('powershell.exe',
  ['-NoProfile', '-NonInteractive', '-Command', script],
  { windowsHide: true, timeout: photoDefaults.lookupMs, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) {
  let locations: string[] | undefined;
  return () => {
    if (!locations) {
      try {
        locations = run('[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-AppxPackage -Name OpenAI.Codex | Sort-Object { [version]$_.Version } -Descending | Select-Object -ExpandProperty InstallLocation')
          .split(/\r?\n/).map(line => line.trim()).filter(isAbsolute);
      } catch { locations = []; }
    }
    return locations;
  };
}
const store = storeLookup();

export function codexCommand(env = process.env, platform = process.platform, exists = usable, lookup = store): Program | null {
  const given = env.CHARM_CODEX;
  if (given) return installed(given.endsWith('.js') ? { command: process.execPath, args: [given] } : { command: given, args: [] }, env, platform, exists);
  if (platform === 'win32') {
    const js = join(env.APPDATA ?? '', 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (env.APPDATA && exists(js, true)) return { command: process.execPath, args: [js] };
    for (const dir of lookup()) {
      const command = join(dir, 'app', 'resources', 'codex.exe');
      if (exists(command)) return { command, args: [] };
    }
  }
  return installed({ command: 'codex', args: [] }, env, platform, exists);
}
