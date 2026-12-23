#!/usr/bin/env python3
"""Static QA validation for bluapi v3.7.0 (frontmatter, references, scripts, templates, installers, modes, and fixtures)."""

from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent.parent
SKILL_DIR = ROOT / "skills" / "bluapi"
SKILL_MD = SKILL_DIR / "SKILL.md"
README_MD = ROOT / "README.md"
CHANGELOG_MD = ROOT / "CHANGELOG.md"
SCENARIO_MD = ROOT / "tests" / "scenarios" / "api-discovery-and-inventory.md"
INSTALL_SH = ROOT / "scripts" / "install.sh"
INSTALL_PS1 = ROOT / "scripts" / "install.ps1"
FIXTURE_DIR = ROOT / "tests" / "fixtures" / "express-sample"

NAME_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
ALLOWED_TEST_STATUSES = {"PASS", "FAIL", "BLOCKED", "unverified", "partial", "N/A"}
EXPECTED_MODES = ("discovery-only", "crosscheck-only", "generate-only", "full-run")


def parse_frontmatter(text: str) -> dict:
    match = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n", text, re.DOTALL)
    if not match:
        raise ValueError("SKILL.md missing YAML frontmatter")
    raw = match.group(1)
    data: dict = {}
    current_map = None
    for line in raw.splitlines():
        if not line.strip():
            continue
        if line.startswith("  ") and current_map is not None:
            k, v = line.strip().split(":", 1)
            data[current_map][k.strip()] = v.strip().strip('"').strip("'")
        else:
            k, v = line.split(":", 1)
            key = k.strip()
            val = v.strip().strip('"').strip("'")
            if val == "":
                data[key] = {}
                current_map = key
            else:
                data[key] = val
                current_map = None
    return data


def validate_skill_and_references() -> list[str]:
    errors = []
    text = SKILL_MD.read_text(encoding="utf-8")
    fm = parse_frontmatter(text)

    name = fm.get("name", "")
    if name != "bluapi" or not NAME_RE.match(name) or len(name) > 64:
        errors.append(f"Invalid SKILL.md name: {name!r}")

    desc = fm.get("description", "")
    if not desc or len(desc) > 1024:
        errors.append(f"Invalid SKILL.md description length: {len(desc)}")

    meta = fm.get("metadata", {})
    if not isinstance(meta, dict) or not meta.get("version") or not meta.get("author"):
        errors.append("SKILL.md metadata must include string 'version' and 'author'")
    elif any(not isinstance(v, str) for v in meta.values()):
        errors.append("SKILL.md metadata values must be strings")
    else:
        version = meta["version"]
        if f"## [{version}]" not in CHANGELOG_MD.read_text(encoding="utf-8"):
            errors.append(f"CHANGELOG.md missing entry for SKILL.md version {version}")
        if f"v{version}" not in SCENARIO_MD.read_text(encoding="utf-8"):
            errors.append(f"Scenario file missing current version v{version}")

    for link_match in re.finditer(r"\[[^\]]+\]\(([^)]+)\)", text):
        rel_target = link_match.group(1)
        if rel_target.startswith(("http://", "https://", "#")):
            continue
        target_path = (SKILL_DIR / rel_target).resolve()
        if not target_path.exists() or target_path.stat().st_size == 0:
            errors.append(f"Broken or empty relative link in SKILL.md: {rel_target}")

    for ref in (SKILL_DIR / "references").glob("*.md"):
        if ref.stat().st_size == 0:
            errors.append(f"Empty reference file: {ref.relative_to(ROOT)}")

    scripts_dir = SKILL_DIR / "scripts"
    for req_script in ("README.md", "redact.mjs", "node-json-reporter.mjs", "runner-results.mjs", "aggregate-report.mjs", "render-report.mjs", "validate-artifacts.mjs", "safety-preflight.mjs", "mcp_server.mjs", "bluapi_cli.py"):
        sp = scripts_dir / req_script
        if not sp.exists() or sp.stat().st_size == 0:
            errors.append(f"Missing or empty skill helper script: {sp.relative_to(ROOT)}")

    if not (SKILL_DIR / "references" / "zero-cli-prompt.md").exists():
        errors.append("Missing skills/bluapi/references/zero-cli-prompt.md")
    if not (ROOT / "docs" / "copy-paste-prompt.md").exists():
        errors.append("Missing docs/copy-paste-prompt.md")

    patterns_headings = re.findall(r"^## (\d+)\.\s+", (SKILL_DIR / "references" / "api-test-patterns.md").read_text(encoding="utf-8"), re.MULTILINE)
    if len(patterns_headings) != len(set(patterns_headings)):
        errors.append(f"Duplicate numbered headings in api-test-patterns.md: {patterns_headings}")

    for forbidden in ("page.goto(", "browser_subagent", "maestro test"):
        if forbidden in text.lower():
            errors.append(f"Forbidden UI/browser instruction in SKILL.md: {forbidden}")

    inv_tpl = (SKILL_DIR / "references" / "api-inventory-template.md").read_text(encoding="utf-8")
    for req_sec in ("## Runtime Context", "## Endpoint Index", "## Frontend API Call Cross-Check", "## OpenAPI / Swagger Contract Diff", "## GraphQL Operations", "## Removed / Moved Endpoints", "Fully Verified Endpoints"):
        if req_sec not in inv_tpl:
            errors.append(f"api-inventory-template.md missing required section/metric: {req_sec}")

    rep_tpl = (SKILL_DIR / "references" / "report-template.md").read_text(encoding="utf-8")
    for req_sec in ("## Metadata", "## Target Safety Preflight", "## Endpoint & UI Cross-Check Summary", "## Per-Endpoint Results Matrix", "## Failure & Error Details", "## Flaky Tests", "## Regression Delta", "## Raw Runner Output (Redacted)", "Fully Verified Endpoints", "UI Mismatch Verification", "No Tests Collected", "Runner Failure", "All Tests Skipped", "No Required Tests Executed", "Required Tests Executed", "Required Tests Passed", "Unmapped Tests Passed", "Unmapped Tests Failed", "Unmapped Tests Skipped", "SKIP (explicit skip; not executed)", "SKIP (TODO; not executed)", "unverified (missing from runner output)"):
        if req_sec not in rep_tpl:
            errors.append(f"report-template.md missing required section/metric: {req_sec}")

    if "Test Naming & Mapping Contract" not in text:
        errors.append("SKILL.md missing Test Naming & Mapping Contract")
    if "suite/`describe` container events" not in text:
        errors.append("SKILL.md missing suite/describe container exclusion rule")

    readme_text = README_MD.read_text(encoding="utf-8")
    for mode in EXPECTED_MODES:
        if mode not in text:
            errors.append(f"SKILL.md missing execution mode: {mode}")
        if mode not in readme_text:
            errors.append(f"README.md missing execution mode: {mode}")

    return errors


def validate_no_stale_claims() -> list[str]:
    errors = []
    targets = [
        README_MD,
        CHANGELOG_MD,
        SKILL_DIR,
        ROOT / "scripts",
        ROOT / "tests" / "scenarios",
    ]
    forbidden_phrases = (
        "while repository is private",
        "once repository is public",
        ".bluapi/",
    )
    for entry in targets:
        files = [entry] if entry.is_file() else list(entry.rglob("*"))
        for f in files:
            if not f.is_file():
                continue
            content = f.read_text(encoding="utf-8", errors="ignore").lower()
            for phrase in forbidden_phrases:
                if phrase in content:
                    errors.append(f"Stale phrase/path '{phrase}' found in {f.relative_to(ROOT)}")
    return errors


def validate_installer_file_lists() -> list[str]:
    errors = []
    actual_files = sorted(
        p.relative_to(SKILL_DIR).as_posix()
        for p in SKILL_DIR.rglob("*")
        if p.is_file() and (p.name == "SKILL.md" or p.parts[-2] in ("references", "scripts") or "references" in p.parts or "scripts" in p.parts)
    )

    sh_text = INSTALL_SH.read_text(encoding="utf-8")
    sh_match = re.search(r"FILES=\(\s*(.*?)\s*\)", sh_text, re.DOTALL)
    if not sh_match:
        errors.append("Could not parse FILES=() in scripts/install.sh")
    else:
        sh_files = sorted(re.findall(r'"([^"]+)"', sh_match.group(1)))
        if sh_files != actual_files:
            errors.append(f"install.sh FILES mismatch: {sh_files} != {actual_files}")

    ps1_text = INSTALL_PS1.read_text(encoding="utf-8")
    ps1_match = re.search(r"\$Files\s*=\s*@\((.*?)\)", ps1_text, re.DOTALL)
    if not ps1_match:
        errors.append("Could not parse $Files = @(...) in scripts/install.ps1")
    else:
        ps1_files = sorted(re.findall(r'"([^"]+)"', ps1_match.group(1)))
        if ps1_files != actual_files:
            errors.append(f"install.ps1 $Files mismatch: {ps1_files} != {actual_files}")

    return errors


def validate_fixture_inventory() -> list[str]:
    errors = []
    inv = FIXTURE_DIR / "expected-inventory.md"
    test_file = FIXTURE_DIR / "tests" / "api" / "notes.api.test.mjs"
    if not inv.exists():
        return ["Missing tests/fixtures/express-sample/expected-inventory.md"]
    if not test_file.exists():
        return ["Missing tests/fixtures/express-sample/tests/api/notes.api.test.mjs"]

    text = inv.read_text(encoding="utf-8")
    test_text = test_file.read_text(encoding="utf-8")
    actual_ids = re.findall(r"^test\('(T-\d{3})\b", test_text, re.MULTILINE)
    if len(actual_ids) != len(set(actual_ids)):
        errors.append("Duplicate T-xxx IDs found in notes.api.test.mjs")
    actual_test_count = len(actual_ids)
    scenario_text = SCENARIO_MD.read_text(encoding="utf-8")
    if f"{actual_test_count} " not in scenario_text and f"{actual_test_count} order-independent" not in scenario_text:
        errors.append(f"Scenario test count does not match actual fixture test count ({actual_test_count})")
    patterns_text = (SKILL_DIR / "references" / "api-test-patterns.md").read_text(encoding="utf-8")
    if f"{actual_test_count}-case suite" not in patterns_text:
        errors.append(f"api-test-patterns.md missing '{actual_test_count}-case suite' reference")
    if "Test Naming & ID Mapping Contract" not in patterns_text:
        errors.append("api-test-patterns.md missing Test Naming & ID Mapping Contract")
    for title in re.findall(r"\btest\('([^']+)'", patterns_text):
        if not re.match(r"^T-\d{3}\b", title):
            errors.append(f"api-test-patterns.md test title missing T-xxx prefix: {title}")
    for title in re.findall(r"\bit\('([^']+)'", patterns_text):
        if not re.match(r"^T-\d{3}\b", title):
            errors.append(f"api-test-patterns.md it() title missing T-xxx prefix: {title}")
    pytest_defs = re.findall(r"^def (test_[A-Za-z0-9_]+)\(", patterns_text, re.MULTILINE)
    if not pytest_defs:
        errors.append("api-test-patterns.md missing pytest examples")
    for fn in pytest_defs:
        if not re.match(r"^test_T_\d{3}_", fn):
            errors.append(f"api-test-patterns.md pytest function missing T_xxx mapping prefix: {fn}")
    go_subtests = re.findall(r't\.Run\("([^"]+)"', patterns_text)
    if not go_subtests:
        errors.append("api-test-patterns.md missing Go t.Run subtest example")
    for subtest in go_subtests:
        if not re.match(r"^T-\d{3}\b", subtest):
            errors.append(f"api-test-patterns.md Go subtest missing T-xxx prefix: {subtest}")

    for req_col in ("Test IDs", "Test Status", "Mapped Test ID", "Severity", "Confidence", "## Runtime Context"):
        if req_col not in text:
            errors.append(f"expected-inventory.md missing required column/section: {req_col}")

    ep_section = re.search(r"## Endpoint Index\s*(.*?)\s*## Frontend API Call Cross-Check", text, re.DOTALL)
    if ep_section:
        for line in ep_section.group(1).splitlines():
            if not line.startswith("| `EP-"):
                continue
            cols = [c.strip() for c in line.strip("|").split("|")]
            if len(cols) >= 8:
                status_val = cols[7].strip("`")
                if status_val not in ALLOWED_TEST_STATUSES:
                    errors.append(f"Invalid Test Status '{status_val}' in expected-inventory.md")

    for tid in set(re.findall(r"T-\d{3}", text)):
        if tid not in test_text:
            errors.append(f"Test ID '{tid}' in expected-inventory.md not found in notes.api.test.mjs")

    env_match = re.search(r"\*\*Required Environment Variables:\*\*\s*([^\n]+)", text)
    if env_match:
        src_combined = "\n".join(p.read_text(encoding="utf-8") for p in (FIXTURE_DIR / "src").rglob("*.js"))
        for var in re.findall(r"`([A-Z][A-Z0-9_]+)`", env_match.group(1)):
            if var not in src_combined:
                errors.append(f"Env var '{var}' listed in expected-inventory.md is not read in fixture src/")

    for m in re.finditer(r"`((?:src/|frontend/|\.?env\.example|package\.json)[^`:\s]*):(\d+)(?:-\d+)?`", text):
        rel_file, line_str = m.group(1), m.group(2)
        target = FIXTURE_DIR / rel_file
        if not target.exists():
            errors.append(f"Fixture citation points to missing file: {rel_file}")
            continue
        line_num = int(line_str)
        total_lines = len(target.read_text(encoding="utf-8").splitlines())
        if line_num < 1 or line_num > total_lines:
            errors.append(f"Fixture citation {rel_file}:{line_num} out of range (1..{total_lines})")

    demo_text = (FIXTURE_DIR / "run-demo.mjs").read_text(encoding="utf-8")
    ep3_match = re.search(r"\| \\`EP-003\\` \|[^\n]+", demo_text)
    if not ep3_match or "200 isolation:" not in ep3_match.group(0):
        errors.append("run-demo.mjs EP-003 matrix row must place T-018 in Other as '200 isolation', not 403")
    for req_token in ("requiredTestIds", "No Tests Collected", "todoTestIds", "STATIC_UNVERIFIED_ITEMS.length", "skipTestIds", "normalizeRunnerResults", "indexRunnerResults", "aggregateReport", "renderInventory", "renderReport", "nextReportInfo", "computeRegressionDelta", "validateArtifacts", "checkTargetSafety"):
        if req_token not in demo_text:
            errors.append(f"run-demo.mjs missing required v3.5.0 invariant: {req_token}")

    render_text = (SKILL_DIR / "scripts" / "render-report.mjs").read_text(encoding="utf-8")
    for req_token in ("safeFence", "safeInline", "SKIP (explicit skip; not executed; prevents PASS)", "SKIP (TODO; not executed; prevents PASS)", "unverified (missing from runner output; prevents PASS)", "Required Tests Executed", "Required Tests Passed", "Unmapped Tests Passed", "Unmapped Tests Failed", "Unmapped Tests Skipped", "Observed (not accepted)", "&lt;", "&gt;", "&amp;"):
        if req_token not in render_text:
            errors.append(f"skills/bluapi/scripts/render-report.mjs missing required invariant: {req_token}")

    gql_dir = ROOT / "tests" / "fixtures" / "graphql-openapi-sample"
    for req_gql in ("openapi.json", "src/server.mjs", "tests/api/graphql-openapi.api.test.mjs", "run-fixture.mjs"):
        if not (gql_dir / req_gql).exists():
            errors.append(f"Missing GraphQL/OpenAPI fixture file: {req_gql}")

    py_dir = ROOT / "tests" / "fixtures" / "python-sample"
    for req_py in ("server.py", "test_api.py", "bluapi-run.json", "run_fixture.py"):
        if not (py_dir / req_py).exists():
            errors.append(f"Missing Python fixture file: {req_py}")

    if "generateArtifactsFromConfig" not in render_text:
        errors.append("render-report.mjs missing generateArtifactsFromConfig CLI pipeline")

    agg_text = (SKILL_DIR / "scripts" / "aggregate-report.mjs").read_text(encoding="utf-8")
    for req_token in ("fullyVerified < endpoints.length", "normalizedUnmapped.length > 0", "All Tests Skipped", "No Required Tests Executed", "observedNote"):
        if req_token not in agg_text:
            errors.append(f"skills/bluapi/scripts/aggregate-report.mjs missing required invariant: {req_token}")

    runner_text = (SKILL_DIR / "scripts" / "runner-results.mjs").read_text(encoding="utf-8")
    for req_token in ("Duplicate test ID", "entry?.kind === 'suite'"):
        if req_token not in runner_text:
            errors.append(f"skills/bluapi/scripts/runner-results.mjs missing required invariant: {req_token}")

    redact_text = (SKILL_DIR / "scripts" / "redact.mjs").read_text(encoding="utf-8")
    for req_token in ("isSensitiveKeyName", "scanEscapedString", "scanEscapedJsonValue", "redactEscapedJsonSensitiveValues", "redactSingleQuotedJsonSensitiveValues"):
        if req_token not in redact_text:
            errors.append(f"skills/bluapi/scripts/redact.mjs missing required redaction helper: {req_token}")

    reporter_text = (SKILL_DIR / "scripts" / "node-json-reporter.mjs").read_text(encoding="utf-8")
    for req_token in ("details?.type === 'suite'", "kind: 'test'"):
        if req_token not in reporter_text:
            errors.append(f"skills/bluapi/scripts/node-json-reporter.mjs missing required suite filter: {req_token}")
    wrapper_text = (FIXTURE_DIR / "json-reporter.mjs").read_text(encoding="utf-8")
    if "node-json-reporter.mjs" not in wrapper_text:
        errors.append("express-sample/json-reporter.mjs must re-export skills/bluapi/scripts/node-json-reporter.mjs")
    if not (FIXTURE_DIR / "test-redaction.mjs").exists() or not (FIXTURE_DIR / "test-reporter.mjs").exists() or not (ROOT / "tests" / "test-helpers.mjs").exists():
        errors.append("Missing test-redaction.mjs, test-reporter.mjs, or tests/test-helpers.mjs")
    return errors


def main() -> int:
    all_errors = []
    all_errors.extend(validate_skill_and_references())
    all_errors.extend(validate_no_stale_claims())
    all_errors.extend(validate_installer_file_lists())
    all_errors.extend(validate_fixture_inventory())

    if all_errors:
        for err in all_errors:
            print(f"[FAIL] {err}", file=sys.stderr)
        return 1

    print("[OK] SKILL.md frontmatter, version sync, references, templates & modes valid")
    print("[OK] No stale private-repo claims or legacy .bluapi/ paths")
    print("[OK] install.sh and install.ps1 FILES match skills/bluapi")
    print("[OK] Express + frontend fixture expected-inventory.md, Test IDs, env vars & citations verified")
    return 0


if __name__ == "__main__":
    sys.exit(main())
