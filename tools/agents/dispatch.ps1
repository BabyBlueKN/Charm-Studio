<#
.SYNOPSIS
  Dispatch one reviewed Charm Studio task to a Codex agent in its own worktree.

.DESCRIPTION
  The project lead (Claude) runs this. It enforces the team routine in
  docs/development/AGENT_COLLABORATION.md ("Team routine"):

  - one task = one worktree = one branch = one Codex account;
  - the worktree must be a clean, linked worktree of this repository (never the main checkout);
  - the task text lives in a private file outside the repository and is checked for obvious secrets;
  - machine-wide locks stop two dispatches sharing a worktree, an account, a dev-server port,
    the production preview port 4173 or the Bambu Studio CLI;
  - Codex runs with approval_policy="never" (codex exec cannot answer approval prompts, so any
    other policy silently declines every edit) and cannot write the shared .git directory, so it
    cannot commit, push, merge or touch other branches. The lead does all Git work: prepares
    merges before dispatch (-AllowDirty), reviews the diff and commits it.
  - a dev server already listening on the task's port must belong to this worktree; otherwise the
    browser tests would silently exercise another checkout's code.

  Locks and logs are kept in $HOME\.charm-agents (outside the repository, never committed).

.EXAMPLE
  .\tools\agents\dispatch.ps1 -TaskId CX-01 -TaskFile C:\private\cx-01.txt -Worktree ..\Charm-Studio-cx01 `
      -Branch codex/cx-01-import-ci -Account 1 -DevPort 5173
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidatePattern('^[A-Z]+-\d+$')][string]$TaskId,
  [Parameter(Mandatory)][string]$TaskFile,
  [Parameter(Mandatory)][string]$Worktree,
  [Parameter(Mandatory)][string]$Branch,
  [Parameter(Mandatory)][ValidateSet('1', '2')][string]$Account,
  [ValidateSet('implement', 'review')][string]$Mode = 'implement',
  [ValidateRange(1024, 65535)][int]$DevPort = 5173,
  # Shared single-user resources the task needs; each is locked machine-wide while it runs.
  [ValidateSet('preview', 'bambu')][string[]]$Uses = @(),
  [string]$Model = 'gpt-6.2-sol',
  # Allow uncommitted changes, e.g. a merge the lead started for Codex to resolve.
  [switch]$AllowDirty,
  # Check everything and print the plan without starting Codex.
  [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$StateDir = Join-Path $HOME '.charm-agents'
$LockDir = Join-Path $StateDir 'locks'
$LogDir = Join-Path $StateDir 'logs'
$Homes = @{ '1' = (Join-Path $HOME '.codex'); '2' = (Join-Path $HOME '.codex-account2') }

function Stop-Dispatch([string]$Message) { throw "dispatch refused: $Message" }

function Get-FullPath([string]$Path) { [IO.Path]::GetFullPath($Path).TrimEnd('\', '/') }

function Invoke-Git([string]$Dir, [string[]]$GitArgs) {
  $out = & git -C $Dir @GitArgs 2>$null
  if ($LASTEXITCODE -ne 0) { Stop-Dispatch "git $($GitArgs -join ' ') failed in $Dir" }
  return $out
}

# --- Worktree -----------------------------------------------------------------------------------
$Worktree = Get-FullPath $Worktree
if (-not (Test-Path -LiteralPath $Worktree -PathType Container)) { Stop-Dispatch "worktree $Worktree does not exist" }
$top = Get-FullPath ((Invoke-Git $Worktree @('rev-parse', '--show-toplevel')) -replace '/', '\')
if ($top -ne $Worktree) { Stop-Dispatch "$Worktree is not the top of a git worktree (top is $top)" }
$gitDir = Get-FullPath (Invoke-Git $Worktree @('rev-parse', '--absolute-git-dir'))
$commonDir = Get-FullPath ((Invoke-Git $Worktree @('rev-parse', '--path-format=absolute', '--git-common-dir')))
if ($gitDir -eq $commonDir) { Stop-Dispatch "$Worktree is the main checkout; dispatch only into a linked worktree (git worktree add)" }
$repoRoot = Split-Path $commonDir -Parent
$origin = (& git -C $Worktree remote get-url origin 2>$null)
if ($origin -notmatch 'Charm-Studio') { Stop-Dispatch "worktree origin '$origin' is not the Charm Studio repository" }

$current = (Invoke-Git $Worktree @('rev-parse', '--abbrev-ref', 'HEAD'))
if ($current -ne $Branch) { Stop-Dispatch "worktree is on '$current', expected '$Branch'" }
if ($Branch -in @('main', 'master', 'HEAD')) { Stop-Dispatch "refusing to dispatch onto '$Branch'" }
$dirty = Invoke-Git $Worktree @('status', '--porcelain', '--untracked-files=normal')
if ($Mode -eq 'implement' -and $dirty -and -not $AllowDirty) {
  Stop-Dispatch "worktree has uncommitted changes; review or commit them first, or pass -AllowDirty:`n$($dirty -join "`n")"
}
$head = Invoke-Git $Worktree @('rev-parse', '--short', 'HEAD')

# --- Task file ----------------------------------------------------------------------------------
$TaskFile = Get-FullPath $TaskFile
if (-not (Test-Path -LiteralPath $TaskFile -PathType Leaf)) { Stop-Dispatch "task file $TaskFile not found" }
foreach ($root in @($repoRoot, $Worktree)) {
  if ($TaskFile.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase)) { Stop-Dispatch 'task file must live outside the repository and worktree' }
}
$task = Get-Content -LiteralPath $TaskFile -Raw
if ([string]::IsNullOrWhiteSpace($task)) { Stop-Dispatch 'task file is empty' }
if ($task -notmatch [regex]::Escape($TaskId)) { Stop-Dispatch "task file does not mention $TaskId" }
$secretPatterns = @('sk-[A-Za-z0-9_-]{20,}', 'gh[pousr]_[A-Za-z0-9]{30,}', 'github_pat_[A-Za-z0-9_]{30,}', '-----BEGIN [A-Z ]*PRIVATE KEY-----', 'AKIA[0-9A-Z]{16}', 'xox[baprs]-[A-Za-z0-9-]{10,}')
foreach ($p in $secretPatterns) { if ($task -match $p) { Stop-Dispatch "task file matches secret pattern '$p'; remove it" } }

# --- Account ------------------------------------------------------------------------------------
$codexHome = $Homes[$Account]
if (-not (Test-Path -LiteralPath (Join-Path $codexHome 'auth.json'))) { Stop-Dispatch "account $Account is not logged in ($codexHome)" }

# The Windows "elevated" sandbox runs commands as machine-wide CodexSandbox* users, but each
# CODEX_HOME stores its own copy of their credentials. A home without account 1's setup re-runs
# setup or logs on with stale credentials, and the failed logons lock the sandbox user out for every
# agent (CreateProcessWithLogonW 1909). Every home must carry account 1's setup unchanged.
$setupFiles = @('.sandbox-secrets\sandbox_users.json', '.sandbox\setup_marker.json')
foreach ($rel in $setupFiles) {
  $ref = Join-Path $Homes['1'] $rel
  if (-not (Test-Path -LiteralPath $ref)) { Stop-Dispatch "account 1 has no Windows sandbox setup ($rel); run one Codex command on account 1 first" }
  $mine = Join-Path $codexHome $rel
  if (-not (Test-Path -LiteralPath $mine) -or (Get-FileHash -LiteralPath $mine).Hash -ne (Get-FileHash -LiteralPath $ref).Hash) {
    Stop-Dispatch "account $Account's sandbox setup ($rel) differs from account 1's; copy account 1's .sandbox-secrets and .sandbox\setup_marker.json into $codexHome (see Team routine)"
  }
}
$locked = @(Get-CimInstance Win32_UserAccount -Filter "LocalAccount=True AND Name LIKE 'CodexSandbox%'" -ErrorAction SilentlyContinue | Where-Object { $_.Lockout })
if ($locked.Count) { Stop-Dispatch "Windows sandbox user $($locked.Name -join ', ') is locked out; wait for the lockout to expire before dispatching" }

# --- Locks --------------------------------------------------------------------------------------
New-Item -ItemType Directory -Force -Path $LockDir, $LogDir | Out-Null
$resources = @("worktree:$($Worktree.ToLowerInvariant())", "account:$Account", "devport:$DevPort") + ($Uses | ForEach-Object { "shared:$_" })
foreach ($file in Get-ChildItem -LiteralPath $LockDir -Filter '*.json' -ErrorAction SilentlyContinue) {
  $lock = Get-Content -LiteralPath $file.FullName -Raw | ConvertFrom-Json
  $alive = $null -ne (Get-Process -Id $lock.pid -ErrorAction SilentlyContinue)
  if (-not $alive) { Remove-Item -LiteralPath $file.FullName -Force; continue }
  $clash = @($lock.resources | Where-Object { $_ -in $resources })
  if ($clash.Count) { Stop-Dispatch "$($lock.taskId) (pid $($lock.pid)) already holds $($clash -join ', ')" }
}
if ($DevPort -eq 4173) { Stop-Dispatch 'port 4173 is reserved for the production preview' }

# A listener on a port this task uses must be this worktree's own server (or nothing).
function Test-PortOwner([int]$Port, [bool]$MustBeFree) {
  foreach ($conn in @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)) {
    $cmd = (Get-CimInstance Win32_Process -Filter "ProcessId=$($conn.OwningProcess)").CommandLine
    if ($MustBeFree -or -not $cmd -or $cmd.IndexOf($Worktree + '\', [StringComparison]::OrdinalIgnoreCase) -lt 0) {
      Stop-Dispatch "port $Port is held by pid $($conn.OwningProcess) ($cmd); stop it or choose another -DevPort"
    }
  }
}
Test-PortOwner $DevPort $false
if ($Uses -contains 'preview') { Test-PortOwner 4173 $true }

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$log = Join-Path $LogDir "$TaskId-$stamp.log"
$lastMessage = Join-Path $LogDir "$TaskId-$stamp.report.md"
$sandbox = if ($Mode -eq 'review') { 'read-only' } else { 'workspace-write' }

# Until CX-05 lands, the Playwright config ignores CHARM_DEV_PORT and reuses whatever serves 5173.
$pwConfig = Join-Path $Worktree 'apps\web\playwright.config.ts'
$portAware = (Test-Path -LiteralPath $pwConfig) -and ((Get-Content -LiteralPath $pwConfig -Raw) -match 'CHARM_DEV_PORT')
$e2eRule = if ($portAware) {
  "The Vite dev server for this worktree uses port ${DevPort}: CHARM_DEV_PORT=$DevPort is set in your environment for npm run dev and npm run test:e2e. Never use another port."
} else {
  'This worktree''s Playwright config does not read CHARM_DEV_PORT yet, so browser tests could run against another checkout''s dev server. Do NOT run npm run test:e2e or playwright; write the tests and report them as "e2e NOT RUN, lead to run".'
}

$footer = @"

---
Environment contract (added by tools/agents/dispatch.ps1; part of the assignment):
- Task $TaskId, account $Account, worktree $Worktree, branch $Branch at $head, sandbox $sandbox, approval policy never.
- $e2eRule
- $(if ($Uses -contains 'preview') { 'You hold the production preview lock: you may run the playwright.preview.config.ts suite on 127.0.0.1:4173.' } else { 'Do NOT run the production preview suite (playwright.preview.config.ts, port 4173): another agent may own it.' })
- $(if ($Uses -contains 'bambu') { 'You hold the Bambu Studio lock: you may run the Bambu Studio CLI.' } else { 'Do NOT run Bambu Studio.' })
- Do NOT run git commands that write (commit, add, stash, reset, checkout, merge, rebase): the sandbox cannot write .git and the lead does all Git work. Leave your changes in the working tree; the lead reviews and commits them.$(if ($dirty) { ' The worktree already had uncommitted changes or a merge in progress when you started; keep them unless the task says otherwise.' })
- Never push, merge, open PRs, print, contact external services, or read files outside this worktree except the installed toolchain.
- End with the completion report from docs/development/AGENT_COLLABORATION.md.
"@

$plan = [ordered]@{
  taskId = $TaskId; account = $Account; codexHome = $codexHome; worktree = $Worktree; branch = $Branch; head = $head
  mode = $Mode; sandbox = $sandbox; devPort = $DevPort; e2e = $(if ($portAware) { 'allowed' } else { 'blocked (config not port-aware)' }); uses = ($Uses -join ','); dirtyStart = [bool]$dirty
  model = $Model; log = $log; report = $lastMessage
}
$plan.GetEnumerator() | ForEach-Object { '{0,-12} {1}' -f $_.Key, $_.Value } | Write-Host
if ($DryRun) { Write-Host 'dry run: preflight passed, Codex not started.'; return }

$lockFile = Join-Path $LockDir "$TaskId-$stamp.json"
[ordered]@{ taskId = $TaskId; pid = $PID; started = (Get-Date).ToString('o'); resources = $resources } |
  ConvertTo-Json | Set-Content -LiteralPath $lockFile -Encoding utf8

$codexArgs = @('exec', '--ephemeral', '--sandbox', $sandbox, '-c', 'approval_policy="never"', '-m', $Model, '-C', $Worktree, '-o', $lastMessage, '-')

$savedHome = $env:CODEX_HOME; $savedPort = $env:CHARM_DEV_PORT
try {
  $env:CODEX_HOME = $codexHome
  $env:CHARM_DEV_PORT = "$DevPort"
  # Windows PowerShell 5.1 turns every native stderr line into an ErrorRecord; under 'Stop' the
  # first one (Codex's banner) would abort the run. Log stderr as plain text instead.
  $ErrorActionPreference = 'Continue'
  ($task + $footer) | & codex @codexArgs 2>&1 | ForEach-Object { "$_" } | Out-File -LiteralPath $log -Encoding utf8
  $exit = $LASTEXITCODE
}
finally {
  $ErrorActionPreference = 'Stop'
  $env:CODEX_HOME = $savedHome; $env:CHARM_DEV_PORT = $savedPort
  Remove-Item -LiteralPath $lockFile -Force -ErrorAction SilentlyContinue
}

Write-Host "codex exit $exit"
Write-Host '--- git status'
& git -C $Worktree status -sb
Write-Host "--- commits since $head"
& git -C $Worktree log --oneline "$head..HEAD"
Write-Host "--- report: $lastMessage"
if ($exit -ne 0) { throw "Codex exited $exit; inspect $log and the worktree before retrying" }
