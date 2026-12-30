[CmdletBinding()]
param(
    [ValidateSet("project", "global")]
    [string]$Scope = "global",

    [ValidateSet("all", "every", "codex", "claude", "antigravity", "opencode", "cursor", "windsurf", "copilot", "cline", "gemini", "universal")]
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
  install.ps1 [-Scope <project|global>] [-Agent <all|every|codex|claude|antigravity|opencode|cursor|windsurf|copilot|cline|gemini|universal>] [-Target <dir>] [-DryRun] [-Upgrade] [-Uninstall] [-Help]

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
} catch {
    Write-Verbose "Unable to force TLS 1.2: $($_.Exception.Message)"
}

$Files = @(
    "SKILL.md",
    "references/discovery-rules.md",
    "references/frontend-crosscheck.md",
    "references/api-inventory-template.md",
    "references/api-test-patterns.md",
    "references/report-template.md",
    "references/ci-workflow-template.yml",
    "references/zero-cli-prompt.md",
    "scripts/README.md",
    "scripts/redact.mjs",
    "scripts/node-json-reporter.mjs",
    "scripts/runner-results.mjs",
    "scripts/aggregate-report.mjs",
    "scripts/render-report.mjs",
    "scripts/validate-artifacts.mjs",
    "scripts/safety-preflight.mjs",
    "scripts/mcp_server.mjs",
    "scripts/bluapi_cli.py"
)

$ScriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
$LocalSkillDir = Join-Path (Split-Path -Parent $ScriptDir) "skills\bluapi"
$UseLocal = ($env:BLUAPI_FORCE_REMOTE -ne "1") -and (Test-Path (Join-Path $LocalSkillDir "SKILL.md"))

$Targets = @()
if ($Target) {
    $Targets += $Target
} elseif ($Scope -eq "project") {
    if ($Agent -in @("all", "every", "codex")) { $Targets += ".codex\skills\bluapi" }
    if ($Agent -in @("all", "every", "claude")) { $Targets += ".claude\skills\bluapi" }
    if ($Agent -in @("all", "every", "antigravity")) { $Targets += ".agent\skills\bluapi" }
    if ($Agent -in @("all", "every", "opencode")) { $Targets += ".opencode\skills\bluapi" }
    if ($Agent -in @("all", "every", "cursor")) { $Targets += ".cursor\skills\bluapi" }
    if ($Agent -in @("all", "every", "windsurf")) { $Targets += ".windsurf\skills\bluapi" }
    if ($Agent -in @("all", "every", "copilot")) { $Targets += ".github\skills\bluapi" }
    if ($Agent -in @("all", "every", "cline")) { $Targets += ".cline\skills\bluapi" }
    if ($Agent -in @("all", "every", "gemini")) { $Targets += ".gemini\skills\bluapi" }
    if ($Agent -in @("all", "every", "universal")) { $Targets += ".agents\skills\bluapi" }
} else {
    $HomeDir = $env:USERPROFILE
    if ($Agent -in @("all", "every", "codex")) { $Targets += (Join-Path $HomeDir ".codex\skills\bluapi") }
    if ($Agent -in @("all", "every", "claude")) { $Targets += (Join-Path $HomeDir ".claude\skills\bluapi") }
    if ($Agent -in @("all", "every", "antigravity")) { $Targets += (Join-Path $HomeDir ".gemini\antigravity\skills\bluapi") }
    if ($Agent -in @("all", "every", "opencode")) { $Targets += (Join-Path $HomeDir ".config\opencode\skills\bluapi") }
    if ($Agent -in @("all", "every", "cursor")) { $Targets += (Join-Path $HomeDir ".cursor\skills\bluapi") }
    if ($Agent -in @("all", "every", "windsurf")) { $Targets += (Join-Path $HomeDir ".codeium\windsurf\skills\bluapi") }
    if ($Agent -in @("all", "every", "copilot")) { $Targets += (Join-Path $HomeDir ".copilot\skills\bluapi") }
    if ($Agent -in @("all", "every", "cline")) { $Targets += (Join-Path $HomeDir ".cline\skills\bluapi") }
    if ($Agent -in @("all", "every", "gemini")) { $Targets += (Join-Path $HomeDir ".gemini\skills\bluapi") }
    if ($Agent -in @("all", "every", "universal")) { $Targets += (Join-Path $HomeDir ".agents\skills\bluapi") }
}

function Write-PreservingEncoding {
    param(
        [string]$FilePath,
        [string]$Content
    )
    $UseBom = $false
    if (Test-Path $FilePath) {
        $Bytes = [System.IO.File]::ReadAllBytes($FilePath)
        if ($Bytes.Length -ge 3 -and $Bytes[0] -eq 0xEF -and $Bytes[1] -eq 0xBB -and $Bytes[2] -eq 0xBF) {
            $UseBom = $true
        }
    }
    $Encoding = [System.Text.UTF8Encoding]::new($UseBom)
    [System.IO.File]::WriteAllText($FilePath, $Content, $Encoding)
}

function Remove-BluapiBlock {
    [CmdletBinding(SupportsShouldProcess = $true)]
    param([string]$FilePath)

    if (-not (Test-Path $FilePath)) { return }
    $AbsPath = (Resolve-Path $FilePath).Path
    $Raw = [System.IO.File]::ReadAllText($AbsPath)
    if ($Raw -notmatch [regex]::Escape("<!-- bluapi:start -->")) { return }

    if ($DryRun) {
        Write-Output "  [dry-run] remove bluapi block from $FilePath"
        return
    }

    $HasCreatedMarker = $Raw -match [regex]::Escape("<!-- bluapi:created -->")
    if ($Raw -match "(?s)^<!-- bluapi:start -->") {
        $Updated = [regex]::Replace($Raw, "(?s)^<!-- bluapi:start -->.*?<!-- bluapi:end -->(\r?\n)?", "")
    } else {
        $Updated = [regex]::Replace($Raw, "(?s)\r?\n<!-- bluapi:start -->.*?<!-- bluapi:end -->", "")
    }

    $CheckEmpty = if ($FilePath -like "*bluapi.mdc") {
        [regex]::Replace($Updated, "(?s)^---.*?---\s*", "")
    } else {
        $Updated
    }

    if ($HasCreatedMarker -and [string]::IsNullOrWhiteSpace($CheckEmpty)) {
        if ($PSCmdlet.ShouldProcess($FilePath, "Remove installer-created instruction file")) {
            Remove-Item -Path $AbsPath -Force
            Write-Output "  [ok] removed installer-created $FilePath"
        }
        return
    }

    if ($PSCmdlet.ShouldProcess($FilePath, "Remove bluapi block")) {
        Write-PreservingEncoding -FilePath $AbsPath -Content $Updated
        Write-Output "  [ok] removed bluapi block from $FilePath"
    }
}

function Sync-BluapiInstructionFile {
    param(
        [string]$FilePath,
        [string]$PathsText,
        [string]$Frontmatter = ""
    )

    if ([string]::IsNullOrEmpty($PathsText)) {
        Remove-BluapiBlock -FilePath $FilePath
        return
    }

    $Exists = Test-Path $FilePath
    $AbsPath = if ($Exists) { (Resolve-Path $FilePath).Path } else { Join-Path (Get-Location).Path $FilePath }
    $Raw = if ($Exists) { [System.IO.File]::ReadAllText($AbsPath) } else { "" }
    $CreatedLine = if ((-not $Exists) -or ($Raw -match [regex]::Escape("<!-- bluapi:created -->"))) { "`n<!-- bluapi:created -->" } else { "" }

    $Block = "<!-- bluapi:start -->$CreatedLine`n" +
        "## bluapi — Evidence-Based API Discovery, Cross-Check & Testing Skill`n" +
        "- Use the ``bluapi`` skill ($PathsText) to discover backend API contracts, cross-check frontend API calls for UI blind spots, generate and run negative/auth API tests, and save honest reports to ``blu-result/bluapi/reports/run test (X).md``.`n" +
        "- Verify all endpoints, payloads, status codes, and auth/ownership rules from source files with ``file:line`` references, and never report unexecuted or failing tests as passing.`n" +
        "<!-- bluapi:end -->"

    if ($DryRun) {
        Write-Output "  [dry-run] sync bluapi block in $FilePath ($PathsText)"
        return
    }

    if ($Exists) {
        if ($Raw -match [regex]::Escape("<!-- bluapi:start -->")) {
            $Updated = [regex]::Replace($Raw, "(?s)<!-- bluapi:start -->.*?<!-- bluapi:end -->", $Block)
            Write-PreservingEncoding -FilePath $AbsPath -Content $Updated
        } else {
            $Sep = if ($Raw.EndsWith("`n")) { "`n" } else { "`n`n" }
            Write-PreservingEncoding -FilePath $AbsPath -Content ($Raw + $Sep + $Block + "`n")
        }
    } else {
        $ParentDir = Split-Path -Parent $AbsPath
        if ($ParentDir -and (-not (Test-Path $ParentDir))) {
            New-Item -ItemType Directory -Path $ParentDir -Force | Out-Null
        }
        Write-PreservingEncoding -FilePath $AbsPath -Content ($Frontmatter + $Block + "`n")
    }
    Write-Output "  [ok] synced $FilePath"
}

function Get-InstalledAgentsMdPath {
    $Items = @()
    if (Test-Path ".codex\skills\bluapi\SKILL.md") { $Items += '`.codex/skills/bluapi/SKILL.md`' }
    if (Test-Path ".agent\skills\bluapi\SKILL.md") { $Items += '`.agent/skills/bluapi/SKILL.md`' }
    if (Test-Path ".opencode\skills\bluapi\SKILL.md") { $Items += '`.opencode/skills/bluapi/SKILL.md`' }
    if (Test-Path ".cursor\skills\bluapi\SKILL.md") { $Items += '`.cursor/skills/bluapi/SKILL.md`' }
    if (Test-Path ".windsurf\skills\bluapi\SKILL.md") { $Items += '`.windsurf/skills/bluapi/SKILL.md`' }
    if (Test-Path ".cline\skills\bluapi\SKILL.md") { $Items += '`.cline/skills/bluapi/SKILL.md`' }
    if (Test-Path ".agents\skills\bluapi\SKILL.md") { $Items += '`.agents/skills/bluapi/SKILL.md`' }
    return ($Items -join ", ")
}

function Get-InstalledClaudeMdPath {
    if (Test-Path ".claude\skills\bluapi\SKILL.md") {
        return '`.claude/skills/bluapi/SKILL.md`'
    }
    return ""
}

function Get-InstalledCopilotMdPath {
    if (Test-Path ".github\skills\bluapi\SKILL.md") {
        return '`.github/skills/bluapi/SKILL.md`'
    }
    return ""
}

function Sync-AllProjectInstructionFile {
    $CursorMdcHeader = "---`ndescription: bluapi API discovery, cross-check & testing rules`nglobs:`nalwaysApply: true`n---`n`n"
    $AgentsPaths = Get-InstalledAgentsMdPath
    $ClaudePaths = Get-InstalledClaudeMdPath
    $CopilotPaths = Get-InstalledCopilotMdPath
    $CursorPaths = if (Test-Path ".cursor\skills\bluapi\SKILL.md") { '`.cursor/skills/bluapi/SKILL.md`' } elseif (-not $Uninstall -and $Agent -eq "every") { '`.agents/skills/bluapi/SKILL.md`' } else { "" }
    $WindsurfPaths = if (Test-Path ".windsurf\skills\bluapi\SKILL.md") { '`.windsurf/skills/bluapi/SKILL.md`' } elseif (-not $Uninstall -and $Agent -eq "every") { '`.agents/skills/bluapi/SKILL.md`' } else { "" }
    $ClinePaths = if (Test-Path ".cline\skills\bluapi\SKILL.md") { '`.cline/skills/bluapi/SKILL.md`' } elseif (-not $Uninstall -and $Agent -eq "every") { '`.agents/skills/bluapi/SKILL.md`' } else { "" }
    $GeminiPaths = if (Test-Path ".gemini\skills\bluapi\SKILL.md") { '`.gemini/skills/bluapi/SKILL.md`' } elseif (-not $Uninstall -and $Agent -eq "every") { '`.agents/skills/bluapi/SKILL.md`' } else { "" }

    if ($AgentsPaths -or (Test-Path "AGENTS.md")) {
        Sync-BluapiInstructionFile -FilePath "AGENTS.md" -PathsText $AgentsPaths
    }
    if ($ClaudePaths -or (Test-Path "CLAUDE.md")) {
        Sync-BluapiInstructionFile -FilePath "CLAUDE.md" -PathsText $ClaudePaths
    }
    if ($CopilotPaths -or (Test-Path ".github\copilot-instructions.md")) {
        Sync-BluapiInstructionFile -FilePath ".github\copilot-instructions.md" -PathsText $CopilotPaths
    }
    if ($CursorPaths -or (Test-Path ".cursor\rules\bluapi.mdc")) {
        Sync-BluapiInstructionFile -FilePath ".cursor\rules\bluapi.mdc" -PathsText $CursorPaths -Frontmatter $CursorMdcHeader
    }
    if ($WindsurfPaths -or (Test-Path ".windsurfrules")) {
        Sync-BluapiInstructionFile -FilePath ".windsurfrules" -PathsText $WindsurfPaths
    }
    if ($ClinePaths -or (Test-Path ".clinerules")) {
        Sync-BluapiInstructionFile -FilePath ".clinerules" -PathsText $ClinePaths
    }
    if ($GeminiPaths -or (Test-Path "GEMINI.md")) {
        Sync-BluapiInstructionFile -FilePath "GEMINI.md" -PathsText $GeminiPaths
    }
}

function Test-BluapiOwnedDir {
    param([string]$Dir)
    $SkillFile = Join-Path $Dir "SKILL.md"
    if (-not (Test-Path $SkillFile)) { return $false }
    $Raw = [System.IO.File]::ReadAllText((Resolve-Path $SkillFile).Path)
    return ($Raw -match '(?m)^name:\s*bluapi\s*$')
}

function Test-DirHasEntry {
    param([string]$Dir)
    if (-not (Test-Path $Dir)) { return $false }
    return ((Get-ChildItem -Path $Dir -Force | Measure-Object).Count -gt 0)
}

if ($Uninstall) {
    foreach ($TargetDir in $Targets) {
        Write-Output "Uninstalling bluapi -> $TargetDir"
        if ((Test-Path $TargetDir) -and (-not (Test-Path $TargetDir -PathType Container))) {
            throw "Refusing to remove '$TargetDir' because it is not a directory."
        }
        if (-not (Test-Path $TargetDir)) {
            Write-Output "  [skip] $TargetDir does not exist"
            continue
        }
        if ((Test-DirHasEntry -Dir $TargetDir) -and (-not (Test-BluapiOwnedDir -Dir $TargetDir))) {
            throw "Refusing to remove non-empty directory '$TargetDir' not owned by bluapi."
        }
        if ($DryRun) {
            Write-Output "  [dry-run] remove $TargetDir"
            continue
        }
        Remove-Item -Path $TargetDir -Recurse -Force
        Write-Output "  [ok] removed $TargetDir"
    }

    if ($Scope -eq "project" -and (-not $Target)) {
        Sync-AllProjectInstructionFile
    }

    Write-Output "Done ($RepoUrl)."
    exit 0
}

foreach ($TargetDir in $Targets) {
    Write-Output "Installing bluapi -> $TargetDir"

    if ((Test-Path $TargetDir) -and (-not (Test-Path $TargetDir -PathType Container))) {
        throw "Target '$TargetDir' exists and is not a directory."
    }

    if ((Test-BluapiOwnedDir -Dir $TargetDir) -and (-not $Upgrade)) {
        Write-Output "  [skip] $TargetDir\SKILL.md already exists (use -Upgrade to overwrite)"
        continue
    }

    if ((Test-DirHasEntry -Dir $TargetDir) -and (-not (Test-BluapiOwnedDir -Dir $TargetDir))) {
        throw "Refusing to overwrite non-empty directory '$TargetDir' not owned by bluapi."
    }

    if ($DryRun) {
        foreach ($RelFile in $Files) {
            $DestFile = Join-Path $TargetDir ($RelFile -replace "/", "\")
            Write-Output "  [dry-run] write $DestFile"
        }
        continue
    }

    $StagingDir = Join-Path ([System.IO.Path]::GetTempPath()) ("bluapi-stage-" + [guid]::NewGuid().ToString("N"))
    $BackupDir = Join-Path ([System.IO.Path]::GetTempPath()) ("bluapi-backup-" + [guid]::NewGuid().ToString("N"))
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

        $HadExisting = Test-Path $TargetDir
        if ($HadExisting) {
            New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null
            Get-ChildItem -Path $TargetDir -Force | Copy-Item -Destination $BackupDir -Recurse -Force
            Remove-Item -Path $TargetDir -Recurse -Force
        }

        try {
            New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
            Get-ChildItem -Path $StagingDir -Force | Copy-Item -Destination $TargetDir -Recurse -Force
        } catch {
            if (Test-Path $TargetDir) { Remove-Item -Path $TargetDir -Recurse -Force -ErrorAction SilentlyContinue }
            if ($HadExisting -and (Test-Path $BackupDir)) {
                New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
                Get-ChildItem -Path $BackupDir -Force | Copy-Item -Destination $TargetDir -Recurse -Force
            }
            throw
        }

        foreach ($RelFile in $Files) {
            $DestFile = Join-Path $TargetDir ($RelFile -replace "/", "\")
            Write-Output "  [ok] $DestFile"
        }
    } finally {
        if (Test-Path $StagingDir) { Remove-Item -Path $StagingDir -Recurse -Force -ErrorAction SilentlyContinue }
        if (Test-Path $BackupDir) { Remove-Item -Path $BackupDir -Recurse -Force -ErrorAction SilentlyContinue }
    }
}

if ($Scope -eq "project" -and (-not $Target)) {
    Write-Output "Syncing project agent instruction files..."
    Sync-AllProjectInstructionFile
}

Write-Output "Done ($RepoUrl)."
