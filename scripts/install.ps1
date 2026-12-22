[CmdletBinding()]
param(
    [ValidateSet("project", "global")]
    [string]$Scope = "global",

    [ValidateSet("all", "codex", "claude", "antigravity", "opencode", "universal")]
    [string]$Agent = "all",

    [string]$Target = "",

    [switch]$DryRun,
    [switch]$Upgrade,
    [switch]$Uninstall,
    [switch]$Help
)

$ErrorActionPreference = "Stop"

$RepoUrl = "https://github.com/YotaGod/bluapi"
$RepoRawBase = if ($env:BLUAPI_RAW_BASE) { $env:BLUAPI_RAW_BASE } else { "https://raw.githubusercontent.com/YotaGod/bluapi/main" }

if ($Help) {
    Write-Output @"
bluapi installer (Windows PowerShell)

Usage:
  install.ps1 [-Scope <project|global>] [-Agent <all|codex|claude|antigravity|opencode|universal>] [-Target <dir>] [-DryRun] [-Upgrade] [-Uninstall] [-Help]

Options:
  -Scope      Install into current project or user home (default: global)
  -Agent      Target AI agent directory (default: all)
  -Target     Install into a custom target directory (overrides -Agent)
  -DryRun     Show planned actions without writing files
  -Upgrade    Overwrite existing bluapi skill files and clean stale files
  -Uninstall  Remove installed bluapi skill files for selected scope/agent
  -Help       Show this help message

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
    "references/api-inventory-template.md"
)

$ScriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
$LocalSkillDir = Join-Path (Split-Path -Parent $ScriptDir) "skills\bluapi"
$UseLocal = ($env:BLUAPI_FORCE_REMOTE -ne "1") -and (Test-Path (Join-Path $LocalSkillDir "SKILL.md"))

$Targets = @()
if ($Target) {
    $Targets += $Target
} elseif ($Scope -eq "project") {
    if ($Agent -eq "all" -or $Agent -eq "codex") { $Targets += ".codex\skills\bluapi" }
    if ($Agent -eq "all" -or $Agent -eq "claude") { $Targets += ".claude\skills\bluapi" }
    if ($Agent -eq "all" -or $Agent -eq "antigravity") { $Targets += ".agent\skills\bluapi" }
    if ($Agent -eq "all" -or $Agent -eq "opencode") { $Targets += ".opencode\skills\bluapi" }
    if ($Agent -eq "all" -or $Agent -eq "universal") { $Targets += ".agents\skills\bluapi" }
} else {
    $HomeDir = $env:USERPROFILE
    if ($Agent -eq "all" -or $Agent -eq "codex") { $Targets += (Join-Path $HomeDir ".codex\skills\bluapi") }
    if ($Agent -eq "all" -or $Agent -eq "claude") { $Targets += (Join-Path $HomeDir ".claude\skills\bluapi") }
    if ($Agent -eq "all" -or $Agent -eq "antigravity") { $Targets += (Join-Path $HomeDir ".gemini\antigravity\skills\bluapi") }
    if ($Agent -eq "all" -or $Agent -eq "opencode") { $Targets += (Join-Path $HomeDir ".config\opencode\skills\bluapi") }
    if ($Agent -eq "all" -or $Agent -eq "universal") { $Targets += (Join-Path $HomeDir ".agents\skills\bluapi") }
}

function Remove-BluapiInstructionBlock {
    param([string]$FilePath)

    if (-not (Test-Path $FilePath)) { return }
    $Raw = Get-Content -Raw -Path $FilePath
    if ($Raw -notmatch [regex]::Escape("<!-- bluapi:start -->")) { return }

    if ($DryRun) {
        Write-Output "  [dry-run] remove bluapi block from $FilePath"
        return
    }

    $Updated = [regex]::Replace($Raw, "(?s)\r?\n?<!-- bluapi:start -->.*?<!-- bluapi:end -->\r?\n?", "`n")
    Set-Content -Path $FilePath -Value $Updated.TrimStart("`r", "`n") -Encoding UTF8
    Write-Output "  [ok] removed bluapi block from $FilePath"
}

function Add-BluapiInstructionBlock {
    param(
        [string]$FilePath,
        [string]$PathsText
    )

    $MarkerStart = "<!-- bluapi:start -->"
    $Block = @"
<!-- bluapi:start -->
## bluapi — Evidence-Based API Discovery & Contract Mapping Skill
- Use the ``bluapi`` skill ($PathsText) when discovering backend REST/GraphQL endpoints and mapping verified API contracts.
- Verify all endpoints, payloads, status codes, and auth rules directly from source files with ``file:line`` references, mark unconfirmable details as ``"unverified"``, and write the inventory to ``blu-result/bluapi/api-inventory.md``.
<!-- bluapi:end -->
"@

    if ((Test-Path $FilePath) -and ((Get-Content -Raw $FilePath) -match [regex]::Escape($MarkerStart))) {
        if (-not $Upgrade) {
            Write-Output "  [skip] $FilePath already contains bluapi block"
            return
        }
        Remove-BluapiInstructionBlock -FilePath $FilePath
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

if ($Uninstall) {
    foreach ($TargetDir in $Targets) {
        Write-Output "Uninstalling bluapi -> $TargetDir"
        if (-not (Test-Path $TargetDir)) {
            Write-Output "  [skip] $TargetDir does not exist"
            continue
        }
        if ($DryRun) {
            Write-Output "  [dry-run] remove $TargetDir"
            continue
        }
        Remove-Item -Path $TargetDir -Recurse -Force
        Write-Output "  [ok] removed $TargetDir"
    }

    if ($Scope -eq "project" -and (-not $Target)) {
        if ($Agent -eq "all" -or $Agent -eq "codex" -or $Agent -eq "antigravity" -or $Agent -eq "opencode" -or $Agent -eq "universal") {
            Remove-BluapiInstructionBlock -FilePath "AGENTS.md"
        }
        if ($Agent -eq "all" -or $Agent -eq "claude") {
            Remove-BluapiInstructionBlock -FilePath "CLAUDE.md"
        }
    }

    Write-Output "Done ($RepoUrl)."
    exit 0
}

foreach ($TargetDir in $Targets) {
    Write-Output "Installing bluapi -> $TargetDir"

    if ((Test-Path (Join-Path $TargetDir "SKILL.md")) -and (-not $Upgrade)) {
        Write-Output "  [skip] $TargetDir\SKILL.md already exists (use -Upgrade to overwrite)"
        continue
    }

    if ($DryRun) {
        foreach ($RelFile in $Files) {
            $DestFile = Join-Path $TargetDir ($RelFile -replace "/", "\")
            Write-Output "  [dry-run] write $DestFile"
        }
        continue
    }

    $StagingDir = Join-Path ([System.IO.Path]::GetTempPath()) ("bluapi-" + [guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Path $StagingDir -Force | Out-Null

    try {
        foreach ($RelFile in $Files) {
            $StageFile = Join-Path $StagingDir ($RelFile -replace "/", "\")
            $StageParent = Split-Path -Parent $StageFile
            if (-not (Test-Path $StageParent)) {
                New-Item -ItemType Directory -Path $StageParent -Force | Out-Null
            }

            if ($UseLocal) {
                $SrcFile = Join-Path $LocalSkillDir ($RelFile -replace "/", "\")
                Copy-Item -Path $SrcFile -Destination $StageFile -Force
            } else {
                $Url = "$RepoRawBase/skills/bluapi/$RelFile"
                Invoke-WebRequest -Uri $Url -OutFile $StageFile -UseBasicParsing
            }

            if (-not (Test-Path $StageFile) -or ((Get-Item $StageFile).Length -eq 0)) {
                throw "Staged file missing or empty: $RelFile"
            }
        }

        if (-not (Test-Path (Join-Path $StagingDir "SKILL.md"))) {
            throw "Staged SKILL.md verification failed"
        }

        if ((Test-Path $TargetDir) -and $Upgrade) {
            $RefsDir = Join-Path $TargetDir "references"
            if (Test-Path $RefsDir) { Remove-Item -Path $RefsDir -Recurse -Force }
            $OldSkill = Join-Path $TargetDir "SKILL.md"
            if (Test-Path $OldSkill) { Remove-Item -Path $OldSkill -Force }
        }

        if (-not (Test-Path $TargetDir)) {
            New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
        }

        Copy-Item -Path (Join-Path $StagingDir "*") -Destination $TargetDir -Recurse -Force
        foreach ($RelFile in $Files) {
            $DestFile = Join-Path $TargetDir ($RelFile -replace "/", "\")
            Write-Output "  [ok] $DestFile"
        }
    } finally {
        if (Test-Path $StagingDir) {
            Remove-Item -Path $StagingDir -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}

if ($Scope -eq "project" -and (-not $Target)) {
    Write-Output "Updating project agent instruction files..."
    if ($Agent -eq "all" -or $Agent -eq "codex" -or $Agent -eq "antigravity" -or $Agent -eq "opencode" -or $Agent -eq "universal") {
        $AgentsPaths = @()
        if ($Agent -eq "all" -or $Agent -eq "codex") { $AgentsPaths += '``.codex/skills/bluapi/SKILL.md``' }
        if ($Agent -eq "all" -or $Agent -eq "antigravity") { $AgentsPaths += '``.agent/skills/bluapi/SKILL.md``' }
        if ($Agent -eq "all" -or $Agent -eq "opencode") { $AgentsPaths += '``.opencode/skills/bluapi/SKILL.md``' }
        if ($Agent -eq "all" -or $Agent -eq "universal") { $AgentsPaths += '``.agents/skills/bluapi/SKILL.md``' }
        Add-BluapiInstructionBlock -FilePath "AGENTS.md" -PathsText ($AgentsPaths -join ", ")
    }
    if ($Agent -eq "all" -or $Agent -eq "claude") {
        Add-BluapiInstructionBlock -FilePath "CLAUDE.md" -PathsText '``.claude/skills/bluapi/SKILL.md``'
    }
}

Write-Output "Done ($RepoUrl)."
