#!/usr/bin/env python3
"""What the host keeps of a session: every player's rides, an index of them, a
log of what happened and a short summary. Python 3.9, standard library.

Everything is written to `home` first, where macOS never interferes, and then
copied to `copies` (beside the app, on the Desktop). Nothing a player sends is
ever used as a path: names are cleaned, numbers are numbers.
"""
import json
import math
import os
import queue
import re
import threading
import time
import zlib

MAX_GZ = 8 * 1024 * 1024          # one recording as sent
MAX_UNPACKED = 64 * 1024 * 1024   # and unpacked
MAX_TXT = 1024 * 1024             # one report
MAX_PLAYER = 500 * 1024 * 1024    # one player's files in one session
MAX_TOTAL = 2 * 1024 * 1024 * 1024  # all hosted sessions together
MAX_ENTRIES = 2000                # attempts listed in the index
MODES = {1.0: "Training wheels", 0.25: "Pro", 0.5: "Weekend rider"}
SITTING = re.compile(r"^[0-9_-]{8,24}\Z")


class Refused(Exception):
    def __init__(self, status):
        super().__init__(status)
        self.status = status


def put(path, data):
    """All or nothing: a half-written file never takes the place of a good one."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".part", "wb") as f:
        f.write(data)
    os.replace(path + ".part", path)


def file_name(name, number):
    """A player's name as part of a file name: letters, digits, - and _ only."""
    clean = re.sub(r"[^A-Za-z0-9_]+", "-", name).strip("-")[:16]
    return clean or "rider%d" % number


def word(value, fallback="?"):
    """A short plain word out of a file, for the index."""
    if not isinstance(value, str):
        return fallback
    return re.sub(r"[^A-Za-z0-9 _.-]+", "", value)[:40] or fallback


def finite(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def unpack(data):
    """The attempts of a recording, or Refused if it is not one of ours."""
    try:
        d = zlib.decompressobj(31)
        text = d.decompress(data, MAX_UNPACKED)
        if d.unconsumed_tail or not d.eof or d.unused_data:
            raise Refused("413 Too Large" if d.unconsumed_tail else "400 Bad Request")
        session = json.loads(text.decode("utf-8"))
        if session["format"] != "moto-session" or not isinstance(session["version"], int):
            raise Refused("400 Bad Request")
        attempts = session["attempts"]
        if not isinstance(attempts, list) or not 0 < len(attempts) <= 1000:
            raise Refused("400 Bad Request")
        return [summary(a) for a in attempts]
    except (zlib.error, UnicodeDecodeError, ValueError, KeyError, TypeError, RecursionError,
            AttributeError, OverflowError):
        raise Refused("400 Bad Request")


def summary(a):
    n, ticks = a["n"], a["ticks"]
    if not isinstance(n, int) or not 0 < n < 10 ** 6 or not finite(ticks):
        raise ValueError("attempt")
    config = a.get("config") or {}
    assist = config.get("assist")
    mode = MODES.get(assist, "assist %d%%" % round(assist * 100)) if finite(assist) and 0 <= assist <= 1 else "?"
    crash = a.get("crash")
    if crash:
        result = "crash %s at %.1fs" % (word(crash.get("reason"), "down"), float(crash.get("tick", 0)) / 240)
    else:
        result = "%s %.1fs" % ("riding" if a.get("end") == "open" else "ok", ticks / 240)
    fps = None
    interval = (a.get("perf") or {}).get("interval")
    if isinstance(interval, list) and len(interval) <= 500 and all(finite(v) and v >= 0 for v in interval):
        frames = sum(interval)
        if frames:
            fps = round(1000 / (sum(v * (i + 0.5) * 0.25 for i, v in enumerate(interval)) / frames))
    return {"n": n, "bike": word(config.get("bike")).replace("bike-", ""), "mode": mode,
            "map": word((a.get("ground") or {}).get("id")), "crash": bool(crash), "result": result, "fps": fps}


def check_report(data):
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        raise Refused("400 Bad Request")
    if not text.startswith(("RIDE REPORT ", "This browser would not start the report.")) \
            or re.search(r"[\x00-\x08\x0b-\x1f\x7f]", text):
        raise Refused("400 Bad Request")


def size_of(folder):
    total = 0
    try:
        for top in os.listdir(folder):
            if top.startswith("net-"):
                for path, _, names in os.walk(os.path.join(folder, top)):
                    total += sum(os.path.getsize(os.path.join(path, n)) for n in names)
    except OSError:
        pass
    return total


class Store:
    """One session's folder, recordings/net-<date_time>."""

    def __init__(self, home, copies=None, stamp=None, max_player=MAX_PLAYER, max_total=MAX_TOTAL):
        root = os.path.join(home, "recordings")
        stamp = stamp or time.strftime("%Y-%m-%d_%H%M%S")
        self.name, n = "net-" + stamp, 2
        while os.path.exists(os.path.join(root, self.name)):
            self.name, n = "net-%s-%d" % (stamp, n), n + 1
        self.folder = os.path.join(root, self.name)
        self.copy_to = os.path.join(copies, "recordings", self.name) if copies else None
        self.max_player, self.max_total = max_player, max_total
        self.total = size_of(root)
        self.used = {}        # player key -> bytes
        self.sizes = {}       # file name -> bytes
        self.bases = {}       # (player key, sitting, first attempt) -> file name without ending
        self.entries = {}     # (base, attempt) -> index line's parts
        self.lock = threading.Lock()
        self.pending = queue.Queue()
        self.waiting = set()
        self.log_lines = []
        if self.copy_to:
            threading.Thread(target=self.copier, daemon=True).start()

    # ---- Files -----------------------------------------------------------

    def write(self, name, data):
        """Raises OSError when the disk will not have it."""
        put(os.path.join(self.folder, name), data)
        if self.copy_to and name not in self.waiting:
            self.waiting.add(name)
            self.pending.put(name)

    def copier(self):
        while True:
            name = self.pending.get()
            self.waiting.discard(name)
            for wait in (0, 1, 3):
                time.sleep(wait)
                try:
                    with open(os.path.join(self.folder, name), "rb") as f:
                        put(os.path.join(self.copy_to, name), f.read())
                    break
                except OSError:
                    pass
            self.pending.task_done()

    def flush(self, seconds=5.0):
        """Waits a little for the copies beside the app."""
        end = time.monotonic() + seconds
        while self.pending.unfinished_tasks and time.monotonic() < end:
            time.sleep(0.05)

    # ---- Rides -----------------------------------------------------------

    def save(self, player, key, number, sitting, first, kind, data, room_mode):
        """One file from one player: the recording ("gz") or its report ("txt")."""
        if kind not in ("gz", "txt") or not SITTING.match(sitting) or not 0 < first < 10 ** 6:
            raise Refused("400 Bad Request")
        if len(data) > (MAX_GZ if kind == "gz" else MAX_TXT):
            raise Refused("413 Too Large")
        attempts = unpack(data) if kind == "gz" else check_report(data)
        with self.lock:
            base = self.base(player, key, number, sitting, first)
            name = base + (".json.gz" if kind == "gz" else ".txt")
            grown = len(data) - self.sizes.get(name, 0)
            if self.used.get(key, 0) + grown > self.max_player or self.total + grown > self.max_total:
                raise Refused("507 Insufficient Storage")
            try:
                self.write(name, data)
                self.sizes[name] = len(data)
                self.used[key] = self.used.get(key, 0) + grown
                self.total += grown
                if attempts:
                    now = time.time()
                    for a in attempts:
                        self.entries.pop((base, a["n"]), None)
                        self.entries[(base, a["n"])] = dict(a, player=player, at=now, file=base, race=room_mode)
                    self.write("index.txt", self.index().encode())
            except OSError:
                raise Refused("500 Disk")
        return name

    def base(self, player, key, number, sitting, first):
        found = self.bases.get((key, sitting, first))
        if found:
            return found
        taken = {b.lower() for b in self.bases.values()}
        base, n = "%s-a%03d" % (file_name(player, number), first), 2
        while base.lower() in taken:
            base, n = "%s-a%03d-%d" % (file_name(player, number), first, n), n + 1
        self.bases[(key, sitting, first)] = base
        return base

    def index(self):
        lines = []
        for entry in reversed(list(self.entries.values())[-MAX_ENTRIES:]):
            lines.append(" | ".join([
                time.strftime("%H:%M:%S", time.localtime(entry["at"])), entry["player"], "a%d" % entry["n"],
                entry["bike"], entry["mode"], entry["map"], entry["race"], entry["result"],
                "%s fps" % entry["fps"] if entry["fps"] else "fps ?", entry["file"] + ".txt"]))
        return "Rides of all players, newest first\ntime | player | attempt | bike | ride mode | map | room " \
               "| result | fps | report\n" + "\n".join(lines) + "\n"

    def rides_of(self, player):
        mine = [e for e in list(self.entries.values()) if e["player"] == player]
        return len(mine), sum(e["crash"] for e in mine)


class Log:
    """session.jsonl, one event a line, and summary.txt, rewritten as it goes."""

    def __init__(self, store):
        self.store = store
        self.lines = []
        self.players = {}     # name -> totals
        self.races = []
        self.build = "?"
        self.where = ""
        self.started = time.time()
        self.dirty = False
        self.lost = 0

    def player(self, name):
        return self.players.setdefault(name, {
            "bike": "?", "build": "?", "drops": 0, "ping": [], "jitter": [], "late": [], "missing": [],
            "fps": [], "joined": time.time(), "left": None})

    def event(self, what, **fields):
        row = dict(at=time.strftime("%H:%M:%S"), event=what, **fields)
        self.lines.append(json.dumps(row, separators=(",", ":")))
        # A very long session keeps its newest part.
        if len(self.lines) > 20000:
            del self.lines[:2000]
        self.dirty = True
        name = fields.get("player")
        if what == "build":
            self.build = fields.get("build") or "?"
        elif what in ("map", "start"):
            self.where = "%s on %s" % (fields.get("mode", ""), fields.get("map", ""))
        elif what == "results":
            self.races.append(fields)
            del self.races[:-20]
        if name is None:
            return
        p = self.player(name)
        if what in ("join", "return"):
            p.update(bike=fields.get("bike", p["bike"]), build=fields.get("build") or p["build"], left=None)
        elif what == "solo":
            p["build"] = fields.get("build") or p["build"]
        elif what == "drop":
            p["drops"] += 1
            p["left"] = time.time()
        elif what == "leave":
            p["left"] = time.time()
        elif what == "net":
            for key in ("ping", "jitter", "late", "missing", "fps"):
                if fields.get(key) is not None:
                    p[key].append(fields[key])
                    del p[key][:-2000]

    def summary(self):
        mean = lambda values: "%.0f" % (sum(values) / len(values)) if values else "?"
        out = ["MotoX hosted session %s, %d min, build %s" % (
            time.strftime("%Y-%m-%d %H:%M", time.localtime(self.started)),
            (time.time() - self.started) // 60, self.build), "Now: %s" % (self.where or "free ride"), "",
            "player | bike | build | drops | ping ms | jitter ms | late % | missing % | fps mean (worst 10 s) "
            "| rides (crashes)"]
        for name, p in self.players.items():
            rides, crashes = self.store.rides_of(name)
            out.append(" | ".join([
                name + (" (gone)" if p["left"] else ""), p["bike"].replace("bike-", ""),
                "same" if p["build"] == self.build != "?" else p["build"], str(p["drops"]), mean(p["ping"]),
                mean(p["jitter"]), mean(p["late"]), mean(p["missing"]),
                "%s (%s)" % (mean(p["fps"]), "%.0f" % min(p["fps"]) if p["fps"] else "?"),
                "%d (%d)" % (rides, crashes)]))
        out += ["", "Races: %d" % len(self.races)]
        for race in self.races:
            out.append("%s, %s laps: %s" % (race.get("map"), race.get("laps"), ", ".join(
                "%d. %s %s" % (i + 1, r["player"], "did not finish" if r["time"] is None else "%.1fs" % r["time"])
                for i, r in enumerate(race.get("order", [])))))
        if self.lost:
            out += ["", "%d uploads or writes failed (disk full?)." % self.lost]
        return "\n".join(out) + "\n"

    def save(self, force=False):
        """A full disk must not stop anything: the next save tries again."""
        if not (self.dirty or force) or not self.players:
            return
        try:
            with self.store.lock:
                self.store.write("session.jsonl", ("\n".join(self.lines) + "\n").encode())
                self.store.write("summary.txt", self.summary().encode())
            self.dirty = False
        except OSError:
            self.lost += 1
