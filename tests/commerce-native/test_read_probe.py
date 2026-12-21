"""Only synthetic sessions in a private, explicitly observed browser window."""
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch, Mock

path = Path(__file__).resolve().parents[2] / "integrations/native-test/borvat_native_test/read_probe.py"
spec = importlib.util.spec_from_file_location("test_probe", path)
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)


class Measure(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        env = dict(WMS_TEST_ISOLATED="true", SUROOH_NATIVE_INTEGRATION="true",
                   BORVAT_TEST_TIMING="1", FRAPPE_BENCH_ROOT=tmp.name)
        f = self.fixture = SimpleNamespace(
            db=SimpleNamespace(_conn=object(), sql=Mock(side_effect=[[("Questions", "21")], [("Questions", "59")]])),
            local=SimpleNamespace(site="wms-native-a.invalid", response={"message": {"orders": ["private"] * 6}}),
            form_dict={"envelope": json.dumps({"operation": "snapshot", "payload": "private"})},
            request=SimpleNamespace(path=probe._endpoint, method="POST"),
        )
        self.enterContext(patch.dict(os.environ, env))
        self.enterContext(patch.dict(sys.modules, {"frappe": f}))

    def test_closed_window_environment_site_and_endpoint_scope(self):
        probe.start()
        with probe.window(self.root):
            with patch.dict(os.environ, {"SUROOH_NATIVE_INTEGRATION": "false"}):
                probe.start()
                with self.assertRaises(RuntimeError), probe.window(self.root):
                    pass
            with patch.object(self.fixture.local, "site", "other.invalid"):
                probe.start()
            with patch.object(self.fixture.request, "path", "/other"):
                probe.start()
        self.fixture.db.sql.assert_not_called()
        self.assertEqual(self.read(), [])

    def read(self):
        return [json.loads(row) for row in (self.root / "borvat-read-window.jsonl").read_text().splitlines()]

    def test_only_aggregate_observations(self):
        with probe.window(self.root):
            probe.start()
            probe.finish(None, SimpleNamespace(status_code=200))
        begin, end = self.read()
        self.assertEqual(set(begin), {"seq", "startNs", "snapshot"})
        self.assertTrue(begin["snapshot"])
        self.assertGreaterEqual(end.pop("endNs"), begin["startNs"])
        self.assertEqual(end, {"seq": begin["seq"], "orders": 6, "questions": 37, "status": 200})
        self.assertEqual([v.args[0] for v in self.fixture.db.sql.call_args_list],
                         ["SHOW SESSION STATUS LIKE 'Questions'"] * 2)

    def test_reconnect_and_unfinished_request_do_not_look_successful(self):
        with probe.window(self.root):
            probe.start()
            self.fixture.db._conn = object()
            probe.finish(None, None)
            self.fixture.db.sql.side_effect = [[("Questions", "2")], [("Questions", "4")]]
            probe.start()
        probe.finish(None, SimpleNamespace(status_code=200))
        _, end, unfinished = self.read()
        self.assertIsNone(end["questions"])
        self.assertIsNone(end["status"])
        self.assertNotIn("endNs", unfinished)
        self.assertFalse(probe._file().exists())


idx = importlib.util.spec_from_file_location("test_index", path.with_name("read_index.py"))
index = importlib.util.module_from_spec(idx)
idx.loader.exec_module(index)


class IndexBoundary(unittest.TestCase):
    def test_scoped_temp_directory_and_cleanup_even_on_failure(self):
        with tempfile.TemporaryDirectory() as work:
            folder = Path(work).resolve()
            data = folder / "evidence"
            bench = folder / "surooh-new-native-private" / "bench"
            sites = bench / "sites"
            sites.mkdir(parents=True)
            data.mkdir()
            bench.parent.chmod(0o700)
            env = dict(WMS_TEST_ISOLATED="true", SUROOH_NATIVE_INTEGRATION="true",
                       FRAPPE_BENCH_ROOT=str(bench), BORVAT_TEST_TIMING="1")
            with patch.dict(os.environ, env), patch.object(Path, "cwd", return_value=sites):
                index._scope(bench, data)
                with patch.dict(os.environ, {"SUROOH_NATIVE_INTEGRATION": "false"}):
                    with self.assertRaises(RuntimeError):
                        index._scope(bench, data)
                with self.assertRaises(RuntimeError):
                    index._scope(bench, folder.parent / "other")
                with patch.object(index, "_change", side_effect=[{}, {}]) as change:
                    with self.assertRaisesRegex(ValueError, "test failed"), index.trial(data):
                        raise ValueError("test failed")
                    self.assertEqual([x.args[0] for x in change.call_args_list], [True, False])
                bench.parent.chmod(0o750)
                with self.assertRaises(RuntimeError):
                    index._scope(bench, data)


runner = Path(__file__).resolve().parents[2] / "scripts/commerce-integration/summarize-native-reads.py"
stats = importlib.util.spec_from_file_location("test_aggregate", runner)
aggregate = importlib.util.module_from_spec(stats)
stats.loader.exec_module(aggregate)


class Aggregation(unittest.TestCase):
    def test_grouped_readings_have_explicit_separate_attribution(self):
        begin = {"seq": 1, "startNs": 1, "snapshot": True}
        finish = {"seq": 1, "endNs": 2, "orders": 65, "questions": 375, "status": 200, "grouped": 2}
        report = aggregate.summarize(map(json.dumps, [begin,finish]))
        self.assertEqual(report["profile"], "alternate-unindexed-grouped-reader")
        self.assertEqual(report["groupedStatements"], 2)
        for value in [False, True, 0, "private", -1, 1, 3]:
            with self.assertRaises(ValueError):
                aggregate.summarize(map(json.dumps, [begin,{**finish,"grouped":value}]))
        with self.assertRaises(ValueError):
            aggregate.summarize(map(json.dumps,[{**begin,"snapshot":False},finish]))
        with self.assertRaises(ValueError):
            aggregate.summarize(map(json.dumps,[begin,finish,{**begin,"seq":2}]))
        with self.assertRaises(ValueError):
            aggregate.summarize(map(json.dumps,[begin, {**finish,"unknown": "must not pass"}]))

    def test_interleaving_incomplete_and_session_reconnect(self):
        closed = {"seq": 1, "status": 200, "questions": 30, "orders": 8, "endNs": 6000000}
        lines = list(map(json.dumps, [
            {"seq": 2, "startNs": 2000000, "snapshot": False},
            {"seq": 1, "startNs": 1000000, "snapshot": True},
            closed,
            {"seq": 3, "startNs": 7000000, "snapshot": True},
            {"seq": 2, "endNs": 8000000, "questions": None, "orders": None, "status": 409},
        ]))
        report = aggregate.summarize(lines)
        self.assertEqual(report["peakConcurrent"], 2)
        self.assertEqual(report["snapshots"]["outstanding"], 1)
        self.assertEqual(report["byOrderCount"]["8"]["ms"]["p50"], 5)
        self.assertEqual(report["all"]["ms"]["p95"], 6)
        self.assertIsNone(report["all"]["totalQuestions"])
        self.assertEqual(report["snapshots"]["totalQuestions"], 30)
        for extra in [lines[:1], [lines[2]], [json.dumps({"seq": 1, "raw": "private"})]]:
            with self.assertRaises(ValueError):
                aggregate.summarize(lines + extra)
