"""Prepare server-local environment once. Never put secrets in command arguments."""
import getpass
import ipaddress
import os
from pathlib import Path
import re
import secrets
import sys

def public_host(value):
    host = value.strip().lower()
    if re.fullmatch(r"[0-9.]+", host):
        ip = ipaddress.IPv4Address(host)
        if not ip.is_global or ip.is_multicast or ip.is_reserved:
            raise ValueError
        return str(ip)
    if (len(host) > 253 or not re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", host)
            or re.search(r"(^|\.)(localhost|internal|lan|local|invalid|neon\.tech|onrender\.com|example\.com)$", host)):
        raise ValueError
    return host


folder = Path(__file__).resolve().parent
target = folder / ".env"
if target.exists():
    sys.exit("An environment already exists. Keep the original database and evidence keys.")
if sys.argv[1:] == ["--ci"] and os.environ.get("GITHUB_ACTIONS") == "true":
    host, gemini = "rounds-ci.example.org", "unused-test-value"
elif not sys.argv[1:]:
    try:
        host = public_host(input("Public IPv4 or DNS name (no scheme, port or path): "))
    except ValueError:
        sys.exit("Enter your public IPv4 address or a DNS name pointing to this VM.")
    gemini = getpass.getpass("Existing Gemini key for this server: ").strip()
    if not re.fullmatch(r"[A-Za-z0-9_.-]{24,256}", gemini):
        sys.exit("Missing or invalid Gemini key.")
else:
    sys.exit("Run python3 configure.py on the new VM.")
values = {name: secrets.token_hex(32) for name in (
    "PG_ROOT_PASSWORD", "APP_DB_PASSWORD", "SESSION_SECRET", "WORKER_TOKEN", "STORAGE_ADMIN_PASSWORD")}
values.update(ROUNDS_TLS_HOST=host, EVIDENCE_ID=secrets.token_hex(9),
              EVIDENCE_KEY=secrets.token_hex(20), GEMINI_API_KEY=gemini)
with os.fdopen(os.open(target, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600), "w") as output:
    for key, value in values.items():
        output.write(f"{key}={value}\n")
print("Configured https://" + host + " — enable HTTPS after initialization.")
