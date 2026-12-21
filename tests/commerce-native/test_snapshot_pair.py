"""The complete projection and lock timing require the two real disposable sites."""
from pathlib import Path
import tempfile
import json
import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import patch, Mock

extension=Path(__file__).resolve().parents[2]/"integrations/native-test"
sys.path.insert(0,str(extension))
try:
    from borvat_native_test import snapshot_pair as pair
finally:
    sys.path.remove(str(extension))


class SnapshotChecks(unittest.TestCase):
    def test_orders_are_not_reordered_and_lookup_is_local_to_this_call(self):
        rows=[SimpleNamespace(name=name) for name in ("third","first","last")]
        db=Mock()
        db.sql.side_effect=[[("x","last"),("y","third")],[]]
        matches=pair._orders(db,"TEST-A",rows)
        self.assertEqual(matches,[(rows[0],True),(rows[1],False),(rows[2],True)])
        self.assertEqual(pair._orders(db,"TEST-A",rows),[(r,False) for r in rows])
        self.assertEqual(db.sql.call_count,2)
        with self.assertRaises(RuntimeError):
            pair._orders(db,"TEST-A",rows+rows[:1])
        with self.assertRaises(RuntimeError):
            pair._orders(db,"external",rows)

    def test_every_field_type_list_position_and_value_are_significant(self):
        sample={"items":[{"x":1}],"orders":[{"id":"a"},{"id":"b"}],"movements":[],"general_ledger":[]}
        frozen=pair._canonical(sample)
        for key,value in [("items",[{"x":True}]),("orders",sample["orders"][::-1]),
                          ("movements",[1]),("general_ledger",[{"debit":1}])]:
            self.assertNotEqual(frozen,pair._canonical(dict(sample,**{key:value})))
        self.assertEqual(frozen,pair._canonical(dict(reversed(list(sample.items())))))

    def test_the_reference_must_match_the_reviewed_upstream_source(self):
        def changed(company,warehouse):
            raise AssertionError("This unreviewed body must never run")
        with self.assertRaises(RuntimeError):
            pair._comparison(changed)

    def test_a_partial_or_wrong_company_snapshot_is_not_success(self):
        good={"company":"TEST-B","warehouse":"B","items":[1],"orders":[{"id":"a"}],
              "movements":[4],"general_ledger":[5]}
        self.assertEqual(pair._counts(good,"TEST-B","B")["orders"],1)
        for data in [dict(good,orders=[]),dict(good,items=None),dict(good,company="TEST-A"),
                     dict(good,warehouse="X"),dict(good,orders=[{"id":"a"}]*2),{}]:
            with self.assertRaises(RuntimeError):
                pair._counts(data,"TEST-B","B")

    def test_cannot_measure_another_environment_or_record_raw_data(self):
        mocked=SimpleNamespace(destroy=Mock(),init=Mock(),connect=Mock(),conf=SimpleNamespace(surooh_native_lab=False))
        with self.assertRaises(RuntimeError):
            pair._site(mocked,"A",{})
        mocked.connect.assert_not_called()
        with tempfile.TemporaryDirectory() as output:
            directory=Path(output)
            with patch.dict(os.environ, {"FRAPPE_BENCH_ROOT":output,"WMS_TEST_ISOLATED":"false"}):
                with self.assertRaises(RuntimeError):
                    pair.run(directory)
                self.assertEqual(list(directory.iterdir()),[])
                with patch.object(pair,"_scope"),patch.dict(sys.modules,{"frappe":mocked}), \
                     patch.object(pair,"_site",side_effect=ValueError("private order")):
                    self.assertFalse(pair.run(directory))
                    with self.assertRaises(RuntimeError):
                        pair.run(directory)
                raw=(directory/"borvat-snapshot-pair.json").read_text()
                self.assertNotIn("private order",raw)
                self.assertEqual(json.loads(raw)["status"],"FAILED")


if __name__=="__main__":
    unittest.main()
