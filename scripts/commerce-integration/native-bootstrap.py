"""Reuse the exact WMS bootstrap, substituting only its additional-case installer.

Requires an explicit checkout. Hash/source identities are recorded by the original
runner. This does not skip native assertions or promote blocked browser results.
"""
import argparse
import hashlib
from pathlib import Path
import sys
import shutil
import time

parser=argparse.ArgumentParser(add_help=False)
parser.add_argument('--wms-root',type=Path,required=True)
parser.add_argument('--measure-reads',action='store_true',
                    help='Record isolated B01 request timing and MariaDB question counts')
parser.add_argument('--trial-index',action='store_true',
                    help='Trial a reversible virtual index during measured B01 only')
parser.add_argument('--verify-stock-retry', action='store_true',
                    help='After B01, replay one stale last-unit order on site A')
parser.add_argument('--compare-batch-reads', action='store_true',
                    help='After B01, compare unindexed shipment reads on both synthetic sites')
parser.add_argument('--compare-snapshot-reads', action='store_true',
                    help='After B01, compare full read-only warehouse projections without an index')
parser.add_argument('--trial-grouped-projection', action='store_true',
                    help='Alternate unindexed read profile during measured B01, never a baseline')
args,remaining=parser.parse_known_args()
if args.trial_index and not args.measure_reads:
    parser.error("--trial-index requires --measure-reads")
if args.verify_stock_retry and not args.measure_reads:
    parser.error("--verify-stock-retry requires --measure-reads")
if args.compare_batch_reads and not args.measure_reads:
    parser.error("--compare-batch-reads requires --measure-reads")
if args.compare_snapshot_reads and not args.compare_batch_reads:
    parser.error("--compare-snapshot-reads requires --compare-batch-reads")
if args.trial_grouped_projection and (args.trial_index or not args.compare_snapshot_reads):
    parser.error("--trial-grouped-projection requires paired reads and excludes --trial-index")
wms=args.wms_root.resolve()
sys.path.insert(0,str(wms/'verification/native_integration'))
source=(wms/'verification/native_integration/bootstrap.py').read_text()
old='ROOT / "verification/native_integration/install_site.py"'
if source.count(old)!=1:
    raise RuntimeError('Upstream installer dispatch changed: review required')
root=Path(__file__).resolve().parents[2]
original_remove=shutil.rmtree
def remove_owned(path,*positional,**keywords):
    owned=Path(path).absolute()
    if owned.parent!=root.parent or not owned.name.startswith('surooh-new-native-'):
        return original_remove(path,*positional,**keywords)
    # A previous native run exposed delayed filesystem teardown after MariaDB exited.
    # Retry only this runner-owned disposable directory; preserve a real cleanup failure.
    for attempt in range(6):
        try:
            if owned.exists(): original_remove(path,*positional,**keywords)
            return
        except OSError:
            if attempt==5: raise
            time.sleep(0.2)
shutil.rmtree=remove_owned
installer=repr(str(root/'scripts/commerce-integration/native-installer.py'))
if args.measure_reads:
    installer += ', "--measure-reads"'
if args.trial_index:
    installer += ', "--trial-index"'
if args.verify_stock_retry:
    installer += ', "--verify-stock-retry"'
if args.compare_batch_reads:
    installer += ', "--compare-batch-reads"'
if args.compare_snapshot_reads:
    installer += ', "--compare-snapshot-reads"'
if args.trial_grouped_projection:
    installer += ', "--trial-grouped-projection"'
    print("DIAGNOSTIC: grouped projections, no trial index. Not baseline acceptance.", flush=True)
source=source.replace(old,installer)
sys.argv=[sys.argv[0],*remaining]
namespace={'__name__':'borvat_composed_bootstrap','__file__':str(wms/'verification/native_integration/bootstrap.py')}
exec(compile(source,str(wms/'verification/native_integration/bootstrap.py'),'exec'),namespace)
print('WMS bootstrap source SHA256',hashlib.sha256((wms/'verification/native_integration/bootstrap.py').read_bytes()).hexdigest(),flush=True)
sys.exit(namespace['main']())
