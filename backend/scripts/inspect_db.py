"""Read-only database check for ISHARA AI.

Run from the backend folder:  python scripts/inspect_db.py
It opens a READ ONLY transaction, so it cannot change anything.
It never prints the connection string or any value from .env.
"""
import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))
os.chdir(BACKEND_DIR)

from dotenv import load_dotenv  # noqa: E402
from sqlalchemy import create_engine, inspect, text  # noqa: E402

load_dotenv()
url = os.getenv("DATABASE_URL")
if not url:
    print("DATABASE_URL: MISSING in backend/.env")
    sys.exit(1)

from models import Base  # noqa: E402

engine = create_engine(url, pool_pre_ping=True)

try:
    with engine.connect() as conn:
        conn.execute(text("SET TRANSACTION READ ONLY"))
        print("Connection: OK (read-only transaction)")
        db_name = conn.execute(text("SELECT current_database()")).scalar()
        print(f"Database name is 'ishara_ai': {db_name == 'ishara_ai'}")

        insp = inspect(conn)
        tables = sorted(insp.get_table_names())
        print(f"Tables ({len(tables)}): {', '.join(tables)}")

        model_tables = sorted(Base.metadata.tables)
        missing_tables = [t for t in model_tables if t not in tables]
        print(f"Model tables missing in DB: {missing_tables or 'none'}")

        for table_name in model_tables:
            if table_name not in tables:
                continue
            db_cols = {c["name"]: c for c in insp.get_columns(table_name)}
            model_cols = Base.metadata.tables[table_name].columns
            missing = [c.name for c in model_cols if c.name not in db_cols]
            extra = [
                f"{name}{' (NOT NULL)' if not col['nullable'] and col.get('default') is None else ''}"
                for name, col in db_cols.items()
                if name not in model_cols
            ]
            print(f"[{table_name}] columns in model but not in DB: {missing or 'none'}")
            print(f"[{table_name}] extra columns in DB: {extra or 'none'}")

        if "users" in tables:
            idx = [i["name"] for i in insp.get_indexes("users")]
            print(f"[users] indexes: {', '.join(idx) or 'none'}")
            counts = conn.execute(
                text(
                    "SELECT count(*) AS total, "
                    "count(*) FILTER (WHERE is_verified) AS verified "
                    "FROM users"
                )
            ).one()
            print(f"[users] rows: {counts.total} (verified: {counts.verified})")

        if "alembic_version" in tables:
            versions = [r[0] for r in conn.execute(text("SELECT version_num FROM alembic_version"))]
            print(f"alembic_version: {versions or 'empty'}")
        else:
            print("alembic_version: table does not exist (Alembic has never been run)")

        conn.rollback()
except Exception as error:  # pragma: no cover - diagnostic script
    print(f"Connection or query failed: {type(error).__name__}. Check DATABASE_URL in backend/.env.")
    sys.exit(1)
