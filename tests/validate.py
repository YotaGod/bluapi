#!/usr/bin/env python3
"""Static QA validation for bluapi (API-only skill, references, and fixture)."""

from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent.parent
SKILL_MD = ROOT / "skills" / "bluapi" / "SKILL.md"
SKILL_DIR = ROOT / "skills" / "bluapi"
FIXTURE_DIR = ROOT / "tests" / "fixtures" / "express-sample"

FORBIDDEN_DELETED_REFS = [
    "api-test-patterns.md",
    "report-template.md",
]

SCAN_DIRS_FOR_DELETED_REFS = [
    ROOT / "skills" / "bluapi",
    ROOT / "scripts",
    ROOT / "tests" / "scenarios",
    ROOT / "README.md",
]


def parse_frontmatter(text: str) -> dict:
    match = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n", text, re.DOTALL)
    if not match:
        raise ValueError("SKILL.md missing YAML frontmatter")
    raw = match.group(1)
    data = {}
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


def validate_skill_md() -> list[str]:
    errors = []
    text = SKILL_MD.read_text(encoding="utf-8")
    fm = parse_frontmatter(text)

    if fm.get("name") != "bluapi":
        errors.append(f"SKILL.md name must be 'bluapi', got {fm.get('name')!r}")

    desc = fm.get("description", "")
    if not desc or len(desc) < 20:
        errors.append("SKILL.md description is missing or too short")
    for forbidden_word in ("generate tests", "run tests", "runs comprehensive api tests", "audit"):
        if forbidden_word in desc.lower():
            errors.append(f"SKILL.md description must not mention '{forbidden_word}': {desc}")

    meta = fm.get("metadata", {})
    if not isinstance(meta, dict) or not meta.get("version") or not meta.get("author"):
        errors.append("SKILL.md metadata must include 'version' and 'author'")

    # Check relative markdown links in SKILL.md
    for link_match in re.finditer(r"\[[^\]]+\]\(([^)]+)\)", text):
        rel_target = link_match.group(1)
        if rel_target.startswith(("http://", "https://", "#")):
            continue
        target_path = (SKILL_DIR / rel_target).resolve()
        if not target_path.exists():
            errors.append(f"Broken relative link in SKILL.md: {rel_target}")

    return errors


def validate_no_deleted_refs() -> list[str]:
    errors = []
    for entry in SCAN_DIRS_FOR_DELETED_REFS:
        files = [entry] if entry.is_file() else list(entry.rglob("*"))
        for f in files:
            if not f.is_file():
                continue
            content = f.read_text(encoding="utf-8", errors="ignore")
            for forbidden in FORBIDDEN_DELETED_REFS:
                if forbidden in content:
                    errors.append(f"Deleted reference '{forbidden}' still referenced in {f.relative_to(ROOT)}")
    return errors


def validate_fixture_inventory() -> list[str]:
    errors = []
    inv = FIXTURE_DIR / "expected-inventory.md"
    if not inv.exists():
        return ["Missing tests/fixtures/express-sample/expected-inventory.md"]
    text = inv.read_text(encoding="utf-8")

    # Verify every file:line citation in expected-inventory.md points to an existing file and line
    for m in re.finditer(r"`((?:src/|\.?env\.example|package\.json)[^`:\s]*):(\d+)(?:-\d+)?`", text):
        rel_file, line_str = m.group(1), m.group(2)
        target = FIXTURE_DIR / rel_file
        if not target.exists():
            errors.append(f"Fixture citation points to missing file: {rel_file}")
            continue
        line_num = int(line_str)
        total_lines = len(target.read_text(encoding="utf-8").splitlines())
        if line_num < 1 or line_num > total_lines:
            errors.append(f"Fixture citation {rel_file}:{line_num} out of range (1..{total_lines})")
    return errors


def main() -> int:
    all_errors = []
    all_errors.extend(validate_skill_md())
    all_errors.extend(validate_no_deleted_refs())
    all_errors.extend(validate_fixture_inventory())

    if all_errors:
        for err in all_errors:
            print(f"[FAIL] {err}", file=sys.stderr)
        return 1

    print("[OK] SKILL.md frontmatter and relative links valid")
    print("[OK] No references to deleted testing/report files")
    print("[OK] Express fixture expected-inventory.md citations verified")
    return 0


if __name__ == "__main__":
    sys.exit(main())
