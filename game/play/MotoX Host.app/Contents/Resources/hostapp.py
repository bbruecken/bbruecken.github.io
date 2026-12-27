#!/usr/bin/env python3
"""The MotoX Host app: starts the host in the background, opens its page and ends.

    hostapp.py FOLDER [--port 8000] [--home DIR] [--serve] [--source URL] [--idle S]

macOS calls an app that stays without a window "not responding", so the host runs
as a process of its own. Opening the app while it runs only shows the page. The
one thing asked of the internet is the newest build, once, when hosting starts.
"""
import argparse
import asyncio
import http.client
import json
import os
import subprocess
import sys
import time

import host
import play

KEPT = "MotoX-host.html"      # not the file the MotoX app keeps: both may run at once
STATE = "host.json"           # where the running host listens


def running(home):
    """(port, version) of the host that is running, or None. Waits for one that is stopping."""
    end = time.monotonic() + 15
    said = ask(home)
    while said and said[1].get("stopping") and time.monotonic() < end:
        time.sleep(0.2)
        said = ask(home)
    return (said[0], said[1]["version"]) if said else None


def ask(home):
    try:
        with open(os.path.join(home, STATE)) as f:
            port = int(json.load(f)["port"])
        c = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
        c.request("GET", "/host")
        said = json.loads(c.getresponse().read().decode())
        return (port, said) if said.get("app") == "motox-host" and "version" in said else None
    except (OSError, ValueError, KeyError, TypeError, AttributeError, http.client.HTTPException):
        return None


def show(port):
    url = "http://127.0.0.1:%d/#join" % port
    if subprocess.run(["open", "-a", "Google Chrome", url], capture_output=True).returncode:
        subprocess.run(["open", url])


def tell(text):
    """Something went wrong and there is no window to say it in."""
    print(text, file=sys.stderr)
    if sys.platform == "darwin":
        script = 'on run argv\ndisplay alert "MotoX Host" message (item 1 of argv)\nend run'
        subprocess.run(["/usr/bin/osascript", "-e", script, text], capture_output=True)


def fetch(home, source):
    """The page to serve: the newest, else one kept from before. Returns its path."""
    kept = os.path.join(home, KEPT)
    if play.newest(kept, source) is None:
        kept = os.path.join(home, "MotoX.html")
        if not os.path.isfile(kept):
            raise SystemExit("MotoX has not been downloaded yet, and there is no internet connection.")
    return kept


def serve(a):
    path = fetch(a.home, a.source)
    args = host.arguments(["--port", str(a.port), "--page", path, "--rides", a.folder, "--home", a.home,
                           "--idle", str(a.idle), "--bind", a.bind,
                           *(["--proxy"] if a.proxy else []), *(x for n in a.name for x in ("--name", n))])

    def ready(port):
        play.put(os.path.join(a.home, STATE), json.dumps({"port": port}).encode())
    asyncio.run(host.amain(args, ready))


def start(a):
    """A host of its own, which lives on when the app has ended."""
    os.makedirs(a.home, exist_ok=True)
    said = os.path.join(a.home, "host.log")
    with open(said, "wb") as log:
        child = subprocess.Popen(
            [sys.executable, os.path.abspath(__file__), *sys.argv[1:], "--serve"], start_new_session=True,
            stdin=subprocess.DEVNULL, stdout=log, stderr=log)
    # Fetching the newest build takes some seconds on a slow line.
    end = time.monotonic() + 30
    while time.monotonic() < end and child.poll() is None:
        found = running(a.home)
        if found:
            return found
        time.sleep(0.2)
    with open(said, errors="replace") as f:
        lines = f.read().strip().splitlines()
    tell("Hosting did not start. %s" % (lines[-1] if lines else ""))
    sys.exit(1)


def parser():
    p = argparse.ArgumentParser()
    p.add_argument("folder")
    p.add_argument("--port", type=int, default=8000)
    p.add_argument("--home", default=play.HOME)
    p.add_argument("--serve", action="store_true")
    p.add_argument("--source", default=play.SOURCE)
    p.add_argument("--idle", type=float, default=host.IDLE)
    p.add_argument("--bind", default="0.0.0.0")
    p.add_argument("--no-show", action="store_true")
    p.add_argument("--name", action="append", default=[])
    p.add_argument("--proxy", action="store_true")
    return p


def main():
    a = parser().parse_args()
    a.folder = os.path.abspath(a.folder)
    if a.serve:
        return serve(a)
    found = running(a.home)
    if found and found[1] != host.VERSION:
        # An older version of the app is still hosting: it is replaced.
        tell("An older MotoX Host is still running. Press \"Stop hosting\" on its page, then open this again.")
    elif not found:
        found = start(a)
    if not a.no_show:
        show(found[0])


if __name__ == "__main__":
    main()
