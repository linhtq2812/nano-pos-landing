"""Nano Manager shots: the app's own golden tests, re-rendered with the demo shop's products.

Copies the golden test and its receipt fixtures into nano-pos-manager/test under temporary
names, swaps the product names, renders into a temp folder and always removes the copies.
The app's committed goldens are never touched.

Usage: python3 tools/shots/manager.py   (nano-pos-manager must sit next to this repo)
"""
import os
import pathlib
import subprocess
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from to_webp import convert  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[2]
APP = pathlib.Path(os.environ.get('NANO_POS_MANAGER', ROOT.parent / 'nano-pos-manager'))
SHOTS = {
    'manager-home': 'home_light.png',
    'manager-stocktake': 'stocktake_count_light.png',
    'manager-debt': 'customer_debt_light.png',
    'manager-receipt': 'receipt_editor_light.png',
}
TESTS = r'^(home|stocktake count|customer debt with adjustments|receipt editor) \(light\)$'
# Order matters: longer names first.
NAMES = [
    ('Công ty TNHH Thực phẩm Bình Minh', 'Công ty TNHH Phân phối Bình Minh'),
    ('Sữa tươi không đường 180ml', 'Khăn giấy hộp'),
    ('Bánh quy bơ', 'Kem dưỡng tay 30ml'),
    ('Sữa TH 180ml', 'Kem chống nắng 50ml'),
    ('Bánh quy', 'Bình giữ nhiệt 500ml'),
    ('Nước suối', 'Khăn tắm cotton'),
    ('NS-01', 'KT-01'),
    ('Kẹo dừa', 'Mặt nạ giấy'),
]


def swapped(path: pathlib.Path) -> str:
    text = path.read_text()
    for old, new in NAMES:
        text = text.replace(old, new)
    return text


def main() -> None:
    test = APP / 'test' / 'goldens' / 'landing_manager_shots_test.dart'
    fixtures = APP / 'test' / 'support' / 'landing_receipt_fixtures.dart'
    for f in (test, fixtures):
        if f.exists():
            sys.exit(f'refusing: {f} already exists (left over from a killed run?)')
    out = ROOT / 'assets' / 'shots'
    with tempfile.TemporaryDirectory() as raw:
        try:
            fixtures.write_text(swapped(APP / 'test' / 'support' / 'receipt_fixtures.dart'))
            test.write_text(
                swapped(APP / 'test' / 'goldens' / 'screens_golden_test.dart')
                .replace("support/receipt_fixtures.dart'", "support/landing_receipt_fixtures.dart'")
                .replace("matchesGoldenFile('", f"matchesGoldenFile('{raw}/"))
            subprocess.run(['flutter', 'test', '--no-pub', '--update-goldens', '--concurrency=1',
                            '--name', TESTS, str(test.relative_to(APP))], cwd=APP, check=True)
        finally:
            test.unlink(missing_ok=True)
            fixtures.unlink(missing_ok=True)
        for name, golden in SHOTS.items():
            convert(f'{raw}/{golden}', str(out / f'{name}.webp'), width=720)
            print(name)


if __name__ == '__main__':
    main()
