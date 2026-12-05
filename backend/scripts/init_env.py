"""Genera backend/.env a partir de un archivo local con la contraseña admin.

Uso (desde backend/):

    python scripts/init_env.py --password-file ..\\.admin_password

El archivo de contraseña debe contener solo la contraseña (una línea). Nunca se
commitea. El script tampoco imprime la contraseña ni el hash.
"""

from __future__ import annotations

import argparse
import pathlib
import secrets
import sys

from argon2 import PasswordHasher
from dotenv import dotenv_values

BACKEND_DIR = pathlib.Path(__file__).resolve().parents[1]
DEFAULT_PASSWORD_FILE = BACKEND_DIR.parents[1] / ".admin_password" / "password.txt"
DEFAULT_OUTPUT = BACKEND_DIR / ".env"
EXAMPLE = BACKEND_DIR / ".env.example"


def read_password(path: pathlib.Path) -> str:
    if not path.exists():
        raise SystemExit(
            f"No existe el archivo de contraseña: {path}\n"
            "Crea ese archivo con la contraseña admin (solo una línea) y vuelve a ejecutar."
        )
    password = path.read_text(encoding="utf-8").strip()
    if not password:
        raise SystemExit("El archivo de contraseña está vacío.")
    if len(password) < 8:
        raise SystemExit("La contraseña debe tener al menos 8 caracteres.")
    return password


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Genera backend/.env con secretos locales")
    parser.add_argument("--password-file", type=pathlib.Path, default=DEFAULT_PASSWORD_FILE)
    parser.add_argument("--output", type=pathlib.Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--force", action="store_true", help="Sobrescribe un .env existente")
    args = parser.parse_args(argv)

    if args.output.exists() and not args.force:
        print(f"Ya existe {args.output}. Usa --force para sobrescribirlo.")
        return 1

    password = read_password(args.password_file)
    password_hash = PasswordHasher().hash(password)

    values = dotenv_values(EXAMPLE) if EXAMPLE.exists() else {}
    values.update(
        {
            "APP_ENV": "development",
            "DATABASE_URL": "sqlite:///./data/pothole_web.db",
            "JWT_SECRET": secrets.token_urlsafe(64),
            "JWT_EXPIRE_HOURS": "8",
            "ADMIN_USER": "admin",
            "ADMIN_PASSWORD_HASH": password_hash,
            "INGEST_API_KEY": secrets.token_urlsafe(32),
            "CORS_ORIGINS": "https://upcpothole.github.io,http://localhost:5173,http://127.0.0.1:5173",
            "SUGGESTION_RETENTION_DAYS": "90",
            "ENABLE_DEMO_SEED": "true",
            "IP_HASH_SALT": secrets.token_urlsafe(32),
            "RATE_LIMIT_ENABLED": "true",
        }
    )

    lines = []
    for key, value in values.items():
        if value is None:
            value = ""
        if key == "ADMIN_PASSWORD_HASH":
            lines.append(f'{key}="{value}"')
        else:
            lines.append(f"{key}={value}")
    args.output.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"Escrito: {args.output}")
    print("Admin:", values.get("ADMIN_USER", "admin"))
    print("Secretos generados: JWT_SECRET, INGEST_API_KEY, IP_HASH_SALT.")
    print("No se imprimen la contraseña ni el hash. Guarda la contraseña en tu gestor.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
