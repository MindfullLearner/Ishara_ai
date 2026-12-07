"""DEV-ONLY: create a verified test user and a test admin for local testing.

Safety:
  * Refuses to run unless ISHARA_ENV=development is set IN THE SHELL for
    this one command (it is not read from .env, so it can't be left on).
  * Refuses unless DATABASE_URL points at localhost / 127.0.0.1.
  * Never runs automatically, never overwrites or deletes anything: if an
    account with the e-mail already exists it is skipped.
  * Passwords are given on the command line; nothing is printed back.

Usage (PowerShell, inside backend with the venv active):
  $env:ISHARA_ENV = "development"
  python scripts/seed_dev_users.py --user-password "<pw>" --admin-password "<pw>"
  Remove-Item Env:ISHARA_ENV
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dotenv import load_dotenv  # noqa: E402

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

TEST_USER = ("Test User", "testuser@ishara-dev.com", "user")
TEST_ADMIN = ("Test Admin", "testadmin@ishara-dev.com", "admin")
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def guard() -> None:
    if os.environ.get("ISHARA_ENV") != "development":
        sys.exit("Refusing to run: set ISHARA_ENV=development in this shell first (dev only).")
    url = os.environ.get("DATABASE_URL") or ""
    host = urlparse(url.replace("postgresql+psycopg2", "postgresql")).hostname
    if host not in LOCAL_HOSTS:
        sys.exit("Refusing to run: DATABASE_URL must point at a local database.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--user-password", required=True)
    parser.add_argument("--admin-password", required=True)
    args = parser.parse_args()
    guard()

    for pw in (args.user_password, args.admin_password):
        if len(pw) < 8:
            sys.exit("Passwords must be at least 8 characters.")

    from pwdlib import PasswordHash
    from sqlalchemy import func

    from database import SessionLocal
    from models import User

    hasher = PasswordHash.recommended()
    db = SessionLocal()
    try:
        for (name, email, role), password in ((TEST_USER, args.user_password), (TEST_ADMIN, args.admin_password)):
            exists = db.query(User).filter(func.lower(User.email) == email).first()
            if exists:
                print(f"skip   {email} (already exists, not changed)")
                continue
            db.add(User(full_name=name, email=email, password_hash=hasher.hash(password),
                        role=role, status="active", is_verified=True))
            db.commit()
            print(f"created {email} ({role}, verified)")
    finally:
        db.close()


if __name__ == "__main__":
    main()
