"""Independent, opt-in browser profile. These tests are not native acceptance."""
from pathlib import Path
import tempfile
import json
import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import patch

extension = Path(__file__).resolve().parents[2] / "integrations/native-test"
sys.path.insert(0, str(extension))
try:
    from borvat_native_test import grouped_profile as candidate
finally:
    sys.path.remove(str(extension))


def test_site():
    return SimpleNamespace(
        request=SimpleNamespace(path="/api/method/surooh_accounting.native_lab.api.command", method="POST"),
        local=SimpleNamespace(site="wms-native-a.invalid", borvat_read_sample=(12, 13, None)),
        conf=SimpleNamespace(surooh_native_lab=True, surooh_lab_company="TEST-A",
                             db_host="127.0.0.1", db_port=14306, db_name="surooh_fresh_wms_a"),
    )


class IsolatedCandidate(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.bench = self.root / "surooh-new-native-unit" / "bench"
        self.bench.mkdir(mode=0o700, parents=True)
        self.bench.parent.chmod(0o700)
        self.window = self.bench / ".borvat-read-window"
        self.window.touch(mode=0o600)
        self.env = {
            "WMS_TEST_ISOLATED": "true", "SUROOH_NATIVE_INTEGRATION": "true",
            "BORVAT_TEST_TIMING": "1","BORVAT_GROUPED_TRIAL": "1", "FRAPPE_BENCH_ROOT": str(self.bench),
        }
        env = patch.dict(os.environ, self.env, clear=True)
        env.start()
        self.addCleanup(env.stop)
        self.site = test_site()
        self.body = dict(company="TEST-A", source="lab-manual", operation="snapshot", payload={}, request_id="sample-12")

    def test_requires_every_switch_and_a_private_bench(self):
        self.assertTrue(candidate.enabled())
        for key in self.env:
            with patch.dict(os.environ, {key:""}):
                self.assertFalse(candidate.enabled(), key)
        self.bench.parent.chmod(0o755)
        self.assertFalse(candidate.enabled())
        self.bench.parent.chmod(0o700)
        with patch.dict(os.environ, {"FRAPPE_BENCH_ROOT":str(self.root)}):
            self.assertFalse(candidate.enabled())
        self.assertFalse(hasattr(candidate,"command"))

    def test_no_alias_or_outside_site_can_use_the_profile(self):
        self.assertTrue(candidate.admitted(self.site))
        for owner, attr, value in [
            ("request", "method", "GET"), ("request","path","/api/method/another"),
            ("local", "site", "other.invalid"), ("conf","db_host","db.invalid"),
            ("conf","db_name","surooh_fresh_wms_b"),("conf","surooh_lab_company","TEST-B"),
            ("conf","surooh_native_lab",False), ("conf","db_port",3306),
        ]:
            with patch.object(getattr(self.site,owner), attr, value):
                self.assertFalse(candidate.admitted(self.site),attr)
        with patch.dict(os.environ,{"BORVAT_GROUPED_TRIAL":""}):
            self.assertFalse(candidate.admitted(self.site))

    def test_only_a_measured_unmodified_snapshot_can_use_grouping(self):
        self.assertTrue(candidate.applies(self.site,self.body))
        for change in ({"company":"TEST-B"},{"source":"other"},{"operation":"ship"},
                       {"payload":{"unexpected":True}},{"unknown":True}):
            self.assertFalse(candidate.applies(self.site,{**self.body,**change}),change)
        with patch.object(self.site.local,"borvat_read_sample",None):
            self.assertFalse(candidate.applies(self.site,self.body))
        self.window.unlink()
        self.assertFalse(candidate.applies(self.site,self.body))
        self.window.symlink_to(self.bench)
        self.assertFalse(candidate.applies(self.site,self.body))

    def test_same_executable_instructions_in_private_globals(self):
        scope = {}
        exec("def transform(value):\n return 'original'\ndef checked(value):\n"
             " if value != 8: raise ValueError()\n return transform(value)",scope)
        original = scope["checked"]
        private = candidate._bind(original, {**scope, "transform": lambda v: v*7})
        self.assertIs(private.__code__,original.__code__)
        self.assertEqual(private(8),56)
        self.assertEqual(original(8),"original")
        for f in (private, original):
            with self.assertRaises(ValueError):
                f(7)

    def test_no_benchmark_credit_for_replays_missing_markers_or_wrong_counts(self):
        rows = [dict(seq=1,startNs=1,snapshot=True),dict(seq=1,endNs=3,status=200,questions=120,orders=55,grouped=1)]
        def summarize(values):
            return candidate.summary(values)
        result = summarize(rows)
        self.assertEqual(result["requests"],1)
        self.assertEqual(result["groups"],1)
        self.assertEqual(result["maxOrders"],55)
        self.assertNotIn("seq",json.dumps(result))
        for invalid in [[],rows[:1],rows[1:],rows*2,rows+[dict(seq=2,startNs=5,snapshot=True)]]:
            with self.assertRaises(RuntimeError):
                summarize(invalid)
        for changes in ({"orders":0},{"orders":65},{"status":500},{"grouped":0},
                        {"grouped":True},{"grouped":None},{"questions":None}):
            with self.assertRaises(RuntimeError):
                summarize([rows[0],{**rows[1],**changes}])
        with self.assertRaises(RuntimeError):
            summarize([{**rows[0],"snapshot":False},rows[1]])

    def test_marker_cannot_replace_the_unindexed_control_or_the_indexed_profile(self):
        for measure, index, paired in [(False,False,True),(True,True,True),(True,False,False)]:
            with self.assertRaises(RuntimeError):
                candidate.require_profile(measure,index,paired)
        candidate.require_profile(True,False,True)
