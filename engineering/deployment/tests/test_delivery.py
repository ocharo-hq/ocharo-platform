"""The delivery gates: every suite runs in a check, the dev check asks every service and images carry their commit."""

import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[3]
CODEBASE = ROOT / "engineering/codebase"
DEPLOYMENT = ROOT / "engineering/deployment"
WORKFLOW = yaml.safe_load((ROOT / ".github/workflows/publish-docker-image.yml").read_text())
INPUTS = WORKFLOW["jobs"]["delivery"]["with"]
BACKENDS, FRONTENDS = json.loads(INPUTS["backends"]), json.loads(INPUTS["frontends"])
BROWSER = json.loads(INPUTS["browser"])
DESCRIPTOR = yaml.safe_load((DEPLOYMENT / "deploy.yml").read_text())
GATES = ("lint", "format:check", "typecheck", "test", "build")


def commands(check):
    run = check["run"]
    return "\n".join(run) if isinstance(run, list) else run


class GateTests(unittest.TestCase):
    def test_every_solution_is_tested_by_a_check(self):
        for solution in CODEBASE.glob("*/*.slnx"):
            folder = solution.parent.relative_to(ROOT).as_posix()
            with self.subTest(solution.name):
                self.assertTrue(any(check.get("dir") == folder and f"dotnet test {solution.name}" in commands(check)
                                    for check in BACKENDS))

    def test_every_frontend_workspace_runs_each_gate_script_it_declares(self):
        for manifest in CODEBASE.glob("*.frontend-services/package.json"):
            folder = manifest.parent.relative_to(ROOT).as_posix()
            declared = set(json.loads(manifest.read_text())["scripts"])
            ran = {script for check in FRONTENDS if check["dir"] == folder
                   for script in check.get("scripts", ["lint", "typecheck", "test", "build"])}
            with self.subTest(folder):
                self.assertEqual(set(), ran - declared, "a check names a script the workspace lacks")
                self.assertEqual(set(), declared.intersection(GATES) - ran, "a declared script runs in no check")

    def test_every_script_test_is_discovered_by_a_check(self):
        discovered = {folder for check in BACKENDS for folder in re.findall(r"unittest discover -s (\S+)", commands(check))}
        for test in (ROOT / "engineering").glob("*/**/test_*.py"):
            if CODEBASE not in test.parents:
                with self.subTest(test.name):
                    self.assertIn(test.parent.relative_to(ROOT).as_posix(), discovered)

    def test_every_compose_file_is_rendered_by_a_check(self):
        rendered = {path for check in BACKENDS if check.get("dir") == "engineering/deployment"
                    for path in commands(check).split()}
        for compose in DEPLOYMENT.rglob("docker-compose*.yml"):
            with self.subTest(compose.name):
                self.assertIn(compose.relative_to(DEPLOYMENT).as_posix(), rendered)

    def test_the_descriptor_is_validated_before_publish(self):
        self.assertTrue(any("release.py\" validate" in commands(check) for check in BACKENDS))


def watches(check, path):
    """The pipelines' glob rule: `**` crosses folders, `*` stays inside one."""
    return any(re.fullmatch(re.escape(pattern).replace(r"\*\*", ".*").replace(r"\*", "[^/]*"), path)
               for pattern in check["paths"])


class PathTests(unittest.TestCase):
    """Each check names the files it reads outside its own folder."""

    BRAND = "engineering/codebase/ocharo-brand.frontend-services/apps/web/"

    def assert_starts(self, name, *paths):
        check = next(check for check in [*BACKENDS, *FRONTENDS, BROWSER] if check["name"] == name)
        for path in paths:
            with self.subTest(path):
                self.assertTrue((ROOT / path).is_file())
                self.assertTrue(watches(check, path), f"an edit runs no `{name}`")

    def test_a_workflow_json_edit_runs_the_events_frontend(self):
        self.assert_starts("Frontend (ocharo-events)", "engineering/deployment/events/ocharo-workflow.json")

    def test_an_edit_of_a_brand_file_desk_tests_read_runs_the_desk_frontend(self):
        self.assert_starts("Frontend (brand-workspace)", "engineering/deployment/brand/Dockerfile",
                           *(self.BRAND + file for file in ("index.html", "public/boot-splash.css", "dev/ProxyProblem.ts")))

    def test_an_edit_of_catalogue_or_its_browser_suite_runs_the_browser_check(self):
        web = "engineering/codebase/ocharo-catalogue.frontend-services/apps/web/"
        backend = "engineering/codebase/ocharo-catalogue.backend-services/"
        self.assert_starts("Browser (ocharo-catalogue)", web + "src/bootstrap/main.ts", web + "e2e/gallery.spec.ts",
                           web + "playwright.config.ts", backend + "OcharoCatalogue.Api/Program.cs",
                           backend + "tests/OcharoCatalogue.Tests.BrowserHost/BrowserHost.cs",
                           backend + "tests/OcharoCatalogue.Tests.E2E/Harness/CatalogueSignIn.cs")

    def test_a_workspace_manifest_edit_runs_the_script_tests(self):
        self.assert_starts("Scripts", *(manifest.relative_to(ROOT).as_posix()
                                        for manifest in CODEBASE.glob("*.frontend-services/package.json")))


class BrowserTests(unittest.TestCase):
    WORKSPACE = ROOT / BROWSER["dir"]

    def test_the_check_runs_the_suite_on_the_browser_of_a_pinned_playwright(self):
        self.assertEqual("pnpm e2e", commands(BROWSER))
        self.assertIn("e2e", json.loads((self.WORKSPACE / "package.json").read_text())["scripts"])
        self.assertTrue(any("exec playwright install --with-deps chromium" in line for line in BROWSER["setup"]))
        manifest = json.loads((self.WORKSPACE / "apps/web/package.json").read_text())
        self.assertRegex(manifest["devDependencies"]["@playwright/test"], r"^\d+\.\d+\.\d+$")

    def test_the_test_sign_in_host_reaches_no_image(self):
        host = next(CODEBASE.glob("*/tests/*.Tests.BrowserHost/*.csproj"))
        self.assertIn("<IsPublishable>false</IsPublishable>", host.read_text())
        for dockerfile in DEPLOYMENT.rglob("Dockerfile*"):
            self.assertNotIn("BrowserHost", dockerfile.read_text())
        for project in CODEBASE.glob("*/**/*.csproj"):
            if project != host:
                self.assertNotIn(host.stem, project.read_text(), project.name)


class ImageTests(unittest.TestCase):
    def test_every_published_host_carries_the_commit(self):
        for dockerfile in DEPLOYMENT.rglob("Dockerfile*"):
            for stage in re.split(r"(?m)^FROM ", dockerfile.read_text()):
                project = re.search(r"dotnet publish (\S+\.csproj)", stage)
                if project is None:
                    continue
                with self.subTest(dockerfile.relative_to(DEPLOYMENT).as_posix()):
                    self.assertRegex(stage, r"(?m)^ARG VCS_REF\b")
                    source = next(CODEBASE.glob("*/" + project.group(1)))
                    props = (source.parents[1] / "Directory.Build.props").read_text()
                    self.assertRegex(props, r"<SourceRevisionId[^>]*>\$\(VCS_REF\)<")


class DevCheckTests(unittest.TestCase):
    """Runs the descriptor's `verify` script against a stand-in curl, with the variables Wheelhouse sets."""

    SIBLINGS = ("marketing", "blog", "studio", "motion")
    OWN = tuple(name for name in DESCRIPTOR["services"] if name != "jobs")  # jobs listens on no port

    # `down` never answers and `slow` times out on its first `times` asks. The last heartbeat stays "healthy" while it
    # is new on each ask (beats), renewed from the tenth (late), the old worker's (stopped) or absent (silent).
    CURL = r'''for url; do :; done
echo "$url" >> "$CALLS"
[ -n "$DOWN" ] && case "$url" in "$DOWN"*) exit 22;; esac
calls=$(grep -cxF "$url" "$CALLS")
[ "$url" = "$SLOW" ] && [ "$calls" -le "$TIMES" ] && exit 28
case "$WORKER" in
  beats) seen="\"$calls\"";;
  late) seen='"old"'; [ "$calls" -lt 10 ] || seen='"new"';;
  stopped) seen='"old"';;
  silent) seen=null;;
esac
echo "{\"worker\":{\"state\":\"healthy\",\"lastSeenAtUtc\":$seen}}"
'''

    def run_check(self, services, down="", worker="beats", slow="", times=0):
        """The script's run, with the URLs it asked (`calls`) and the seconds it slept (`slept`)."""
        program, flag, script = DESCRIPTOR["verify"]["command"]
        with tempfile.TemporaryDirectory() as folder:
            calls, sleeps = Path(folder) / "calls", Path(folder) / "sleeps"
            calls.touch()
            sleeps.touch()
            for name, body in (("curl", self.CURL), ("sleep", 'echo "$1" >> "$SLEEPS"\n')):
                stand_in = Path(folder) / name
                stand_in.write_text("#!/bin/sh\n" + body)
                stand_in.chmod(0o755)
            variables = {"VERIFY_SERVICE_" + re.sub(r"[^A-Z0-9]", "_", name.upper()): f"http://{name}:8080"
                         for name in services}
            variables.update(PATH=folder + os.pathsep + os.environ["PATH"], WORKER=worker, SLOW=slow, TIMES=str(times),
                             DOWN=f"http://{down}:" if down else "", CALLS=str(calls), SLEEPS=str(sleeps))
            shell = shutil.which("dash") or shutil.which(program)
            result = subprocess.run([shell, flag, script], env=variables, capture_output=True, text=True, timeout=60)
            result.calls, result.slept = calls.read_text().split(), sum(map(int, sleeps.read_text().split()))
            return result

    def test_the_check_runs_from_a_service_of_this_repository(self):
        self.assertIn(DESCRIPTOR["verify"]["service"], DESCRIPTOR["services"])

    def test_it_passes_when_every_service_answers(self):
        for services in (self.OWN, self.OWN + self.SIBLINGS):
            result = self.run_check(services)
            self.assertEqual(0, result.returncode, result.stderr)

    def test_it_fails_when_any_service_of_the_set_is_down(self):
        for name in self.OWN + self.SIBLINGS:
            with self.subTest(name):
                self.assertNotEqual(0, self.run_check(self.OWN + self.SIBLINGS, down=name).returncode)

    def test_it_fails_when_the_jobs_worker_sends_no_new_heartbeat(self):
        for worker in ("stopped", "silent"):
            with self.subTest(worker):
                result = self.run_check(self.OWN, worker=worker)
                self.assertNotEqual(0, result.returncode)
                self.assertIn("The jobs worker sent no new heartbeat", result.stderr)
                self.assertEqual(90, result.slept)

    def test_it_waits_for_a_heartbeat_that_comes_late(self):
        result = self.run_check(self.OWN, worker="late")
        self.assertEqual(0, result.returncode, result.stderr)
        self.assertGreater(result.slept, 0)

    def test_it_asks_again_when_an_answer_is_slow(self):
        for path in ("health", "api/system/status"):
            with self.subTest(path):
                result = self.run_check(self.OWN, slow=f"http://desk:8080/{path}", times=2)
                self.assertEqual(0, result.returncode, result.stderr)

    def test_it_gives_up_on_an_answer_that_stays_slow(self):
        url = "http://desk:8080/health"
        result = self.run_check(self.OWN, slow=url, times=99)
        self.assertNotEqual(0, result.returncode)
        self.assertEqual(3, result.calls.count(url))
        self.assertIn(f"No answer from {url}", result.stderr)


if __name__ == "__main__":
    unittest.main()
