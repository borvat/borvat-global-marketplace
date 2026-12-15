"""Synthetic-only stale reservation observation and redaction boundaries."""
import json
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch, Mock

extension = Path(__file__).resolve().parents[2] / "integrations/native-test"
sys.path.insert(0, str(extension))
try:
    from borvat_native_test import stock_retry as case
finally:
    sys.path.remove(str(extension))


class RetryObservation(unittest.TestCase):
    def test_numeric_code_only_from_the_explicit_rollback_exception(self):
        class Deadlock(Exception):
            pass
        for code in (1020, 1213, 1205, None):
            err = Deadlock("unreported")
            err.__cause__ = ValueError(code, "not exported")
            self.assertEqual(case._rollback_code(err, Deadlock), code if code in (1020, 1213) else None)
        self.assertIsNone(case._rollback_code(Deadlock(), Deadlock))
        self.assertIsNone(case._rollback_code(OSError(1020), Deadlock))

    def test_only_the_same_connection_and_bin_count(self):
        message = "DATE 24 [ERROR] Got error 123 when reading table './local/tabBin'"
        lines = [message, message.replace('24', '124'), message.replace('tabBin', 'tabSales Order'),
                 message.replace('123', '122'), message.replace('tabBin', 'OtherTabBin'), 'unknown']
        self.assertEqual(case._database_signal(lines, 24), 1)
        self.assertEqual(case._database_signal(lines, 2), 0)
        lines.append(message.replace("tabBin", "tabSales@0020Order"))
        self.assertEqual(case._database_signal(lines, 24, "tabSales@0020Order"), 1)
        self.assertEqual(case._database_signal(lines, 24), 1)
        with self.assertRaises(RuntimeError):
            case._database_signal(lines, 24, ".*")

    def test_only_the_dedicated_synthetic_component_and_original_order_are_allowed(self):
        self.assertEqual(case._command(case._STALE)["payload"]["lines"],
                         [{"product_id": "TEST-LAST-UNIT", "quantity": 1}])
        self.assertEqual(case._command(case._PICK, "fixture")["operation"], "pick")
        self.assertEqual(case._command(case._CANCEL, "fixture")["operation"], "cancel")
        for key, order in [(case._PICK, None), (case._CANCEL, ""), ("other", "x"), (case._WON, "x")]:
            with self.assertRaises(RuntimeError):
                case._command(key, order)

    def test_one_reservation_belongs_to_the_winner_and_nothing_to_the_failed_attempt(self):
        order = "example"
        active = ((1, 1, 10), ((order,),), ((order, 1, 0),), (1, 1, 10), (case._WON,))
        self.assertEqual(case._verify(active, order)["activeReservations"], 1)
        for i, changed in enumerate([(1, 2, 10), ((order,), ("other",)), (("other", 1, 0),),
                                     (2, 1, 10), (case._STALE, case._WON)]):
            with self.assertRaises(RuntimeError):
                case._verify((*active[:i], changed, *active[i + 1:]), order)
        clean = ((1, 0, 10), (), (), (1, 1, 10), ())
        self.assertEqual(case._verify(clean)["committedCommands"], 0)
        with self.assertRaises(RuntimeError):
            case._verify(clean, cancelled=True)

    def test_wrong_site_stops_before_connect_even_with_local_flags(self):
        test = SimpleNamespace(surooh_native_lab=True, surooh_lab_company="TEST-A",
                               db_host="127.0.0.1", db_port=14306, db_name=case._DB)
        for attr, value in [("surooh_lab_company", "TEST-B"), ("db_host", "foreign.invalid"),
                            ("db_port", 3306), ("db_name", "like_site"), ("surooh_native_lab", False)]:
            mock = Mock(conf=test)
            with patch.object(test, attr, value), self.assertRaises(RuntimeError):
                case._require_site(mock)
            mock.connect.assert_not_called()

    def test_do_not_export_session_or_exception_text_on_failure(self):
        with tempfile.TemporaryDirectory() as work:
            folder = Path(work)
            with patch.dict("os.environ", {"FRAPPE_BENCH_ROOT":work}), \
                    patch.dict(sys.modules, {"frappe":Mock()}), patch.object(case, "_scope"), \
                    patch.object(case, "_exercise", side_effect=ValueError("private reason")):
                self.assertFalse(case.run(folder, "session value"))
                raw = (folder / "borvat-stock-retry.json").read_text()
                self.assertEqual(json.loads(raw)["status"], "FAILED")
                self.assertNotIn("private reason", raw)
                self.assertNotIn("session value", raw)
                with self.assertRaises(RuntimeError):
                    case.run(folder, "unchanged")
                self.assertEqual((folder / "borvat-stock-retry.json").read_text(), raw)
