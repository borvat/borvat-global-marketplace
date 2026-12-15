"""Scope, binding and redaction checks. Actual locks require both real sessions."""
import json
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch, Mock, MagicMock

extension = Path(__file__).resolve().parents[2] / "integrations/native-test"
sys.path.insert(0, str(extension))
try:
    from borvat_native_test import batch_reads as case
finally:
    sys.path.remove(str(extension))


class BatchChecks(unittest.TestCase):
    def test_only_the_active_drivers_nowait_code_means_the_lock_is_held(self):
        class OperationalError(Exception):
            pass
        db = MagicMock(OperationalError=OperationalError)
        other = db.get_connection.return_value
        cursor = other.cursor.return_value.__enter__.return_value
        cursor.execute.side_effect = OperationalError(1205, "not for export")
        self.assertTrue(case._contended(db, "reference"))
        cursor.execute.side_effect = OperationalError(1020, "not lock contention")
        with self.assertRaises(RuntimeError):
            case._contended(db, "reference")
        cursor.execute.side_effect = None
        cursor.fetchone.return_value = ("reference",)
        self.assertFalse(case._contended(db, "reference"))
        self.assertEqual(other.rollback.call_count, 3)
        self.assertEqual(other.close.call_count, 3)

    def test_company_source_and_order_keys_are_bound_even_across_chunks(self):
        names = [f"private-{i}" for i in range(129)]
        db = Mock()
        db.sql.side_effect = [[("a", names[1]), ("b", names[1])], [], [("c", names[-1])]]
        hits = case._batch(db, "TEST-A", names)
        self.assertEqual(list(hits), names)
        self.assertEqual([x for x in hits if hits[x]], [names[1], names[-1]])
        self.assertEqual(db.sql.call_count, 3)
        seen = []
        for call in db.sql.call_args_list:
            sql, params = call.args
            self.assertTrue(sql.endswith("FOR UPDATE") and sql.startswith("SELECT "))
            self.assertIn("company=%s AND source=%s", sql)
            self.assertIn("JSON_EXTRACT(result,'$.shipment_batch')=true", sql)
            self.assertNotIn("private", sql)
            self.assertEqual(sql.count("%s"), len(params))
            self.assertEqual(params[:2], ("TEST-A", "lab-manual"))
            self.assertLessEqual(len(params), case._WINDOW + 2)
            seen.extend(params[2:])
        self.assertEqual(seen, names)

    def test_rejects_mismatches_before_reporting_a_result(self):
        db = Mock()
        for company, names in [("other", ["test"]), ("TEST-A", ["a", "a"]),
                               ("TEST-B", [""]), ("TEST-B", ["x" * 141])]:
            with self.assertRaises(RuntimeError):
                case._batch(db, company, names)
        self.assertEqual(case._batch(db, "TEST-B", []), {})
        db.sql.assert_not_called()
        db.sql.return_value = [("a", "foreign")]
        with self.assertRaises(RuntimeError):
            case._batch(db, "TEST-A", ["ours"])

    def test_compare_flag_cannot_open_an_unmarked_site_or_publish_errors(self):
        f = SimpleNamespace(destroy=Mock(), init=Mock(), connect=Mock(),
                            conf=SimpleNamespace(surooh_native_lab=False))
        with self.assertRaises(RuntimeError):
            case._site(f, "B", {})
        f.connect.assert_not_called()
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            with patch.dict("os.environ", {"FRAPPE_BENCH_ROOT": tmp, "WMS_TEST_ISOLATED": "false"}):
                with self.assertRaises(RuntimeError):
                    case.run(directory)
                self.assertEqual(list(directory.iterdir()), [])
                with patch.object(case, "_scope"), patch.dict(sys.modules, {"frappe": f}), \
                        patch.object(case, "_site", side_effect=ValueError("private-record")):
                    self.assertFalse(case.run(directory))
                    with self.assertRaises(RuntimeError):
                        case.run(directory)
                data = (directory / "borvat-batch-reads.json").read_text()
                self.assertNotIn("private", data)
                self.assertEqual(json.loads(data)["status"], "FAILED")
