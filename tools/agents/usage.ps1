<#
.SYNOPSIS
  Report a Codex account's current usage: the 5-hour window and the weekly window.

.DESCRIPTION
  Runs one minimal Codex request on the account (a few cached tokens), then reads the rate limits
  Codex records in that session file. codex exec --json does not report limits, and --ephemeral runs
  record no session, so this probe is the reliable current reading. Returns an object with
  fiveHourPercent, fiveHourResets, weeklyPercent, weeklyResets and limitReached.

.EXAMPLE
  .\tools\agents\usage.ps1 -Account 2
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('1', '2')][string]$Account,
  [string]$Model = 'gpt-6.3-astra'
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$Homes = @{ '1' = (Join-Path $HOME '.codex'); '2' = (Join-Path $HOME '.codex-account2') }
$codexHome = $Homes[$Account]
$probeDir = Join-Path $HOME '.charm-agents\usage-probe'
New-Item -ItemType Directory -Force -Path $probeDir | Out-Null

$savedHome = $env:CODEX_HOME
$started = Get-Date
try {
  $env:CODEX_HOME = $codexHome
  $ErrorActionPreference = 'Continue'
  'Usage probe. Use no tools and reply OK.' | & codex exec --skip-git-repo-check --sandbox read-only -c model_reasoning_effort=low -m $Model -C $probeDir - 2>&1 | Out-Null
  $exit = $LASTEXITCODE
}
finally { $ErrorActionPreference = 'Stop'; $env:CODEX_HOME = $savedHome }

$session = Get-ChildItem (Join-Path $codexHome 'sessions') -Recurse -Filter '*.jsonl' -ErrorAction SilentlyContinue |
  Where-Object { $_.LastWriteTime -ge $started.AddSeconds(-2) } | Sort-Object LastWriteTime | Select-Object -Last 1
$line = if ($session) { Select-String -LiteralPath $session.FullName -Pattern '"rate_limits"' | Select-Object -Last 1 } else { $null }
if (-not $line) { throw "account ${Account}: no rate limits recorded (codex exit $exit); check the login and try again" }

$r = ($line.Line | ConvertFrom-Json).payload.rate_limits
function Get-Window($w) {
  if (-not $w) { return @{ percent = $null; resets = $null } }
  @{ percent = [double]$w.used_percent; resets = [DateTimeOffset]::FromUnixTimeSeconds([long]$w.resets_at).LocalDateTime }
}
$five = Get-Window $r.primary
$week = Get-Window $r.secondary
[pscustomobject]@{
  account         = $Account
  fiveHourPercent = $five.percent
  fiveHourResets  = $five.resets
  weeklyPercent   = $week.percent
  weeklyResets    = $week.resets
  limitReached    = [bool]$r.rate_limit_reached_type
  readAt          = Get-Date
}
