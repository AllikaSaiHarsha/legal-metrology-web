"""One Render service. Only the Next.js port is public."""
import os
import signal
import socket
import subprocess
import sys
import time
from urllib.parse import urlsplit


def run():
    port = int(os.environ.get("PORT", "10000"))
    if not 1024 <= port <= 65535 or port == 7860:
        raise ValueError("Invalid Render port")
    shared = dict(PATH=os.environ["PATH"], HOME=os.environ["HOME"], MALLOC_ARENA_MAX="2",
                  ROUNDS_ENV="production", ROUNDS_SINGLE_CONTAINER="1",
                  ROUNDS_SERVICE_TOKEN=os.environ["ROUNDS_SERVICE_TOKEN"])
    web = {key: os.environ[key] for key in (
        "DATABASE_URL", "SUPABASE_PROJECT_REF", "RENDER_EXTERNAL_URL", "NEXTAUTH_SECRET",
        "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_BUCKET", "S3_REGION",
    )}
    web.update(shared, NODE_ENV="production", NEXT_TELEMETRY_DISABLED="1", PORT=str(port),
               NEXTAUTH_URL=web["RENDER_EXTERNAL_URL"], ROUNDS_DEMO_MODE="0",
               S3_ENDPOINT="https://" + web["SUPABASE_PROJECT_REF"] + ".storage.supabase.co/storage/v1/s3",
               ROUNDS_SETUP_DB_NAME="postgres", ROUNDS_SETUP_DB_HOST=urlsplit(web["DATABASE_URL"]).hostname or "",
               ROUNDS_VISION_ORIGIN="http://127.0.0.1:7860", ROUNDS_WORKER_WAKE="1")
    client = os.environ.get("ROUNDS_BROWSER_ORIGIN")
    if client:
        url = urlsplit(client)
        if not (url.hostname and url.hostname.endswith(".vercel.app") and client == "https://" + url.hostname):
            raise ValueError("Invalid Vercel browser origin")
        web["ROUNDS_BROWSER_ORIGIN"] = client
    vision = dict(shared, PYTHONDONTWRITEBYTECODE="1", GEMINI_API_KEY=os.environ["GEMINI_API_KEY"],
                  ROUNDS_WEB_ORIGIN=f"http://127.0.0.1:{port}", ROUNDS_EMBEDDED_WORKER="1",
                  ROUNDS_LEGACY_ANALYZE="0", ROUNDS_MAX_IMAGE_PIXELS="16000000",
                  ROUNDS_WORKER_SWEEP_SECONDS="300")
    subprocess.run(["node", "scripts/rounds-production.mjs", "check"], check=True, env=web)
    children = []
    stopping = False

    def stop(*_):
        nonlocal stopping
        stopping = True

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    try:
        children.append(subprocess.Popen([
            "node", "--max-old-space-size=160", "node_modules/next/dist/bin/next", "start",
            "--hostname", "0.0.0.0", "--port", str(port),
        ], env=web))
        # Wait for the local API before the embedded worker's startup claim.
        for _ in range(120):
            if stopping or children[0].poll() is not None:
                return 0 if stopping else 1
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=1):
                    break
            except OSError:
                time.sleep(.5)
        else:
            return 1
        children.append(subprocess.Popen([
            sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1",
            "--port", "7860", "--no-access-log", "--no-proxy-headers",
        ], cwd="/vision", env=vision))
        while not stopping and all(child.poll() is None for child in children):
            time.sleep(.5)
        return 0 if stopping else 1
    finally:
        for child in reversed(children):
            if child.poll() is None:
                child.terminate()
        for child in children:
            try:
                child.wait(timeout=8)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()


if __name__ == "__main__":
    sys.exit(run())
