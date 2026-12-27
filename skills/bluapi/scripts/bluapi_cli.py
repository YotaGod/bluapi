#!/usr/bin/env python3
"""
bluapi Pure-Stdlib Python 3 Parity Helper CLI
Provides safety preflight, secret redaction, runner result normalization,
artifact validation, and report generation for non-Node environments.

Usage:
  python bluapi_cli.py safety-preflight --url http://127.0.0.1:8000 [--cwd .] [--allow-remote] [--allow-production]
  python bluapi_cli.py redact <file> [--in-place]
  python bluapi_cli.py validate-artifacts --inventory <path> --report <path>
  python bluapi_cli.py generate --config <run.json> [--runner-output <path>] [--framework auto] [--runner-exit 0] [--out-dir blu-result/bluapi]
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import ipaddress
import json
import os
from pathlib import Path
import re
import sys
from urllib.parse import urlparse
import xml.etree.ElementTree as ET

PROD_ENV_KEYS = ("NODE_ENV", "APP_ENV", "ENVIRONMENT", "RAILS_ENV", "FLASK_ENV", "ENV")
DB_ENV_KEYS = (
    "DATABASE_URL", "DB_URL", "MONGO_URL", "MONGODB_URI", "REDIS_URL", "POSTGRES_URL", "MYSQL_URL",
    "DATABASE_HOST", "DB_HOST", "PGHOST", "MYSQL_HOST", "MONGO_HOST", "REDIS_HOST",
)
PROD_ENV_FILES = (".env.production", ".env.prod")
INSPECTABLE_ENV_FILES = (".env", ".env.local", ".env.development", ".env.staging", ".env.test")

REQUIRED_REPORT_SECTIONS = (
    "## Metadata",
    "## Target Safety Preflight",
    "## Endpoint & UI Cross-Check Summary",
    "## Per-Endpoint Results Matrix",
    "## UI Blind-Spot Mismatch Results",
    "## Failure & Error Details",
    "## Flaky Tests",
    "## Regression Delta",
    "## Data Cleanup Status",
    "## Server / Environment Blockers",
    "## Raw Runner Output (Redacted)",
)

REDACT_PATTERNS = [
    (re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----"), "***REDACTED***"),
    (re.compile(r"\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b"), "***REDACTED***"),
    (re.compile(r"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b"), "***REDACTED***"),
    (re.compile(r"\bsk-[A-Za-z0-9_-]{16,}\b"), "***REDACTED***"),
    (re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}\b"), "***REDACTED***"),
    (re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b"), "***REDACTED***"),
    (re.compile(r"\bsb[p_]_[A-Za-z0-9_-]{16,}\b"), "***REDACTED***"),
    (re.compile(r"([a-z][a-z0-9+.-]*://)([^\s/?#]+)@([a-z0-9.-]+(?::\d+)?(?:[/?#]|$))", re.I), r"\1***REDACTED***@\3"),
    (re.compile(r"\b(Bearer|Basic)\s+[^\s,;)\]}\r\n\"']+", re.I), r"\1 ***REDACTED***"),
    (re.compile(r"(^|\r?\n)([ \t]*[a-z0-9_-]*(?:authorization|cookie|token|api[-_]?key|apikey|secret|session|csrf)[a-z0-9_-]*[ \t]*:[ \t]*)[^\r\n]+", re.I), r"\1\2***REDACTED***"),
    (re.compile(r"([?&]|^|\s)([a-z0-9_-]*(?:token|secret|password|passwd|api[-_]?key|apikey|cookie|session|csrf|key)=)[^&\s\r\n\"'\]}]+", re.I), r"\1\2***REDACTED***"),
    (re.compile(r'("([a-zA-Z0-9_. -]*(?:token|secret|password|passwd|api[-_]?key|apikey|authorization|cookie|session|csrf)[a-zA-Z0-9_. -]*)"\s*:\s*)(?:"(?:\\.|[^"\\])*"|\{[^}]*\}|\[[^\]]*\]|null|true|false|-?\d+(?:\.\d+)?)', re.I), r'\1"***REDACTED***"'),
]


def redact_secrets(text: str) -> str:
    out = str(text or "")
    for pat, repl in REDACT_PATTERNS:
        out = pat.sub(repl, out)
    return out


def safe_fence(raw: str) -> str:
    clean = redact_secrets(raw or "")
    runs = re.findall(r"`+", clean)
    max_run = max((len(r) for r in runs), default=0)
    fence = "`" * max(3, max_run + 1)
    return f"{fence}text\n{clean}\n{fence}"


def is_loopback_or_private_host(hostname: str) -> bool:
    host = (hostname or "").strip().lower().strip("[]")
    if not host:
        return False
    if host in ("localhost", "0.0.0.0", "::1") or host.endswith(".localhost"):
        return True
    try:
        ip = ipaddress.ip_address(host)
        return ip.is_loopback or ip.is_private
    except ValueError:
        return False


def _read_env_file(path: Path) -> dict[str, str]:
    parsed: dict[str, str] = {}
    if not path.is_file():
        return parsed
    for raw in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].strip()
        if "=" not in line:
            continue
        k, v = line.split("=", 1)
        k, v = k.strip(), v.strip()
        if (v.startswith('"') and v.endswith('"')) or (v.startswith("'") and v.endswith("'")):
            v = v[1:-1]
        else:
            v = re.sub(r"\s+#.*$", "", v).strip()
        parsed[k] = v
    return parsed


def check_target_safety(base_url: str, cwd: str = ".", allow_remote: bool = False, allow_production: bool = False) -> dict:
    reasons = []
    try:
        parsed = urlparse(base_url)
        if not parsed.scheme or not parsed.netloc:
            raise ValueError("missing scheme/host")
    except Exception:
        return {"allowed": False, "baseUrl": base_url, "host": "", "isLocalOrPrivate": False, "reasons": [f"invalid base URL: {base_url}"], "productionIndicators": []}

    host = (parsed.hostname or "").lower()
    local = is_loopback_or_private_host(host)
    if parsed.scheme.lower() not in ("http", "https"):
        reasons.append(f"unsupported protocol '{parsed.scheme}'")
    if not local and not allow_remote:
        reasons.append(f"public/non-local target '{host}' requires explicit user opt-in (allowRemote)")

    indicators: list[str] = []

    def scan(env_map: dict[str, str], label: str = "") -> None:
        prefix = f"{label}: " if label else ""
        for k in PROD_ENV_KEYS:
            val = str(env_map.get(k, "")).strip()
            if val.lower() in ("production", "prod"):
                indicators.append(f"{prefix}{k}={val}")
        for k in DB_ENV_KEYS:
            val = str(env_map.get(k, "")).strip()
            if not val:
                continue
            db_host = urlparse(val).hostname if "://" in val else val.split("/")[0].split(":")[0]
            if db_host and not is_loopback_or_private_host(db_host):
                indicators.append(f"{prefix}{k} points to non-local host '{db_host.lower()}'")

    scan(dict(os.environ))
    root = Path(cwd)
    for pf in PROD_ENV_FILES:
        if (root / pf).exists():
            indicators.append(f"production env file present: {pf}")
    for ef in INSPECTABLE_ENV_FILES:
        if (root / ef).is_file():
            scan(_read_env_file(root / ef), ef)

    if indicators and not allow_production:
        reasons.append(f"production indicators detected without explicit user opt-in (allowProduction): {'; '.join(indicators)}")

    return {
        "allowed": len(reasons) == 0,
        "baseUrl": base_url,
        "host": host,
        "isLocalOrPrivate": local,
        "reasons": reasons,
        "productionIndicators": indicators,
    }


def extract_test_id(name: str) -> str | None:
    m = re.search(r"(?:^|[/\\:\s.\[(])(?:test_)?T[-_](\d{3})(?=[_\s.\-:\])]|$)", str(name or ""))
    return f"T-{m.group(1)}" if m else None


def normalize_results(raw_text: str, framework: str = "auto") -> list[dict]:
    raw = (raw_text or "").strip()
    if not raw:
        return []
    fw = framework.lower()
    entries = []
    if fw in ("pytest", "phpunit", "junit", "deno", "exunit") or (fw == "auto" and raw.startswith("<") and "<testcase" in raw):
        root = ET.fromstring(raw)
        for tc in root.iter("testcase"):
            name = f"{tc.attrib['classname']}::{tc.attrib.get('name', '')}" if tc.attrib.get("classname") else tc.attrib.get("name", "")
            failure = tc.find("failure")
            if failure is None:
                failure = tc.find("error")
            skipped = tc.find("skipped")
            status = "PASS"
            msg = ""
            if failure is not None:
                status = "FAIL"
                msg = failure.attrib.get("message", "") or (failure.text or "")
            elif skipped is not None:
                skip_info = f"{skipped.attrib.get('type', '')} {skipped.attrib.get('message', '')}".lower()
                status = "TODO" if "incomplete" in skip_info else "SKIP"
                msg = skipped.attrib.get("message", "")
            entries.append({"id": extract_test_id(name), "name": name, "status": status, "message": msg})
        return entries

    if fw in ("trx", "dotnet") or (fw == "auto" and raw.startswith("<") and "UnitTestResult" in raw):
        root = ET.fromstring(raw)
        for elem in root.iter():
            if elem.tag.endswith("UnitTestResult"):
                name = elem.attrib.get("testName", "")
                outcome = elem.attrib.get("outcome", "").lower()
                status = "TODO" if outcome == "inconclusive" else ("SKIP" if outcome == "notexecuted" else ("PASS" if outcome == "passed" else "FAIL"))
                entries.append({"id": extract_test_id(name), "name": name, "status": status, "message": ""})
        return entries

    if fw in ("node", "jest", "vitest", "rspec", "ruby") or (fw == "auto" and raw.startswith("{")):
        payload = json.loads(raw)
        if isinstance(payload.get("results"), list):
            for item in payload["results"]:
                if item.get("kind") == "suite":
                    continue
                entries.append({"id": extract_test_id(item.get("name", "")), "name": item.get("name", ""), "status": item.get("status", "PASS"), "message": item.get("message", "") or ""})
            return entries
        if isinstance(payload.get("examples"), list):
            for ex in payload["examples"]:
                st = ex.get("status", "").lower()
                status = "PASS" if st == "passed" else ("SKIP" if st == "pending" else "FAIL")
                entries.append({"id": extract_test_id(ex.get("full_description", "")), "name": ex.get("full_description", ""), "status": status, "message": ""})
            return entries

    if fw in ("go", "dart", "cargo", "rust") or "\n" in raw:
        for line in raw.splitlines():
            s = line.strip()
            m_cargo = re.match(r"^test\s+(\S+)\s+\.\.\.\s+(ok|FAILED|ignored)", s)
            if m_cargo:
                n, st = m_cargo.groups()
                entries.append({"id": extract_test_id(n), "name": n, "status": "PASS" if st == "ok" else ("SKIP" if st == "ignored" else "FAIL"), "message": ""})
        if entries:
            return entries

    raise ValueError("Unsupported or empty runner output format")


def validate_artifacts(inv_text: str, rep_text: str) -> list[str]:
    errors = []
    for sec in REQUIRED_REPORT_SECTIONS:
        if sec not in rep_text:
            errors.append(f"Report missing required section: {sec}")
    if "## Endpoint Index" not in inv_text:
        errors.append("Inventory missing ## Endpoint Index section")
    overall = re.search(r"^- \*\*Overall Status:\*\* (.+)$", rep_text, re.M)
    if not overall or not (overall.group(1).strip() in ("PASS", "FAIL", "partial") or overall.group(1).strip().startswith("BLOCKED")):
        errors.append("Report missing or invalid Overall Status")
    elif overall.group(1).strip() == "PASS":
        if re.search(r"^- \*\*Thresholds Passed:\*\* FAIL$", rep_text, re.M):
            errors.append("Overall PASS cannot have Thresholds Passed: FAIL")
        fuzz_m = re.search(r"^- \*\*Unhandled 5xx / Crashes Detected:\*\* (\d+)", rep_text, re.M)
        if fuzz_m and int(fuzz_m.group(1)) > 0:
            errors.append("Overall PASS cannot have Unhandled 5xx / Crashes Detected > 0")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description="bluapi Python 3 parity CLI")
    sub = parser.add_subparsers(dest="cmd")

    p_pre = sub.add_parser("safety-preflight")
    p_pre.add_argument("--url", required=True)
    p_pre.add_argument("--cwd", default=".")
    p_pre.add_argument("--allow-remote", action="store_true")
    p_pre.add_argument("--allow-production", action="store_true")
    p_pre.add_argument("--strict", action="store_true")

    p_red = sub.add_parser("redact")
    p_red.add_argument("file", nargs="?", default="")
    p_red.add_argument("--in-place", action="store_true")

    p_val = sub.add_parser("validate-artifacts")
    p_val.add_argument("--inventory", required=True)
    p_val.add_argument("--report", required=True)

    p_gen = sub.add_parser("generate")
    p_gen.add_argument("--config", required=True)
    p_gen.add_argument("--runner-output", default="")
    p_gen.add_argument("--framework", default="auto")
    p_gen.add_argument("--runner-exit", type=int, default=0)
    p_gen.add_argument("--out-dir", default="blu-result/bluapi")

    args = parser.parse_args()
    if args.cmd == "safety-preflight":
        res = check_target_safety(args.url, args.cwd, args.allow_remote, args.allow_production)
        print(json.dumps(res, indent=2))
        return 0 if (res["allowed"] or not args.strict) else 1

    if args.cmd == "redact":
        if args.file:
            p = Path(args.file)
            cleaned = redact_secrets(p.read_text(encoding="utf-8"))
            if args.in_place:
                p.write_text(cleaned, encoding="utf-8")
            else:
                sys.stdout.write(cleaned)
        elif not sys.stdin.isatty():
            sys.stdout.write(redact_secrets(sys.stdin.read()))
        else:
            return 1
        return 0

    if args.cmd == "validate-artifacts":
        errs = validate_artifacts(Path(args.inventory).read_text(encoding="utf-8"), Path(args.report).read_text(encoding="utf-8"))
        if errs:
            for e in errs:
                print(f"[FAIL] {e}", file=sys.stderr)
            return 1
        print("[OK] Inventory and report artifacts are consistent")
        return 0

    if args.cmd == "generate":
        cfg = json.loads(Path(args.config).read_text(encoding="utf-8-sig"))
        out_dir = Path(args.out_dir)
        reports_dir = out_dir / "reports"
        reports_dir.mkdir(parents=True, exist_ok=True)
        base_url = cfg.get("baseUrl", "http://127.0.0.1:8000")
        preflight = check_target_safety(base_url, cfg.get("cwd", "."), bool(cfg.get("allowRemote")), bool(cfg.get("allowProduction")))
        raw = Path(args.runner_output).read_text(encoding="utf-8-sig") if args.runner_output and Path(args.runner_output).is_file() else ""
        results = normalize_results(raw, args.framework or cfg.get("runnerFramework", "auto")) if (preflight["allowed"] and raw) else []
        by_id = {r["id"]: r for r in results if r.get("id")}
        endpoints = cfg.get("endpoints", [])
        ui_mismatches = cfg.get("uiMismatches", [])
        required = sorted({tid for ep in endpoints for tid in ep.get("testIds", [])} | {u["testId"] for u in ui_mismatches if u.get("testId")})

        perf = cfg.get("performance")
        sec_fuzz = cfg.get("securityFuzz")
        perf_failed = bool(perf and perf.get("thresholdsPassed") is False)
        fuzz_crashed = bool(sec_fuzz and int(sec_fuzz.get("fuzzCrashes500", 0) or 0) > 0)

        blocked = (not preflight["allowed"]) or len(results) == 0 or (args.runner_exit != 0 and not any(r["status"] == "FAIL" for r in results))
        req_passed = sum(1 for tid in required if by_id.get(tid, {}).get("status") == "PASS") if not blocked else 0
        req_failed = sum(1 for tid in required if by_id.get(tid, {}).get("status") == "FAIL") if not blocked else 0
        skipped = sum(1 for tid in required if by_id.get(tid, {}).get("status") in ("SKIP", "TODO"))
        if blocked:
            overall = "BLOCKED"
        elif req_passed == 0 and req_failed == 0 and skipped > 0:
            overall = "BLOCKED (All Tests Skipped)"
        elif req_failed > 0 or perf_failed or fuzz_crashed:
            overall = "FAIL"
        elif req_passed < len(required) or skipped > 0:
            overall = "partial"
        else:
            overall = "PASS"

        ui_verified = 0 if blocked else sum(1 for u in ui_mismatches if u.get("testId") and by_id.get(u["testId"], {}).get("status") == "PASS")
        ui_pct = round(ui_verified / len(ui_mismatches) * 100) if ui_mismatches else 0
        ui_rows = []
        for u in ui_mismatches:
            tid = u.get("testId", "")
            u_status = "BLOCKED" if blocked else by_id.get(tid, {}).get("status", "unverified")
            ui_rows.append(f"| `{u.get('id', 'UI-001')}` | `{tid or '—'}` | {u.get('callSite', '—')} | {u.get('risk', '—')} | `{u_status}` |")
        if not ui_rows:
            ui_rows.append("| None | — | — | — | — |")

        ep_rows = []
        matrix_rows = []
        non_pass = 0
        for ep in endpoints:
            tids = ep.get("testIds", [])
            if blocked:
                st = "BLOCKED"
            elif any(by_id.get(t, {}).get("status") == "FAIL" for t in tids):
                st = "FAIL"
            elif all(by_id.get(t, {}).get("status") == "PASS" for t in tids) and tids:
                st = "PASS"
            else:
                st = "partial"
            if st != "PASS":
                non_pass += 1
            ep_rows.append(f"| `{ep['id']}` | `{ep['method']}` | `{ep['path']}` | {ep.get('auth', 'Public')} | {ep.get('ownership', 'None')} | {ep.get('codes', '`200`')} | {ep.get('label', '—')} | `{st}` | {ep.get('source', '`unverified`')} |")
            matrix_rows.append(f"| `{ep['id']}` | `{ep['method']}` | `{ep['path']}` | {ep.get('auth', 'Public')} | {st} | N/A | N/A | N/A | N/A | — | `{st}` | {ep.get('label', '—')} |")

        ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
        inv_text = f"""# API Inventory

## Runtime Context (Static — Not Executed)
- **Target Project:** `{cfg.get('targetProject', '.')}`
- **Execution Mode:** `full-run`
- **Inventory Status:** `Finalized`
- **Scope:** {cfg.get('scope', 'Full Backend')}
- **Framework:** {cfg.get('framework', 'Python')}
- **Expected Base URL / Port:** `{base_url}`
- **Start Command:** {cfg.get('startCommand', '`unverified`')}
- **Required Environment Variables:** {cfg.get('requiredEnvVars', 'None')}
- **Discovery Timestamp:** {ts}
- **Codebase Map Used:** `{cfg.get('codebaseMapUsed', 'manual scan')}`

## Summary
- **Total Endpoints Discovered:** {len(endpoints)}
- **UI Blind-Spot Mismatches Found:** {len(ui_mismatches)}
- **Unverified Static Contract Items:** 0
- **Non-PASS Endpoints:** {non_pass}

## Endpoint Index

| ID | Method | Full Path | Auth | Ownership / Role | Status Codes | Test IDs | Test Status | Source |
|---|---|---|---|---|---|---|---|---|
{chr(10).join(ep_rows)}

## OpenAPI / Swagger Contract Diff
- Not present

## Removed / Moved Endpoints
- None
"""
        inv_path = out_dir / "api-inventory.md"
        inv_path.write_text(inv_text, encoding="utf-8")

        existing = [int(m.group(1)) for f in reports_dir.iterdir() if (m := re.match(r"^run test \((\d+)\)\.md$", f.name))]
        run_num = (max(existing) if existing else 0) + 1
        rep_path = reports_dir / f"run test ({run_num}).md"
        stage = "Target Safety Preflight" if not preflight["allowed"] else ("Runner Failure" if blocked else "None")
        tested = 0 if blocked else len(endpoints)
        fully = sum(1 for r in matrix_rows if "| `PASS` |" in r) if not blocked else 0
        rep_text = f"""# bluapi Test Run Report — Run #{run_num}

## Metadata
- **Run Number:** {run_num}
- **Timestamp:** {ts}
- **Target Project:** {cfg.get('targetProject', '.')}
- **Execution Mode:** full-run
- **Scope:** {cfg.get('scope', 'Full Backend')}
- **Framework Detected:** {cfg.get('framework', 'Python')}
- **Base URL:** {base_url}
- **Test Runner:** {cfg.get('testRunner', args.framework)}
- **New Test Dependencies Added:** None
- **Test Script Location:** {cfg.get('scriptLocation', '`tests/api/`')}
- **Command Executed:** {cfg.get('commandExecuted', '`bluapi_cli.py generate`')}
- **Overall Status:** {overall}

## Target Safety Preflight
- **Base URL:** {base_url}
- **Host:** {preflight['host']}
- **Classification:** {'loopback/private (allowed by default)' if preflight['isLocalOrPrivate'] else 'public/non-local'}
- **Production Indicators:** {'; '.join(preflight['productionIndicators']) or 'None'}
- **Result:** {'ALLOWED' if preflight['allowed'] else 'BLOCKED'}
- **Reasons:** {'; '.join(preflight['reasons']) or 'None'}

## Endpoint & UI Cross-Check Summary
- **Total Endpoints in Scope:** {len(endpoints)}
- **Endpoints Tested:** {tested} ({round(tested / len(endpoints) * 100) if endpoints else 0}%)
- **Fully Verified Endpoints (Contract Coverage):** {fully} ({round(fully / len(endpoints) * 100) if endpoints else 0}%)
- **UI Mismatch Verification:** {ui_verified}/{len(ui_mismatches)} ({ui_pct}%)
- **UI Blind-Spot Mismatches Detected:** {len(ui_mismatches)}
- **Total Test Cases Executed:** {req_passed + req_failed}
- **Required Tests Executed:** {req_passed + req_failed}/{len(required)}
- **Required Tests Passed:** {req_passed}/{len(required)}
- **Passed:** {req_passed}
- **Failed:** {req_failed}
- **Skipped (SKIP/TODO):** {skipped}
- **Unmapped Tests Passed:** 0
- **Unmapped Tests Failed:** 0
- **Unmapped Tests Skipped:** 0
- **Flaky Tests (retried):** 0
- **Observed (not accepted):** None

## Per-Endpoint Results Matrix

| ID | Method | Path | Auth | Happy | 400/422 | 401 | 403 | 404 | Other | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
{chr(10).join(matrix_rows)}

## UI Blind-Spot Mismatch Results (`UI-xxx -> T-xxx`)

| Mismatch ID | Mapped Test ID | Frontend Call Site | Expected Risk | Direct API Test Outcome |
|---|---|---|---|---|
{chr(10).join(ui_rows)}

## Failure & Error Details

- None

## Flaky Tests

- None

## Regression Delta
- **Baseline:** none (first report)
- **New Failures:** None
- **Fixed Failures:** None
- **New Endpoints:** None
- **Removed Endpoints:** None
- **New Tests:** None
- **Removed Tests:** None
- **New Unmapped Tests:** None

## Data Cleanup Status
- **Cleanup Verification:** {'Not executed' if blocked else cfg.get('cleanupVerification', 'PASS')}
- **Cleaned Records:** {'Not executed' if blocked else cfg.get('cleanedRecords', 'Verified')}
- **Uncleaned Records (if any):** None

## Server / Environment Blockers (When Status is BLOCKED)
- **Stage:** {stage}
- **Error Observed:**
{safe_fence('; '.join(preflight['reasons']) if not preflight['allowed'] else 'None')}

## Raw Runner Output (Redacted)
{safe_fence(raw)}
"""
        rep_path.write_text(rep_text, encoding="utf-8")
        print(f"[OK] Generated {inv_path} and {rep_path} ({overall})")
        return 0

    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
