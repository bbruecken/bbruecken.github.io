#!/usr/bin/env python3
"""Serves MotoX to this computer only, gets the newest build, and saves rides.

    play.py FOLDER [--port 8137] [--home DIR] [--serve] [--source URL]

Starts itself again with --serve in the background, opens the page and ends:
macOS calls an app that stays without a window "not responding".

Listens on 127.0.0.1, so no other computer can reach it. It writes only its own
copy of the build and ride files. Rides go to its own folder first, where macOS
never interferes, and are copied to FOLDER/recordings, which is on the Desktop:
there macOS now and then refuses to replace a file, even one of its own. The one thing it asks the internet for is the
newest build. Python 3.9, standard library.
"""
import argparse
import http.client
import os
import queue
import re
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

VERSION = "3"
SOURCE = ("https://raw.githubusercontent.com/bbruecken/bbruecken.github.io/"
          "claude/adoring-albattani-l0vhyu/game/builds/MotoX.html")
RIDE = re.compile(r"/recordings/(latest\.txt|moto-[A-Za-z0-9_-]{1,80}\.(?:txt|json\.gz))")
LIST = "newest-rides.txt"     # what the page calls latest.txt; another program made that one
HOME = os.path.expanduser("~/Library/Application Support/MotoX")
MARK = b'<meta name="moto-play" content="1">'
MAX_FILE = 64 * 1024 * 1024
IDLE = 2 * 3600               # leaves by itself when no page has called for this long, s


def looks_right(page):
    return len(page) > 300_000 and page[:15].lower() == b"<!doctype html>" and page.rstrip().endswith(b"</html>")


def put(path, data):
    """All or nothing: a half-written file never takes the place of a good one."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    part = path + ".part"
    with open(part, "wb") as f:
        f.write(data)
    os.replace(part, path)


def newest(kept, source):
    """The newest build, or the one kept from last time when there is no internet."""
    try:
        got = subprocess.run(["curl", "-fsSL", "--max-time", "8", source], capture_output=True, timeout=12).stdout
        if looks_right(got):
            try:
                put(kept, got)
            except OSError:
                pass
            return got
    except (OSError, subprocess.SubprocessError):
        pass
    try:
        with open(kept, "rb") as f:
            return f.read()
    except OSError:
        return None


def copy(path, data):
    for wait in (0, 1, 3, 10):
        time.sleep(wait)
        try:
            return put(path, data)
        except OSError:
            pass


def make_server(folder, port, source, home):
    kept = os.path.join(home, "MotoX.html")
    copies = queue.Queue()

    def copier():
        while True:
            copy(*copies.get())
    threading.Thread(target=copier, daemon=True).start()

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        timeout = 60

        def log_message(self, *_):
            pass

        def answer(self, status, body=b"", kind="text/plain; charset=utf-8"):
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            # One answer for each connection, and the browser is told so.
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(body)

        def refused(self):
            # Another website must not reach this through the browser.
            here = self.server.server_address[1]
            if self.headers.get("Host") not in ("127.0.0.1:%d" % here, "localhost:%d" % here):
                self.answer(403)
                return True
            self.server.seen = time.monotonic()
            return False

        def do_GET(self):
            if self.refused():
                return
            if self.path == "/play":
                return self.answer(200, VERSION.encode())
            if self.path.split("?")[0] != "/":
                return self.answer(404)
            page = newest(kept, source)
            if page is None:
                return self.answer(503, b"MotoX has not been downloaded yet, and there is no internet connection. "
                                        b"Connect, then reload this page.")
            self.answer(200, page.replace(b"<head>", b"<head>" + MARK, 1), "text/html; charset=utf-8")

        def do_POST(self):
            if self.refused():
                return
            if self.headers.get("X-Moto") != "1":
                return self.answer(403)
            if self.path == "/quit":
                self.answer(200)
                threading.Thread(target=self.server.shutdown, daemon=True).start()
                return
            ride = RIDE.fullmatch(self.path)
            try:
                size = int(self.headers.get("Content-Length", ""))
            except ValueError:
                size = -1
            if not ride or not 0 <= size <= MAX_FILE:
                return self.answer(400)
            data = self.rfile.read(size)
            if len(data) != size:
                return
            try:
                name = LIST if ride[1] == "latest.txt" else ride[1]
                put(os.path.join(home, "recordings", name), data)
                copies.put((os.path.join(folder, "recordings", name), data))
            except OSError as e:
                return self.answer(500, str(e.strerror).encode())
            self.answer(200)

    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.daemon_threads = True
    server.seen = time.monotonic()
    return server


def ask(port, method, path):
    try:
        c = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
        c.request(method, path, headers={"X-Moto": "1"})
        return c.getresponse().read().decode("utf-8", "replace")
    except (OSError, http.client.HTTPException):
        return None


def show(port):
    url = "http://localhost:%d/" % port
    if subprocess.run(["open", "-a", "Google Chrome", url], capture_output=True).returncode:
        subprocess.run(["open", url])


def serve(a):
    server = None
    for _ in range(20):
        try:
            server = make_server(os.path.abspath(a.folder), a.port, a.source, a.home)
            break
        except OSError:
            time.sleep(0.25)
    if server is None:
        sys.exit("Port %d is in use by another program." % a.port)

    def leave():
        while time.monotonic() - server.seen < IDLE:
            time.sleep(60)
        server.shutdown()
    threading.Thread(target=leave, daemon=True).start()
    server.serve_forever()


def main():
    p = argparse.ArgumentParser()
    p.add_argument("folder")
    p.add_argument("--port", type=int, default=8137)
    p.add_argument("--home", default=HOME)
    p.add_argument("--serve", action="store_true")
    p.add_argument("--source", default=SOURCE)
    a = p.parse_args()
    if a.serve:
        return serve(a)
    running = ask(a.port, "GET", "/play")
    if running != VERSION:
        if running is not None:
            ask(a.port, "POST", "/quit")
        # A session of its own, or it would be ended together with the app.
        subprocess.Popen(
            [sys.executable, os.path.abspath(__file__), *sys.argv[1:], "--serve"], start_new_session=True,
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(60):
            if ask(a.port, "GET", "/play") == VERSION:
                break
            time.sleep(0.1)
    show(a.port)


if __name__ == "__main__":
    main()
