import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request
import xml.etree.ElementTree as ET


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def wait_health(base_url: str, timeout: float = 10.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"{base_url}/health", timeout=1) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.1)
    raise RuntimeError("python-sample server failed health check")


def run_unittest_to_junit(fixture_dir: Path, base_url: str, xml_path: Path) -> int:
    os.environ["API_BASE_URL"] = base_url
    sys.path.insert(0, str(fixture_dir))
    suite = unittest.defaultTestLoader.discover(str(fixture_dir), pattern="test_api.py")

    records = []

    class JUnitResult(unittest.TestResult):
        def addSuccess(self, test):
            records.append((test, "PASS", ""))

        def addFailure(self, test, err):
            records.append((test, "FAIL", self._exc_info_to_string(err, test)))

        def addError(self, test, err):
            records.append((test, "FAIL", self._exc_info_to_string(err, test)))

        def addSkip(self, test, reason):
            records.append((test, "SKIP", reason))

    result = JUnitResult()
    suite.run(result)

    root = ET.Element("testsuites")
    ts = ET.SubElement(root, "testsuite", name="python-sample", tests=str(len(records)))
    for test, status, msg in records:
        tc = ET.SubElement(ts, "testcase", classname="test_api", name=test.id().split(".")[-1])
        if status == "FAIL":
            f = ET.SubElement(tc, "failure", message=msg.splitlines()[-1] if msg else "Failed")
            f.text = msg
        elif status == "SKIP":
            ET.SubElement(tc, "skipped", message=msg)

    ET.ElementTree(root).write(xml_path, encoding="utf-8", xml_declaration=True)
    return 0 if result.wasSuccessful() else 1


def main() -> int:
    fixture_dir = Path(__file__).resolve().parent
    render_cli = fixture_dir.parent.parent.parent / "skills" / "bluapi" / "scripts" / "render-report.mjs"
    port = free_port()
    base_url = f"http://127.0.0.1:{port}"

    env = dict(os.environ, PORT=str(port))
    proc = subprocess.Popen(
        [sys.executable, str(fixture_dir / "server.py")],
        cwd=str(fixture_dir),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    try:
        wait_health(base_url)
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            xml_path = tmp_dir / "results.xml"
            cfg_path = tmp_dir / "run.json"
            exit_code = run_unittest_to_junit(fixture_dir, base_url, xml_path)

            cfg = json.loads((fixture_dir / "bluapi-run.json").read_text(encoding="utf-8"))
            cfg["baseUrl"] = base_url
            cfg["cwd"] = str(fixture_dir)
            cfg_path.write_text(json.dumps(cfg), encoding="utf-8")

            cmd = [
                "node",
                str(render_cli),
                "--generate",
                "--config",
                str(cfg_path),
                "--runner-output",
                str(xml_path),
                "--framework",
                "pytest",
                "--runner-exit",
                str(exit_code),
                "--out-dir",
                str(fixture_dir / "blu-result" / "bluapi"),
            ]
            res = subprocess.run(cmd, cwd=str(fixture_dir), check=True, text=True, capture_output=True)
            print(res.stdout.strip())
            return exit_code
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == "__main__":
    sys.exit(main())
