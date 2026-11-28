"""Restore a Render export into a disposable, socket-only LOCAL PostgreSQL 18.

Accepts no remote destination or production connection string. Never restores
into an existing cluster. The report contains schema/table counts, not rows.
"""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import time
import urllib.parse

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--export", dest="export_path", required=True, type=Path)
parser.add_argument("--report", required=True, type=Path)
parser.add_argument("--pg-bin", type=Path, default=Path("/opt/homebrew/opt/postgresql@18/bin"))
args = parser.parse_args()
os.umask(0o077)
source = args.export_path.resolve(strict=True)
assert source.is_file(), "Export must be a regular archive file"
pgbin = args.pg_bin.resolve(strict=True)
for tool in ("initdb", "pg_ctl", "pg_restore", "psql", "createdb"):
    assert (pgbin / tool).is_file(), f"Missing PostgreSQL tool: {tool}"
assert " 18." in subprocess.check_output([str(pgbin / "pg_restore"), "--version"], text=True)
started = time.monotonic()
scratch = Path(tempfile.mkdtemp(prefix="scaffold-restore-", dir="/private/tmp"))
cluster, socket, unpacked = (scratch / name for name in ("cluster", "socket", "export"))
socket.mkdir(mode=0o700)
unpacked.mkdir(mode=0o700)
log = scratch / "private-restore.log"
running = False
report = {"started_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
          "export_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
          "destination": "new disposable local Unix-socket-only PostgreSQL 18",
          "production_database_modified": False}

def run(command, *, env=None, capture=False):
    with log.open("ab") as errors:
        result = subprocess.run(command, env=env, stdout=subprocess.PIPE if capture else errors,
                                stderr=errors, text=capture, check=False)
    if result.returncode:
        raise RuntimeError(f"{Path(command[0]).name} failed; private log retained beside export")
    return result.stdout if capture else None

try:
    with tarfile.open(source) as archive:
        for member in archive:
            destination = (unpacked / member.name).resolve()
            if not destination.is_relative_to(unpacked) or not (member.isfile() or member.isdir()):
                raise ValueError("Unsafe member in export archive")
            if member.isdir():
                destination.mkdir(parents=True, exist_ok=True, mode=0o700)
            else:
                destination.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                with archive.extractfile(member) as incoming, destination.open("wb") as outgoing:
                    shutil.copyfileobj(incoming, outgoing)
    tocs = list(unpacked.rglob("toc.dat"))
    assert len(tocs) == 1, "Expected one PostgreSQL directory-format export"
    restore_source = tocs[0].parent
    run([str(pgbin / "pg_restore"), "--list", str(restore_source)])
    run([str(pgbin / "initdb"), "-D", str(cluster), "--username=scaffold_restore_drill",
         "--auth-local=trust", "--auth-host=reject", "--no-locale", "-E", "UTF8"])
    options = f"-h '' -k {socket} -p 55483"
    run([str(pgbin / "pg_ctl"), "-D", str(cluster), "-l", str(scratch / "postgres.log"),
         "-o", options, "-w", "start"])
    running = True
    environment = {key: value for key,value in os.environ.items()
                   if not key.startswith("PG") and key != "DATABASE_URL"}
    environment.update(PGHOST=str(socket), PGPORT="55483",
                       PGUSER="scaffold_restore_drill", PGDATABASE="scaffold_restore_drill")
    run([str(pgbin / "createdb"), "scaffold_restore_drill"], env=environment)
    run([str(pgbin / "pg_restore"), "--no-owner", "--no-privileges", "--exit-on-error",
         "--dbname=scaffold_restore_drill", str(restore_source)], env=environment)

    def sql(statement):
        return run([str(pgbin / "psql"), "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", statement],
                   env=environment, capture=True).strip()

    tables = json.loads(sql("SELECT COALESCE(json_agg(tablename ORDER BY tablename),'[]'::json) FROM pg_tables WHERE schemaname='public'"))
    required = {"scaffold_accounts", "scaffold_saved_lessons"}
    assert required.issubset(set(tables)), "Account/lesson tables missing from export"

    def counts_and_fingerprints():
        result = {}
        for table in tables:
            quoted = '"' + table.replace('"', '""') + '"'
            # Hash inside PostgreSQL; no real account/lesson rows leave the process.
            result[table] = json.loads(sql(f"SELECT json_build_object('rows',count(*),'fingerprint',md5(COALESCE(string_agg(digest,'' ORDER BY digest),''))) FROM (SELECT md5(row_to_json(t)::text) AS digest FROM public.{quoted} t) d"))
        return result

    before = counts_and_fingerprints()
    environment["DATABASE_URL"] = "postgresql:///scaffold_restore_drill?" + urllib.parse.urlencode({
        "host": str(socket), "port": "55483", "user": "scaffold_restore_drill"})
    store_result = run(["node", "scripts/check-restored-account-store.mjs"], env=environment, capture=True)
    after = counts_and_fingerprints()
    assert before == after, "Original restored rows changed during account-store fixture test"
    report.update(status="passed", table_counts={name: item["rows"] for name,item in before.items()},
                  original_rows_unchanged_after_fixture=True,
                  application_checks=json.loads(store_result.strip()),
                  export_readable=True, local_restore_passed=True)
except Exception as error:
    report.update(status="failed", error=str(error))
    if log.exists():
        shutil.copyfile(log, source.parent / "restore-private-error.log")
    raise
finally:
    running = (cluster / "postmaster.pid").exists()
    if running:
        with log.open("ab") as output:
            stopped = subprocess.run([str(pgbin / "pg_ctl"), "-D", str(cluster), "-m", "fast", "-w", "stop"],
                                     stdout=output, stderr=output, check=False)
        if stopped.returncode:
            report["cleanup"] = "Local cluster could not be stopped; scratch retained for inspection"
        else:
            running = False
    if not running:
        shutil.rmtree(scratch)
        report["temporary_database_removed"] = True
    report["elapsed_seconds"] = round(time.monotonic()-started, 2)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({key:report.get(key) for key in ("status", "local_restore_passed", "original_rows_unchanged_after_fixture", "temporary_database_removed", "elapsed_seconds")}))
