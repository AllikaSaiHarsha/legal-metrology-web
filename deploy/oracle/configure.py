"""Prepare server-local environment once. Never put secrets in command arguments."""
import getpass
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys

folder = Path(__file__).resolve().parent
target = folder / ".env"
if target.exists():
    sys.exit("An environment already exists. Keep the original database and evidence keys.")
if sys.argv[1:] == ["--ci"] and os.environ.get("GITHUB_ACTIONS") == "true":
    host, gemini = "test.ci.ts.net", "unused-test-value"
elif not sys.argv[1:]:
    state = json.loads(subprocess.check_output(["tailscale", "status", "--json"]))
    host = state["Self"]["DNSName"].rstrip(".").lower()
    if state["BackendState"] != "Running" or not re.fullmatch(r"[a-z0-9-]+\.[a-z0-9-]+\.ts\.net", host):
        sys.exit("Connect the server to Tailscale and enable MagicDNS before setup.")
    gemini = getpass.getpass("Existing Gemini key for this private server: ").strip()
    if not re.fullmatch(r"[A-Za-z0-9_.-]{24,256}", gemini):
        sys.exit("Missing or invalid Gemini key.")
else:
    sys.exit("Run python3 configure.py on the private VM.")
values = {name: secrets.token_hex(32) for name in (
    "PG_ROOT_PASSWORD", "APP_DB_PASSWORD", "SESSION_SECRET", "WORKER_TOKEN", "STORAGE_ADMIN_PASSWORD")}
values.update(ROUNDS_TLS_HOST=host, EVIDENCE_ID=secrets.token_hex(9),
              EVIDENCE_KEY=secrets.token_hex(20), GEMINI_API_KEY=gemini)
with os.fdopen(os.open(target, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600), "w") as output:
    for key, value in values.items():
        output.write(f"{key}={value}\n")
print("Private workspace https://" + host)
