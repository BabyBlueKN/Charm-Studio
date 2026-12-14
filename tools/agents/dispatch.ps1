<#
.SYNOPSIS
  Dispatch one reviewed Charm Studio task to a Codex agent in its own worktree.

.DESCRIPTION
  The project lead (Claude) runs this. It enforces the team routine in
  docs/development/AGENT_COLLABORATION.md ("Team routine"):

  - one task = one linked worktree of THIS repository = one branch (exact ref, optional exact HEAD)
    = one Codex account; never the main checkout;
  - the task text lives in the private task directory $HOME\.charm-agents\tasks (no links), is read
    as UTF-8 and checked against common secret patterns (a backstop: the lead reviews the exact text);
  - the two accounts must be logged in as different identities and share account 1's Windows
    sandbox setup, and no CodexSandbox* user may be locked out;
  - reservations of the worktree, account, dev port and shared resources (production preview port
    4173, Bambu Studio CLI) are checked and written atomically under a machine-wide mutex, with the
    owning process's start time so a reused PID cannot keep a dead lease alive;
  - a port is accepted only when nothing listens on it or the listener is this worktree's own
    process; a query failure refuses rather than reading as "free";
  - Codex runs with approval_policy=never (codex exec cannot answer approval prompts) and cannot write
    the shared .git directory. Git, push, print and standard-change limits that the sandbox cannot
    enforce are assignment rules in the appended contract, and the lead reviews every diff.

  State (tasks, locks, logs, reports) lives in $HOME\.charm-agents, outside every repository. Locks
  coordinate dispatches made through this script under this Windows profile only; interactive Codex
  sessions are outside it and must not use a reserved worktree or account.

  Limitation: the lease belongs to the PowerShell process running this script. If that process is
  killed, stop its codex.exe child too before dispatching again (the next run treats the lease as
  free).

.EXAMPLE
  .\tools\agents\dispatch.ps1 -TaskId CX-03 -TaskFile $HOME\.charm-agents\tasks\cx-03.txt `
      -Worktree ..\Charm-Studio-cx03 -Branch codex/project-recovery -Account 2 -DevPort 5273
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
  # Shared single-user resources the task needs; each is reserved machine-wide while it runs.
  [ValidateSet('preview', 'bambu')][string[]]$Uses = @(),
  # Owner choice (14 December 2026): gpt-6.3-astra at low effort. Needs Codex CLI 0.177.4 or later;
  # 0.175 refuses this model for ChatGPT accounts.
  [string]$Model = 'gpt-6.3-astra',
  [ValidateSet('low', 'medium', 'high', 'xhigh', 'max', 'ultra')][string]$Effort = 'low',
  # Expected HEAD commit (full SHA or a prefix of at least 7). Recommended for every dispatch.
  [ValidatePattern('^[0-9a-f]{7,40}$')][string]$ExpectHead,
  # Allow uncommitted changes, e.g. a merge the lead started or a revision on top of earlier work.
  [switch]$AllowDirty,
  # Usage gate (owner rule): refuse when the account's 5-hour or weekly window is at or above these.
  [ValidateRange(1, 100)][int]$MaxFiveHourPercent = 80,
  [ValidateRange(1, 100)][int]$MaxWeeklyPercent = 95,
  # Check everything and print the plan without starting Codex or changing any state.
  [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$StateDir = Join-Path $HOME '.charm-agents'
$TaskDir = Join-Path $StateDir 'tasks'
$LockDir = Join-Path $StateDir 'locks'
$LogDir = Join-Path $StateDir 'logs'
$Homes = @{ '1' = (Join-Path $HOME '.codex'); '2' = (Join-Path $HOME '.codex-account2') }

function Stop-Dispatch([string]$Message) { throw "dispatch refused: $Message" }
function Get-FullPath([string]$Path) { [IO.Path]::GetFullPath($Path).TrimEnd('\', '/') }

# Refuse any path whose file or parent directories are junctions or symbolic links.
function Assert-NoReparsePoint([string]$Path, [string]$What) {
  $item = Get-Item -LiteralPath $Path -Force
  while ($item) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { Stop-Dispatch "$What path contains a link or junction at $($item.FullName)" }
    $item = if ($item -is [IO.DirectoryInfo]) { $item.Parent } else { $item.Directory }
  }
}

# Inherited Git overrides could point every git call at another repository.
foreach ($v in 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE') { Remove-Item "Env:$v" -ErrorAction SilentlyContinue }

function Invoke-Git([string]$Dir, [string[]]$GitArgs) {
  $out = & git -C $Dir @GitArgs 2>$null
  if ($LASTEXITCODE -ne 0) { Stop-Dispatch "git $($GitArgs -join ' ') failed in $Dir" }
  return $out
}

# --- Worktree: a linked worktree of the repository this script belongs to ------------------------
$ScriptCommon = Get-FullPath ((Invoke-Git $PSScriptRoot @('rev-parse', '--path-format=absolute', '--git-common-dir')) -replace '/', '\')
$Worktree = Get-FullPath $Worktree
if (-not (Test-Path -LiteralPath $Worktree -PathType Container)) { Stop-Dispatch "worktree $Worktree does not exist" }
Assert-NoReparsePoint $Worktree 'worktree'
$top = Get-FullPath ((Invoke-Git $Worktree @('rev-parse', '--show-toplevel')) -replace '/', '\')
if ($top -ne $Worktree) { Stop-Dispatch "$Worktree is not the top of a git worktree (top is $top)" }
$gitDir = Get-FullPath ((Invoke-Git $Worktree @('rev-parse', '--absolute-git-dir')) -replace '/', '\')
$commonDir = Get-FullPath ((Invoke-Git $Worktree @('rev-parse', '--path-format=absolute', '--git-common-dir')) -replace '/', '\')
if ($commonDir -ne $ScriptCommon) { Stop-Dispatch "$Worktree belongs to another repository ($commonDir), not $ScriptCommon" }
if ($gitDir -eq $commonDir) { Stop-Dispatch "$Worktree is the main checkout; dispatch only into a linked worktree (git worktree add)" }
$registered = @(Invoke-Git $Worktree @('worktree', 'list', '--porcelain') | Where-Object { $_ -like 'worktree *' } |
  ForEach-Object { Get-FullPath ($_.Substring(9) -replace '/', '\') })
if ($registered -notcontains $Worktree) { Stop-Dispatch "$Worktree is not a registered worktree of this repository" }
$repoRoot = Split-Path $commonDir -Parent

if ($Branch -in @('main', 'master', 'HEAD')) { Stop-Dispatch "refusing to dispatch onto '$Branch'" }
function Get-CheckoutState {
  $ref = (& git -C $Worktree symbolic-ref -q HEAD 2>$null)
  if ($LASTEXITCODE -ne 0) { Stop-Dispatch 'worktree HEAD is detached' }
  if ($ref -cne "refs/heads/$Branch") { Stop-Dispatch "worktree is on '$ref', expected 'refs/heads/$Branch' (exact, case-sensitive)" }
  $sha = Invoke-Git $Worktree @('rev-parse', 'HEAD')
  if ($ExpectHead -and -not $sha.StartsWith($ExpectHead)) { Stop-Dispatch "worktree HEAD is $sha, expected $ExpectHead" }
  $dirtyNow = @(Invoke-Git $Worktree @('status', '--porcelain', '--untracked-files=normal'))
  if ($Mode -eq 'implement' -and $dirtyNow.Count -and -not $AllowDirty) {
    Stop-Dispatch "worktree has uncommitted changes; review or commit them first, or pass -AllowDirty:`n$($dirtyNow -join "`n")"
  }
  return @{ sha = $sha; dirty = $dirtyNow }
}
$state = Get-CheckoutState
$head = $state.sha.Substring(0, 7)

# --- Task file: private directory, no links, UTF-8 -----------------------------------------------
if (-not (Test-Path -LiteralPath $TaskDir -PathType Container)) { Stop-Dispatch "private task directory $TaskDir does not exist; create it and put task files there" }
$TaskFile = Get-FullPath $TaskFile
if (-not (Test-Path -LiteralPath $TaskFile -PathType Leaf)) { Stop-Dispatch "task file $TaskFile not found" }
if (-not $TaskFile.StartsWith((Get-FullPath $TaskDir) + '\', [StringComparison]::OrdinalIgnoreCase)) { Stop-Dispatch "task file must be in $TaskDir" }
Assert-NoReparsePoint $TaskFile 'task file'
foreach ($root in @($repoRoot) + $registered) {
  if ($TaskFile.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase)) { Stop-Dispatch 'task file must live outside every worktree of the repository' }
}
$task = [IO.File]::ReadAllText($TaskFile, [Text.Encoding]::UTF8)
if ([string]::IsNullOrWhiteSpace($task)) { Stop-Dispatch 'task file is empty' }
if ($task -cnotmatch "(^|\W)$([regex]::Escape($TaskId))(\W|$)") { Stop-Dispatch "task file does not mention $TaskId" }
if ($task.IndexOf($Branch, [StringComparison]::Ordinal) -lt 0) { Stop-Dispatch "task file does not name branch $Branch" }
$secretPatterns = @('sk-[A-Za-z0-9_-]{20,}', 'gh[pousr]_[A-Za-z0-9]{30,}', 'github_pat_[A-Za-z0-9_]{30,}', '-----BEGIN [A-Z ]*PRIVATE KEY-----',
  'AKIA[0-9A-Z]{16}', 'xox[baprs]-[A-Za-z0-9-]{10,}', '(?i)bearer\s+[A-Za-z0-9._~+/-]{20,}', '(?i)(password|passwd|secret|token)\s*[:=]\s*\S{6,}', 'eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.')
foreach ($p in $secretPatterns) { if ($task -match $p) { Stop-Dispatch "task file matches secret pattern '$p'; remove it" } }

# --- Accounts: logged in, distinct identities, one shared sandbox setup -------------------------
function Get-AccountSubject([string]$CodexHome) {
  $auth = Join-Path $CodexHome 'auth.json'
  if (-not (Test-Path -LiteralPath $auth)) { return $null }
  try {
    $payload = ((Get-Content -LiteralPath $auth -Raw | ConvertFrom-Json).tokens.id_token -split '\.')[1].Replace('-', '+').Replace('_', '/')
    while ($payload.Length % 4) { $payload += '=' }
    return ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($payload)) | ConvertFrom-Json).sub
  } catch { return $null }
}
$codexHome = $Homes[$Account]
$subjects = @{}
foreach ($k in $Homes.Keys) { $subjects[$k] = Get-AccountSubject $Homes[$k] }
if (-not $subjects[$Account]) { Stop-Dispatch "account $Account is not logged in ($codexHome)" }
$other = if ($Account -eq '1') { '2' } else { '1' }
if ($subjects[$other] -and $subjects[$other] -eq $subjects[$Account]) { Stop-Dispatch 'both Codex homes are logged in as the same identity; log the second home in with the other account' }
$savedHome = $env:CODEX_HOME
try {
  $env:CODEX_HOME = $codexHome
  $ErrorActionPreference = 'Continue'   # codex prints its status on stderr (see the launch below)
  $status = (& codex login status 2>&1 | ForEach-Object { "$_" }) -join ' '
  $statusExit = $LASTEXITCODE
} finally { $ErrorActionPreference = 'Stop'; $env:CODEX_HOME = $savedHome }
if ($statusExit -ne 0 -or $status -notmatch 'Logged in') { Stop-Dispatch "codex login status failed for account ${Account}: $status" }

# The Windows "elevated" sandbox runs commands as machine-wide CodexSandbox* users, but each
# CODEX_HOME stores its own copy of their credentials. A home without account 1's setup re-runs
# setup or logs on with stale credentials, and the failed logons lock the sandbox user out for every
# agent (CreateProcessWithLogonW 1909). Every home must carry account 1's setup unchanged.
foreach ($rel in '.sandbox-secrets\sandbox_users.json', '.sandbox\setup_marker.json') {
  $ref = Join-Path $Homes['1'] $rel
  if (-not (Test-Path -LiteralPath $ref)) { Stop-Dispatch "account 1 has no Windows sandbox setup ($rel); run one Codex command on account 1 first" }
  $mine = Join-Path $codexHome $rel
  if (-not (Test-Path -LiteralPath $mine) -or (Get-FileHash -LiteralPath $mine).Hash -ne (Get-FileHash -LiteralPath $ref).Hash) {
    Stop-Dispatch "account $Account's sandbox setup ($rel) differs from account 1's; copy account 1's .sandbox-secrets and .sandbox\setup_marker.json into $codexHome (see Team routine)"
  }
}
try { $sandboxUsers = @(Get-CimInstance Win32_UserAccount -Filter "LocalAccount=True AND Name LIKE 'CodexSandbox%'" -ErrorAction Stop) }
catch { Stop-Dispatch "could not query the Windows sandbox users: $($_.Exception.Message)" }
if (-not $sandboxUsers.Count) { Stop-Dispatch 'no CodexSandbox* users found; run one Codex command on account 1 to set up the Windows sandbox' }
$locked = @($sandboxUsers | Where-Object { $_.Lockout })
if ($locked.Count) { Stop-Dispatch "Windows sandbox user $($locked.Name -join ', ') is locked out; wait for the lockout to expire before dispatching" }

# Owner rule: both accounts have a 5-hour usage limit; never send work to an account running out.
$usage = & (Join-Path $PSScriptRoot 'usage.ps1') -Account $Account -Model $Model
Write-Host ("usage        account {0}: 5-hour {1}% (resets {2:HH:mm}), weekly {3}% (resets {4:MM-dd HH:mm})" -f $Account, $usage.fiveHourPercent, $usage.fiveHourResets, $usage.weeklyPercent, $usage.weeklyResets)
if ($usage.limitReached) { Stop-Dispatch "account $Account has reached a usage limit" }
if ($null -ne $usage.fiveHourPercent -and $usage.fiveHourPercent -ge $MaxFiveHourPercent) {
  Stop-Dispatch ("account {0} has used {1}% of its 5-hour window (limit for dispatch {2}%); it resets at {3:HH:mm}" -f $Account, $usage.fiveHourPercent, $MaxFiveHourPercent, $usage.fiveHourResets)
}
if ($null -ne $usage.weeklyPercent -and $usage.weeklyPercent -ge $MaxWeeklyPercent) {
  Stop-Dispatch ("account {0} has used {1}% of its weekly window (limit for dispatch {2}%); it resets {3:MM-dd HH:mm}" -f $Account, $usage.weeklyPercent, $MaxWeeklyPercent, $usage.weeklyResets)
}

# --- Ports ---------------------------------------------------------------------------------------
if ($DevPort -eq 4173) { Stop-Dispatch 'port 4173 is reserved for the production preview' }
function Get-Listeners([int]$Port) {
  try { return @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop) }
  catch {
    if ($_.FullyQualifiedErrorId -match 'NotFound' -or $_.CategoryInfo.Category -eq 'ObjectNotFound') { return @() }
    Stop-Dispatch "could not query listeners on port ${Port}: $($_.Exception.Message)"
  }
}
# A listener must be absent, or (for the dev port) a process started from this worktree.
function Test-PortOwner([int]$Port, [bool]$MustBeFree) {
  foreach ($conn in Get-Listeners $Port) {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($conn.OwningProcess)" -ErrorAction SilentlyContinue
    $cmd = if ($proc) { $proc.CommandLine } else { $null }
    if (-not $proc) { Stop-Dispatch "port $Port changed while being checked (pid $($conn.OwningProcess) exited); retry" }
    if ($MustBeFree -or -not $cmd -or $cmd.IndexOf($Worktree + '\', [StringComparison]::OrdinalIgnoreCase) -lt 0) {
      Stop-Dispatch "port $Port is held by pid $($conn.OwningProcess) ($cmd); stop it or choose another -DevPort"
    }
  }
}

# Browser tests are allowed only once both configs really read CHARM_DEV_PORT (CX-05).
$portAware = $true
foreach ($cfg in 'apps\web\playwright.config.ts', 'apps\web\vite.config.ts') {
  $p = Join-Path $Worktree $cfg
  if (-not (Test-Path -LiteralPath $p) -or ((Get-Content -LiteralPath $p -Raw) -notmatch 'process\.env\.CHARM_DEV_PORT')) { $portAware = $false }
}
$e2eRule = if ($portAware) {
  "The Vite dev server for this worktree uses port ${DevPort}: CHARM_DEV_PORT=$DevPort is set in your environment for npm run dev and npm run test:e2e. Never use another port."
} else {
  'This worktree''s Vite and Playwright configs do not read CHARM_DEV_PORT yet, so a dev server or browser test could collide with another checkout''s server on port 5173. Do NOT run npm run dev, npm run test:e2e or playwright; write the tests and report them as "e2e NOT RUN, lead to run".'
}

# --- Reservations (atomic under a machine-wide mutex) --------------------------------------------
$resources = @("worktree:$($Worktree.ToLowerInvariant())", "account:$Account", "devport:$DevPort") + @($Uses | ForEach-Object { "shared:$_" })
function Test-LeaseAlive($Lock) {
  $p = Get-Process -Id $Lock.pid -ErrorAction SilentlyContinue
  if (-not $p) { return $false }
  try { return $p.StartTime.ToUniversalTime().Ticks -eq [long]$Lock.pidStartTicks } catch { return $true }
}
function Get-Clashes([bool]$Prune) {
  if (-not (Test-Path -LiteralPath $LockDir)) { return }
  foreach ($file in Get-ChildItem -LiteralPath $LockDir -Filter '*.json') {
    $lock = Get-Content -LiteralPath $file.FullName -Raw | ConvertFrom-Json
    if (-not (Test-LeaseAlive $lock)) { if ($Prune) { Remove-Item -LiteralPath $file.FullName -Force }; continue }
    $clash = @($lock.resources | Where-Object { $_ -in $resources })
    if ($clash.Count) { Stop-Dispatch "$($lock.taskId) run $($lock.runId) (pid $($lock.pid)) already holds $($clash -join ', ')" }
  }
}

$runId = '{0}-{1}' -f (Get-Date -Format 'yyyyMMdd-HHmmss'), ([guid]::NewGuid().ToString('N').Substring(0, 6))
$log = Join-Path $LogDir "$TaskId-$runId.log"
$report = Join-Path $LogDir "$TaskId-$runId.report.md"
$sandbox = if ($Mode -eq 'review') { 'read-only' } else { 'workspace-write' }

$plan = [ordered]@{
  taskId = $TaskId; runId = $runId; account = $Account; codexHome = $codexHome; worktree = $Worktree; branch = $Branch; head = $state.sha
  mode = $Mode; sandbox = $sandbox; devPort = $DevPort; e2e = $(if ($portAware) { 'allowed' } else { 'blocked (configs not port-aware)' })
  uses = ($Uses -join ','); dirtyStart = [bool]$state.dirty.Count; model = $Model; effort = $Effort; log = $log; report = $report
}

if ($DryRun) {
  Get-Clashes $false
  Test-PortOwner $DevPort $false
  if ($Uses -contains 'preview') { Test-PortOwner 4173 $true }
  $plan.GetEnumerator() | ForEach-Object { '{0,-12} {1}' -f $_.Key, $_.Value } | Write-Host
  Write-Host 'dry run: preflight passed; no state changed and Codex not started.'
  return
}

New-Item -ItemType Directory -Force -Path $LockDir, $LogDir | Out-Null
$mutex = $null
foreach ($name in 'Global\CharmAgentsDispatch', 'Local\CharmAgentsDispatch') {
  try { $mutex = New-Object System.Threading.Mutex($false, $name); break } catch { $mutex = $null }
}
if (-not $mutex) { Stop-Dispatch 'could not create the dispatch mutex' }
try { $acquired = $mutex.WaitOne([TimeSpan]::FromSeconds(60)) } catch [System.Threading.AbandonedMutexException] { $acquired = $true }
if (-not $acquired) { Stop-Dispatch 'another dispatch held the reservation mutex for 60 s' }
$lockFile = Join-Path $LockDir "$TaskId-$runId.json"
try {
  Get-Clashes $true
  Test-PortOwner $DevPort $false
  if ($Uses -contains 'preview') { Test-PortOwner 4173 $true }
  $state = Get-CheckoutState   # recheck under the reservation, immediately before launch
  $me = Get-Process -Id $PID
  [ordered]@{ taskId = $TaskId; runId = $runId; pid = $PID; pidStartTicks = $me.StartTime.ToUniversalTime().Ticks; started = (Get-Date).ToString('o'); resources = $resources } |
    ConvertTo-Json | Set-Content -LiteralPath $lockFile -Encoding utf8
}
finally { $mutex.ReleaseMutex(); $mutex.Dispose() }

$plan.GetEnumerator() | ForEach-Object { '{0,-12} {1}' -f $_.Key, $_.Value } | Write-Host

$footer = @"

---
Environment contract (added by tools/agents/dispatch.ps1; part of the assignment):
- Task $TaskId, run $runId, account $Account, worktree $Worktree, branch $Branch at $($state.sha), sandbox $sandbox, approval policy never, model $Model at $Effort effort.
- $e2eRule
- $(if ($Uses -contains 'preview') { 'You hold the production preview reservation: you may run the playwright.preview.config.ts suite on 127.0.0.1:4173.' } else { 'Do NOT run the production preview suite (playwright.preview.config.ts, port 4173): another agent may own it.' })
- $(if ($Uses -contains 'bambu') { 'You hold the Bambu Studio reservation: you may run the Bambu Studio CLI. Never send anything to a printer.' } else { 'Do NOT run Bambu Studio.' })
- Do NOT run git commands that write (commit, add, stash, reset, checkout, merge, rebase, push): the sandbox cannot write .git and the lead does all Git work. Leave your changes in the working tree; the lead reviews and commits them.$(if ($state.dirty.Count) { ' The worktree already had uncommitted changes or a merge in progress when you started; keep them unless the task says otherwise.' })
- Never push, merge, open or edit PRs or issues, print, change a manufacturing standard, contact external services, or read files outside this worktree except the installed toolchain. These are assignment rules: the sandbox does not enforce all of them, and the lead reviews every diff.
- End with the completion report from docs/development/AGENT_COLLABORATION.md.
"@

# codex exec cannot answer approval prompts, so the policy must be never. Windows PowerShell 5.1
# drops embedded quotes from native arguments, so pass the bare value (Codex treats a value that is
# not valid TOML as a literal string) and verify the effective policy in the log afterwards.
$codexArgs = @('exec', '--ephemeral', '--sandbox', $sandbox, '-c', 'approval_policy=never', '-c', "model_reasoning_effort=$Effort", '-m', $Model, '-C', $Worktree, '-o', $report, '-')

$savedHome = $env:CODEX_HOME; $savedPort = $env:CHARM_DEV_PORT; $savedEncoding = $OutputEncoding
$started = Get-Date
try {
  $env:CODEX_HOME = $codexHome
  $env:CHARM_DEV_PORT = "$DevPort"
  $OutputEncoding = New-Object System.Text.UTF8Encoding $false   # task text reaches Codex as UTF-8
  # Windows PowerShell 5.1 turns every native stderr line into an ErrorRecord; under 'Stop' the
  # first one (Codex's banner) would abort the run. Log stderr as plain text instead.
  $ErrorActionPreference = 'Continue'
  ($task + $footer) | & codex @codexArgs 2>&1 | ForEach-Object { "$_" } | Out-File -LiteralPath $log -Encoding utf8
  $exit = $LASTEXITCODE
}
finally {
  $ErrorActionPreference = 'Stop'
  $env:CODEX_HOME = $savedHome; $env:CHARM_DEV_PORT = $savedPort; $OutputEncoding = $savedEncoding
  Remove-Item -LiteralPath $lockFile -Force -ErrorAction SilentlyContinue
}

Write-Host "codex exit $exit"
Write-Host '--- git status'
& git -C $Worktree status -sb
Write-Host "--- commits since $head"
& git -C $Worktree log --oneline "$($state.sha)..HEAD"
Write-Host "--- report: $report"
$logText = if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log -Raw } else { '' }
if ($logText -notmatch '(?m)^approval:\s*never\s*$') { throw "the log does not show 'approval: never'; Codex may have declined edits. Inspect $log" }
if ($logText -notmatch "(?m)^model:\s*$([regex]::Escape($Model))\s*$" -or $logText -notmatch "(?m)^reasoning effort:\s*$Effort\s*$") { Write-Warning "the log does not confirm model $Model at $Effort effort; inspect $log" }
if ($exit -ne 0) { throw "Codex exited $exit; inspect $log and the worktree before retrying" }
if (-not (Test-Path -LiteralPath $report) -or (Get-Item -LiteralPath $report).Length -eq 0 -or (Get-Item -LiteralPath $report).LastWriteTime -lt $started) {
  throw "Codex wrote no fresh completion report ($report); inspect $log"
}
