r"""Backup diario seguro de SQLite (compatible con modo WAL).

Uso (desde backend/):

    .\.venv\Scripts\python.exe scripts\backup_db.py

Por defecto respalda backend/data/pothole_web.db en backend/backups/
y elimina respaldos con más de 30 días.
"""

from __future__ import annotations

import argparse
import datetime
import pathlib
import sqlite3

BACKEND_DIR = pathlib.Path(__file__).resolve().parents[1]
DEFAULT_SRC = BACKEND_DIR / "data" / "pothole_web.db"
DEFAULT_DST_DIR = BACKEND_DIR / "backups"


def create_backup(
    src: pathlib.Path = DEFAULT_SRC,
    dst_dir: pathlib.Path = DEFAULT_DST_DIR,
    keep_days: int = 30,
    today: datetime.date | None = None,
) -> pathlib.Path:
    if not src.exists():
        raise SystemExit(f"No existe la base de datos origen: {src}")

    dst_dir.mkdir(parents=True, exist_ok=True)
    current_date = today or datetime.date.today()
    dst = dst_dir / f"pothole_web_{current_date:%Y%m%d}.db"

    con = sqlite3.connect(src)
    try:
        new = sqlite3.connect(dst)
        try:
            with new:
                con.backup(new)
        finally:
            new.close()
    finally:
        con.close()

    if keep_days > 0:
        cutoff = current_date - datetime.timedelta(days=keep_days)
        for existing in dst_dir.glob("pothole_web_*.db"):
            stem_date = existing.stem.removeprefix("pothole_web_")
            try:
                file_date = datetime.datetime.strptime(stem_date, "%Y%m%d").date()
            except ValueError:
                continue
            if file_date < cutoff:
                existing.unlink(missing_ok=True)

    return dst


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Respaldo diario de SQLite con retención")
    parser.add_argument("--src", type=pathlib.Path, default=DEFAULT_SRC)
    parser.add_argument("--dst-dir", type=pathlib.Path, default=DEFAULT_DST_DIR)
    parser.add_argument("--keep-days", type=int, default=30)
    args = parser.parse_args(argv)

    dst = create_backup(src=args.src, dst_dir=args.dst_dir, keep_days=args.keep_days)
    print(f"backup: {dst}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
