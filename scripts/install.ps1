[CmdletBinding()]
param(
    [ValidateSet("project", "global")]
    [string]$Scope = "global",

    [ValidateSet("all", "codex", "claude", "antigravity")]
    [string]$Agent = "all",

    [switch]$DryRun,
    [switch]$Upgrade,
    [switch]$Help
)

$ErrorActionPreference = "Stop"

$RepoUrl = "https://github.com/YotaGod/bluapi"
$RepoRawBase = "https://raw.githubusercontent.com/YotaGod/bluapi/main"

if ($Help) {
    Write-Output @"
bluapi installer (Windows PowerShell)

Usage:
  install.ps1 [-Scope <project|global>] [-Agent <all|codex|claude|antigravity>] [-DryRun] [-Upgrade] [-Help]

Options:
  -Scope    Install into current project or user home (default: global)
  -Agent    Target AI agent directory (default: all)
  -DryRun   Show planned actions without writing files
  -Upgrade  Overwrite existing bluapi skill files
  -Help     Show this help message

Repository:
  $RepoUrl
"@
    exit 0
}

try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch {}

$Files = @(
    "SKILL.md",
    "references/discovery-rules.md",
    "references/api-test-patterns.md",
    "references/report-template.md"
)

$ScriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
$LocalSkillDir = Join-Path (Split-Path -Parent $ScriptDir) "skills\bluapi"
$UseLocal = Test-Path (Join-Path $LocalSkillDir "SKILL.md")

$Targets = @()
if ($Scope -eq "project") {
    if ($Agent -eq "all" -or $Agent -eq "codex") { $Targets += ".codex\skills\bluapi" }
    if ($Agent -eq "all" -or $Agent -eq "claude") { $Targets += ".claude\skills\bluapi" }
    if ($Agent -eq "all" -or $Agent -eq "antigravity") { $Targets += ".agent\skills\bluapi" }
} else {
    $HomeDir = $env:USERPROFILE
    if ($Agent -eq "all" -or $Agent -eq "codex") { $Targets += (Join-Path $HomeDir ".codex\skills\bluapi") }
    if ($Agent -eq "all" -or $Agent -eq "claude") { $Targets += (Join-Path $HomeDir ".claude\skills\bluapi") }
    if ($Agent -eq "all" -or $Agent -eq "antigravity") { $Targets += (Join-Path $HomeDir ".gemini\antigravity\skills\bluapi") }
}

foreach ($TargetDir in $Targets) {
    Write-Output "Installing bluapi -> $TargetDir"

    if ((Test-Path $TargetDir) -and (-not $Upgrade)) {
        Write-Output "  [skip] $TargetDir already exists (use -Upgrade to overwrite)"
        continue
    }

    foreach ($RelFile in $Files) {
        $DestFile = Join-Path $TargetDir ($RelFile -replace "/", "\")
        $DestParent = Split-Path -Parent $DestFile

        if ($DryRun) {
            Write-Output "  [dry-run] write $DestFile"
            continue
        }

        if (-not (Test-Path $DestParent)) {
            New-Item -ItemType Directory -Path $DestParent -Force | Out-Null
        }

        if ($UseLocal) {
            $SrcFile = Join-Path $LocalSkillDir ($RelFile -replace "/", "\")
            Copy-Item -Path $SrcFile -Destination $DestFile -Force
        } else {
            $Url = "$RepoRawBase/skills/bluapi/$RelFile"
            Invoke-WebRequest -Uri $Url -OutFile $DestFile -UseBasicParsing
        }

        Write-Output "  [ok] $DestFile"
    }
}

function Add-BluapiInstructionBlock {
    param([string]$FilePath)

    $MarkerStart = "<!-- bluapi:start -->"
    $Block = @"
<!-- bluapi:start -->
## bluapi — Evidence-Based API Discovery & Testing Skill
- Use the ``bluapi`` skill (``.codex/skills/bluapi/SKILL.md``, ``.claude/skills/bluapi/SKILL.md``, or ``.agent/skills/bluapi/SKILL.md``) when discovering, generating, or running REST/GraphQL API tests.
- Verify all endpoints, payloads, status codes, and auth rules directly from source files, run tests with live verbose output, ensure ``.bluapi/`` is in ``.gitignore``, and save numbered reports to ``.bluapi/reports/run test (X).md``.
<!-- bluapi:end -->
"@

    if ((Test-Path $FilePath) -and ((Get-Content -Raw $FilePath) -match [regex]::Escape($MarkerStart))) {
        Write-Output "  [skip] $FilePath already contains bluapi block"
        return
    }

    if ($DryRun) {
        Write-Output "  [dry-run] append bluapi block to $FilePath"
        return
    }

    if (Test-Path $FilePath) {
        Add-Content -Path $FilePath -Value "`n$Block" -Encoding UTF8
    } else {
        Set-Content -Path $FilePath -Value $Block -Encoding UTF8
    }
    Write-Output "  [ok] updated $FilePath"
}

if ($Scope -eq "project") {
    Write-Output "Updating project agent instruction files..."
    Add-BluapiInstructionBlock -FilePath "AGENTS.md"
    Add-BluapiInstructionBlock -FilePath "CLAUDE.md"
}

Write-Output "Done ($RepoUrl)."
