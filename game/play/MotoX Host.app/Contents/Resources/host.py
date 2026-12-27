#!/usr/bin/env python3
"""MotoX local-network host: serves the game page and runs the race room.

One port does it all: GET / gives the game, /ws is the WebSocket room, and
POST /ride takes a player's recorded rides (kept by rides.py). Standard library
only, Python 3.9 or newer. Only computers on the local network are let in,
nothing is ever sent to the internet, and nothing a client sends is run or used
as a path.

    python3 host.py [--port 8000] [--page motox.html] [--rides DIR] [--open]

The room is the authority on who is in it and on the race (countdown, finish
order, results), so it goes on even if any player's tab is hidden or closed.
Each computer simulates only its own bike; this program passes the positions on.
"""
import argparse
import asyncio
import base64
import hashlib
import ipaddress
import json
import os
import re
import secrets
import signal
import socket
import statistics
import struct
import subprocess
import sys
import time
import webbrowser
from urllib.parse import parse_qsl

import rides
try:
    import players
except ImportError:           # a copy of this program without that file: the browser keeps everything
    players = None

PROTOCOL = 1
GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
MAX_PLAYERS = 8
MAX_CONNECTIONS = 32          # sockets of any kind at once
MAX_TEXT = 2048               # bytes in one JSON message, fragments included
MAX_HEADER = 8192
STATE_BYTES = 40              # one RiderState, see src/net/protocol.ts
TYPE_STATE = 1                # client -> host: one state
TYPE_STATES = 2               # host -> client: several, each with its player
TICK = 1 / 30
ROSTER_EVERY = 1.0
PING_EVERY = 2.0
SILENT_LIMIT = 10.0           # no bytes for this long: the connection is gone
KEEP_GONE = 120.0             # how long a dropped player's place is kept, s
BACKLOG_DROP = 16 * 1024      # unsent bytes above which positions are skipped
BACKLOG_KILL = 512 * 1024
PORTS_TRIED = 20
VERSION = "6"                 # of this program; the app restarts an older one
STATS_EVERY = 10.0            # how often the log notes each player's line quality
SEND_HZ = 30
IDLE = 30 * 60.0              # with nobody connected for this long, it ends, s
STOP_AFTER = 6.0              # for players to send their last rides, s
UPLOADS_AT_ONCE = 4
MAX_SOLO = 64                 # pages riding alone that may send rides, the newest ones
MAX_BROKEN = 4000             # things broken on one map
MAX_BREAKS = 64               # of them in one message
LEFT_MAY_SEND = 60.0          # a player who just left may still send rides, s

PRIVATE = [ipaddress.ip_network(n) for n in
           ("127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "169.254.0.0/16",
            "100.64.0.0/10", "fd7a:115c:a1e0::/48")]      # the last two: Tailscale
NAMES = set()                 # full names this host also goes by, given with --name
NAME_PAGE = "motox.html"
# What lets a browser install the game as an app: these files beside this one, under these paths and no others.
APP_FILES = {
    "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
    "/icon-192.png": ("icon-192.png", "image/png"),
    "/icon-512.png": ("icon-512.png", "image/png"),
    "/icon-maskable.png": ("icon-maskable.png", "image/png"),
    "/apple-touch-icon.png": ("apple-touch-icon.png", "image/png"),
}


def is_private(address):
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    return any(ip in net for net in PRIVATE)


def local_name(host):
    """Whether a Host or Origin header names something on this network."""
    host = host.lower().rstrip(".")
    if host == "localhost" or host.endswith(".local") or host in NAMES or is_private(host):
        return True
    return host == socket.gethostname().lower().split(".")[0]


def forwarded(header):
    """The player's address as the proxy in front adds it, last; "" when it says nothing usable."""
    last = header.rsplit(",", 1)[-1].strip()
    try:
        return str(ipaddress.ip_address(last))
    except ValueError:
        return ""


def strip_port(value):
    return value.rsplit(":", 1)[0] if re.search(r":\d+$", value) else value


def origin_allowed(origin):
    # A page opened from a file sends "null"; a script sends nothing.
    if origin is None or origin == "null" or origin.startswith("file://"):
        return True
    match = re.match(r"^https?://([^/\s]+)$", origin)
    return bool(match) and local_name(strip_port(match.group(1)))


class Bucket:
    """Allows `rate` messages a second, with bursts up to `burst`."""

    def __init__(self, rate, burst):
        self.rate, self.burst, self.left, self.at = rate, burst, burst, time.monotonic()

    def take(self):
        now = time.monotonic()
        self.left = min(self.burst, self.left + (now - self.at) * self.rate)
        self.at = now
        if self.left < 1:
            return False
        self.left -= 1
        return True


class Closed(Exception):
    def __init__(self, code=1000, why=""):
        super().__init__(why)
        self.code, self.why = code, why


def frame(opcode, payload):
    n = len(payload)
    if n < 126:
        head = struct.pack("!BB", 0x80 | opcode, n)
    elif n < 65536:
        head = struct.pack("!BBH", 0x80 | opcode, 126, n)
    else:
        head = struct.pack("!BBQ", 0x80 | opcode, 127, n)
    return head + payload


def unmask(data, key):
    n = len(data)
    if n == 0:
        return b""
    pad = (key * (n // 4 + 1))[:n]
    return (int.from_bytes(data, "big") ^ int.from_bytes(pad, "big")).to_bytes(n, "big")


class Socket:
    """One upgraded connection: RFC 6455 framing and nothing else."""

    def __init__(self, reader, writer):
        self.reader, self.writer = reader, writer
        self.heard = time.monotonic()
        self.dead = False
        self.frames = Bucket(120, 240)

    async def read_frame(self):
        head = await self.reader.readexactly(2)
        fin, rsv, opcode = head[0] & 0x80, head[0] & 0x70, head[0] & 0x0F
        masked, n = head[1] & 0x80, head[1] & 0x7F
        if rsv or not masked:
            raise Closed(1002, "bad frame")
        if opcode >= 8 and (n > 125 or not fin):
            raise Closed(1002, "bad control frame")
        if n == 126:
            n = struct.unpack("!H", await self.reader.readexactly(2))[0]
        elif n == 127:
            n = struct.unpack("!Q", await self.reader.readexactly(8))[0]
        if n > MAX_TEXT:
            raise Closed(1009, "too big")
        key = await self.reader.readexactly(4)
        data = unmask(await self.reader.readexactly(n), key)
        self.heard = time.monotonic()
        if not self.frames.take():
            raise Closed(1008, "too many frames")
        return bool(fin), opcode, data

    async def messages(self):
        """Yields (opcode, payload) for whole messages; answers pings itself."""
        kind, parts, size, pieces = 0, [], 0, 0
        while True:
            fin, opcode, data = await self.read_frame()
            if opcode == 8:
                raise Closed(1000)
            if opcode == 9:
                self.send(10, data)
                continue
            if opcode == 10:
                yield 10, data
                continue
            if opcode in (1, 2):
                if kind:
                    raise Closed(1002, "new message inside another")
                kind = opcode
            elif opcode != 0 or not kind:
                raise Closed(1002, "bad opcode")
            parts.append(data)
            size += len(data)
            pieces += 1
            if size > MAX_TEXT or pieces > 16:
                raise Closed(1009, "too big")
            if fin:
                yield kind, b"".join(parts)
                kind, parts, size, pieces = 0, [], 0, 0

    @property
    def backlog(self):
        return self.writer.transport.get_write_buffer_size()

    def send(self, opcode, payload):
        if self.dead:
            return
        if self.backlog > BACKLOG_KILL:
            self.abort()
            return
        try:
            self.writer.write(frame(opcode, payload))
        except (OSError, RuntimeError):
            self.abort()

    def json(self, message):
        self.send(1, json.dumps(message, separators=(",", ":")).encode())

    def close(self, code=1000, why=""):
        self.send(8, struct.pack("!H", code) + why.encode()[:100])
        self.dead = True
        try:
            self.writer.close()
        except (OSError, RuntimeError):
            pass

    def abort(self):
        self.dead = True
        self.writer.transport.abort()


def number(value, low, high):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and low <= value <= high


def clean_name(value):
    if not isinstance(value, str):
        return None
    text = "".join(c for c in value if c.isprintable()).strip()
    return text[:16].strip() or None


def ident(value):
    return value if isinstance(value, str) and re.match(r"^[a-z0-9][a-z0-9-]{0,31}\Z", value) else None


def look_text(value):
    """How a bike looks, for the other pages to read (`readLook` in looks.ts); None if it cannot be that."""
    return value if isinstance(value, str) and re.match(r"^[0-9A-Za-z.]{0,80}\Z", value) else None


def page_build(page):
    """The page's name for its own version (`pageBuild` in capture.ts): FNV-1a of its script."""
    found = re.search(rb'<script type="module"([^>]*)>(.*?)</script>', page, re.S)
    if not found or b"src=" in found.group(1):
        return None
    h = 0x811C9DC5
    text = found.group(2).decode("utf-8", "replace").replace("\r\n", "\n")
    for unit in memoryview(text.encode("utf-16-le")).cast("H"):
        h = ((h ^ unit) * 0x01000193) & 0xFFFFFFFF
    return "%08x" % h


def build_id(value):
    return value if isinstance(value, str) and re.match(r"^[0-9a-f]{8}(\.[0-9a-f]{8})?\Z", value) else None


class Player:
    def __init__(self, number_, key, address):
        self.id, self.key, self.address = number_, key, address
        self.name, self.colour, self.bike = "Rider", 0x1F6F8B, "bike-gas-125"
        self.look = ""
        self.socket = None
        self.local = False         # plays on the hosting computer
        self.ready = False
        self.ping = 0
        self.gone_at = 0.0
        self.state = None          # newest state not yet passed on
        self.seen_state = 0.0
        self.distance = 0.0        # along the route, from the newest state
        self.states = Bucket(45, 90)
        self.texts = Bucket(10, 40)
        self.token = secrets.token_urlsafe(18)    # proves an upload comes from this player
        self.build = None
        self.fps = None
        self.transits = []         # ms from sending to arriving, since the last log line
        self.counted_from = 0.0

    @property
    def online(self):
        return self.socket is not None


class Room:
    """Players, the host's choices and the race. Knows nothing about sockets."""

    def __init__(self, countdown=5.0, grace=90.0, clock=time.monotonic, note=None):
        self.clock = clock
        self.note = note or (lambda what, **fields: None)
        self.departed = {}         # token -> (name, key, id, when)
        self.solo = {}             # token -> (name, key, id), riding alone
        self.began = clock()
        self.countdown, self.grace = countdown, grace
        self.players = {}
        self.next_id = 1
        self.host = 0
        self.mode, self.map, self.laps = "free", "test-track", 1
        self.bump = True           # bikes push each other
        self.phase = "lobby"       # lobby, countdown, racing, results
        self.race = 0
        self.start_at = 0.0        # ms on the room's clock
        self.ends_at = 0.0
        self.racers = []           # [{"id", "slot"}]
        self.finished = {}         # id -> ms
        self.results = []
        self.changed = True
        self.world = 1             # counts how often everything was set up again
        self.broken = {}           # thing -> [stage, direction, strength]
        self.news = []             # broken since the last relay, four numbers each
        self.mended = False

    def now(self):
        """ms since the room opened: the clock every player syncs to."""
        return (self.clock() - self.began) * 1000

    # ---- People ----------------------------------------------------------

    def join(self, message, address, is_host_machine):
        """Returns (player, replaced socket or None), or raises Closed."""
        if message.get("v") != PROTOCOL:
            raise Closed(4001, "version")
        key = message.get("key")
        if not isinstance(key, str) or not re.match(r"^[A-Za-z0-9_-]{8,64}\Z", key):
            raise Closed(1008, "bad key")
        name = clean_name(message.get("name")) or "Rider"
        player = next((p for p in self.players.values() if p.key == key), None)
        if player is None:
            # A closed and reopened browser has a new key: take back the place by name.
            player = next((p for p in self.players.values()
                           if not p.online and p.address == address and p.name.split(" #")[0] == name), None)
            if player is not None:
                player.key = key
        if player is None:
            if sum(1 for p in self.players.values() if p.online) >= MAX_PLAYERS:
                raise Closed(4002, "full")
            if len(self.players) >= MAX_PLAYERS:
                self.forget(min((p for p in self.players.values() if not p.online), key=lambda p: p.gone_at))
            player = Player(self.next_id, key, address)
            self.next_id = self.next_id % 250 + 1
            while self.next_id in self.players:
                self.next_id = self.next_id % 250 + 1
            self.players[player.id] = player
            event = "join"
        else:
            event = "return"
        old, player.socket = player.socket, None
        player.address, player.local = address, is_host_machine
        player.look = ""            # an older page has none
        self.profile(player, message)
        player.build = build_id(message.get("build"))
        player.state, player.transits, player.counted_from = None, [], self.clock()
        self.note(event, player=player.name, bike=player.bike, build=(player.build or "?").split(".")[0],
                  this_computer=is_host_machine)
        # Someone starts a game where nobody is riding: nothing is left of the last one.
        if message.get("start") is True and self.phase != "lobby" and not any(p.online for p in self.players.values()):
            self.to_lobby()
        # An empty room takes the map its first player has on screen.
        track = ident(message.get("map"))
        if track and self.phase == "lobby" and not any(p.online for p in self.players.values()):
            if track != self.map:
                self.mend()
                self.map, self.laps = track, 1
        host = self.players.get(self.host)
        # Whoever started the game leads it.
        if host is None or not (host.online or host is player):
            self.host = player.id
        self.changed = True
        return player, old

    def profile(self, player, message):
        name = clean_name(message.get("name"))
        if name:
            taken = {p.name for p in self.players.values() if p is not player}
            candidate, n = name, 2
            while candidate in taken:
                candidate, n = "%s #%d" % (name, n), n + 1
            player.name = candidate
        colour = message.get("colour")
        if isinstance(colour, int) and number(colour, 0, 0xFFFFFF):
            player.colour = colour
        bike = ident(message.get("bike"))
        if bike:
            player.bike = bike
        look = look_text(message.get("look"))
        if look is not None:
            player.look = look
        self.changed = True

    def forget(self, player):
        if self.players.pop(player.id, None) is not None:
            self.note("leave", player=player.name)
            self.departed[player.token] = (player.name, player.key, player.id, self.clock())
        self.finished.pop(player.id, None)
        self.racers = [r for r in self.racers if r["id"] != player.id]
        self.results = [r for r in self.results if r["id"] != player.id]
        self.changed = True

    def dropped(self, player):
        player.socket, player.ready, player.state = None, False, None
        player.gone_at = self.clock()
        if self.players.get(player.id) is player:
            self.note("drop", player=player.name)
        if self.host == player.id:
            self.pass_host()
        self.changed = True
        self.check_start()

    def pass_host(self):
        others = [p for p in self.players.values() if p.online]
        if others:
            self.host = min(others, key=lambda p: (not p.local, p.id)).id

    def uploader(self, token):
        """(name, key, id) of the player in the room, or just gone, who holds this token."""
        for p in self.players.values():
            if secrets.compare_digest(p.token.encode(), token.encode("latin-1", "replace")):
                return p.name, p.key, p.id
        left = self.departed.get(token)
        if left and self.clock() - left[3] < LEFT_MAY_SEND:
            return left[:3]
        return self.solo.get(token)

    def ride_alone(self, message):
        """A token to send rides with, for someone who is not in the room; None if this is no player."""
        key = message.get("key") if isinstance(message, dict) else None
        if not isinstance(key, str) or not re.match(r"^[A-Za-z0-9_-]{8,64}\Z", key):
            return None
        for token, had in list(self.solo.items()):
            if had[1] == key:
                del self.solo[token]
        while len(self.solo) >= MAX_SOLO:
            del self.solo[next(iter(self.solo))]
        token = secrets.token_urlsafe(18)
        self.solo[token] = (clean_name(message.get("name")) or "Rider", key, 0)
        self.note("solo", player=self.solo[token][0], build=(build_id(message.get("build")) or "?").split(".")[0])
        return token

    # ---- What players ask for --------------------------------------------

    def handle(self, player, message):
        kind = message.get("t")
        if kind == "profile":
            self.profile(player, message)
        elif kind == "ready":
            if self.phase in ("lobby", "results") and self.mode == "race":
                player.ready = message.get("ready") is True
                self.changed = True
                self.check_start()
        elif kind == "finish":
            self.finish(player, message)
        elif kind == "broke":
            self.broke(message)
        elif player.id != self.host:
            return
        elif kind == "setup":
            self.setup(message)
        elif kind == "start":
            if self.phase in ("lobby", "results") and self.mode == "race":
                self.start()
        elif kind == "mend":
            if self.phase in ("lobby", "results"):
                self.mend()
        elif kind == "abort":
            if self.phase != "lobby":
                self.to_lobby()

    # ---- What is broken: the same for everyone, first come first served ---

    def broke(self, message):
        things = message.get("list")
        # Broken before word came that everything stands again: too late.
        if message.get("w") != self.world or not isinstance(things, list) or len(things) % 4 or len(things) > 4 * MAX_BREAKS:
            return
        for i in range(0, len(things), 4):
            thing = things[i:i + 4]
            if not all(type(v) is int and low <= v <= high for v, low, high in zip(thing, (0, 1, 0, 0), (65535, 2, 255, 255))):
                return
            had = self.broken.get(thing[0])
            if (had and had[0] >= thing[1]) or (not had and len(self.broken) >= MAX_BROKEN):
                continue
            self.broken.pop(thing[0], None)
            self.broken[thing[0]] = thing[1:]
            self.news += thing

    def mend(self):
        self.world += 1
        self.broken, self.news, self.mended = {}, [], True

    def wreckage(self):
        """Everything that is broken, for someone who has just come in."""
        return {"t": "broken", "w": self.world, "map": self.map, "all": True,
                "list": [v for n, rest in self.broken.items() for v in [n] + rest]}

    def broken_news(self):
        """The message for everyone, or None if there is nothing new."""
        news, self.news = self.news, []
        if self.mended:
            self.mended = False
            return self.wreckage()
        return {"t": "broken", "w": self.world, "map": self.map, "all": False, "list": news} if news else None

    def setup(self, message):
        mode, track, laps = message.get("mode"), ident(message.get("map")), message.get("laps")
        if self.phase not in ("lobby", "results"):
            return
        if isinstance(message.get("bump"), bool) and message["bump"] != self.bump:
            # Only how bikes meet: nothing to start over.
            self.bump, self.changed = message["bump"], True
            self.note("bumps", on=self.bump)
        if mode not in ("free", "race") or not track or not isinstance(laps, int) or not number(laps, 1, 20):
            return
        if (mode, track, laps) != (self.mode, self.map, self.laps):
            if track != self.map:
                self.mend()
            self.mode, self.map, self.laps = mode, track, laps
            self.note("map", mode=mode, map=track, laps=laps)
            self.to_lobby()

    def to_lobby(self):
        self.phase, self.racers, self.finished, self.results = "lobby", [], {}, []
        for p in self.players.values():
            p.ready = False
        self.changed = True

    def check_start(self):
        if self.phase in ("lobby", "results") and self.mode == "race":
            online = [p for p in self.players.values() if p.online]
            if online and all(p.ready for p in online):
                self.start()

    def start(self):
        online = sorted((p for p in self.players.values() if p.online), key=lambda p: p.id)
        if not online:
            return
        self.race += 1
        self.mend()
        self.racers = [{"id": p.id, "slot": i} for i, p in enumerate(online)]
        self.finished, self.results, self.ends_at = {}, [], 0.0
        for p in self.players.values():
            p.ready, p.distance = False, 0.0
        self.phase = "countdown"
        self.start_at = self.now() + self.countdown * 1000
        self.note("start", race=self.race, mode=self.mode, map=self.map, laps=self.laps,
                  riders=[p.name for p in online])
        self.changed = True

    def finish(self, player, message):
        at = message.get("time")
        if self.phase != "racing" or message.get("race") != self.race or player.id in self.finished:
            return
        if not any(r["id"] == player.id for r in self.racers):
            return
        # The player's synced clock times the lap; it cannot be later than now.
        if not number(at, 1000, self.now() - self.start_at + 500):
            return
        self.finished[player.id] = int(at)
        self.note("finish", player=player.name, race=self.race, place=len(self.finished), time=round(at / 1000, 2))
        if not self.ends_at:
            self.ends_at = self.now() + self.grace * 1000
        self.changed = True

    # ---- Time ------------------------------------------------------------

    def tick(self):
        for p in list(self.players.values()):
            if not p.online and self.clock() - p.gone_at > KEEP_GONE:
                self.forget(p)
        now = self.now()
        if self.phase == "countdown" and now >= self.start_at:
            self.phase, self.changed = "racing", True
        if self.phase in ("countdown", "racing"):
            left = [self.players[r["id"]] for r in self.racers if r["id"] in self.players]
            riding = [p for p in left if p.id not in self.finished]
            # A dropped racer is waited for a while, unless nobody else is riding.
            waiting = [p for p in riding if p.online or self.clock() - p.gone_at < 30]
            nobody = not any(p.online for p in left)
            over = self.phase == "racing" and (not waiting or (self.ends_at and now >= self.ends_at))
            if nobody and all(self.clock() - p.gone_at > 30 for p in left):
                self.to_lobby()
            elif over:
                self.end_race()

    def end_race(self):
        order = sorted(self.finished.items(), key=lambda f: f[1])
        rows = [{"id": i, "time": t} for i, t in order]
        out = [self.players[r["id"]] for r in self.racers if r["id"] in self.players and r["id"] not in self.finished]
        rows += [{"id": p.id, "time": None} for p in sorted(out, key=lambda p: -p.distance)]
        for row in rows:
            p = self.players[row["id"]]
            row["name"], row["colour"] = p.name, p.colour
        self.results, self.phase, self.changed = rows, "results", True
        self.note("results", race=self.race, map=self.map, laps=self.laps, order=[
            {"player": r["name"], "time": None if r["time"] is None else r["time"] / 1000} for r in rows])

    def summary(self):
        """For someone who has not joined yet: is there a game, whose is it and what is it?"""
        riders = [p.name for p in sorted(self.players.values(), key=lambda p: p.id) if p.online]
        host = self.players.get(self.host)
        return {"riders": riders, "host": host.name if host and host.online else "", "mode": self.mode, "map": self.map,
                "laps": self.laps, "racing": self.phase in ("countdown", "racing")}

    def snapshot(self):
        race = None
        if self.phase != "lobby":
            race = {"n": self.race, "startAt": int(self.start_at), "endsAt": int(self.ends_at), "racers": self.racers,
                    "finished": [{"id": i, "time": t} for i, t in self.finished.items()], "results": self.results}
        return {"t": "room", "host": self.host, "phase": self.phase, "mode": self.mode, "map": self.map,
                "laps": self.laps, "bump": self.bump, "race": race,
                "players": [{"id": p.id, "name": p.name, "colour": p.colour, "bike": p.bike, "look": p.look, "ping": p.ping,
                             "ready": p.ready, "online": p.online,
                             "away": p.online and self.clock() - p.seen_state > 1.5,
                             "distance": round(p.distance, 1)}
                            for p in sorted(self.players.values(), key=lambda p: p.id)]}


class Server:
    def __init__(self, room, page, store=None, log=None, app=None, kept=None):
        # Read once: everyone gets the same game for as long as this runs.
        self.room, self.page = room, page
        self.app = app or {}
        self.kept = kept
        self.build = page_build(page)
        self.store, self.log = store, log
        self.uploads = 0
        self.keeping = asyncio.Lock()
        self.stop_at = None
        self.used_at = time.monotonic()
        self.addresses = []
        self.own = {"127.0.0.1"}
        # Behind a proxy on this computer everyone seems to be at it: then nobody counts as being so.
        self.proxied = False
        self.open = 0

    async def serve(self, reader, writer):
        peer = (writer.get_extra_info("peername") or ("",))[0]
        if not is_private(peer) or self.open >= MAX_CONNECTIONS:
            writer.transport.abort()
            return
        self.open += 1
        try:
            await self.http(reader, writer, peer)
        except (asyncio.IncompleteReadError, asyncio.TimeoutError, asyncio.LimitOverrunError, OSError, ValueError):
            pass
        finally:
            self.open -= 1
            try:
                writer.close()
            except (OSError, RuntimeError):
                pass

    async def http(self, reader, writer, peer):
        raw = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 10)
        if len(raw) > MAX_HEADER:
            return
        lines = raw.decode("latin-1").split("\r\n")
        parts = lines[0].split(" ")
        if len(parts) != 3:
            return
        method = parts[0]
        path, _, query = parts[1].partition("?")
        headers = {}
        for line in lines[1:]:
            name, colon, value = line.partition(":")
            if colon:
                headers[name.strip().lower()] = value.strip()

        async def reply(status, body=b"", kind="text/plain; charset=utf-8", extra=""):
            head = ("HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %d\r\nCache-Control: no-store\r\n"
                    "X-Content-Type-Options: nosniff\r\nConnection: close\r\n%s\r\n"
                    % (status, kind, len(body), extra))
            writer.write(head.encode() + (b"" if method == "HEAD" else body))
            await asyncio.wait_for(writer.drain(), 30)

        near = peer.startswith("127.")
        if self.proxied and near:
            peer = forwarded(headers.get("x-forwarded-for", ""))
            if peer and not is_private(peer):
                return await reply("403 Forbidden", b"Only this network may play.\n")
        # A web page elsewhere that points a name of its own here is turned away.
        if not local_name(strip_port(headers.get("host", ""))):
            return await reply("403 Forbidden", b"Use this computer's local address.\n")
        if path == "/ride":
            return await self.ride(reader, method, query, headers, reply)
        if path == "/solo":
            return await self.solo(reader, method, headers, reply)
        if path in ("/player", "/players") and self.kept is not None:
            return await self.player(reader, method, path, query, headers, reply)
        if method not in ("GET", "HEAD"):
            return await reply("405 Method Not Allowed")
        if path == "/ws":
            return await self.websocket(reader, writer, peer, headers, reply)
        if path in ("/", "/index.html"):
            return await reply("200 OK", self.page, "text/html; charset=utf-8")
        if path == "/host" and near and (not self.proxied or not peer):
            # How the app finds a host that is already running.
            return await reply("200 OK", json.dumps(
                {"app": "motox-host", "version": VERSION, "stopping": self.stop_at is not None}).encode())
        if path == "/room":
            return await reply("200 OK", json.dumps(dict(self.room.summary(), solo=self.store is not None)).encode(), "application/json")
        if path in self.app:
            return await reply("200 OK", *self.app[path])
        if path == "/favicon.ico":
            return await reply("204 No Content")
        await reply("404 Not Found", b"Not here.\n")

    async def solo(self, reader, method, headers, reply):
        """Someone riding alone on the page from here asks for a token to send rides with."""
        if not origin_allowed(headers.get("origin")):
            return await reply("403 Forbidden", b"Only pages on this network may send rides.\n")
        if method != "POST":
            return await reply("405 Method Not Allowed")
        size = headers.get("content-length", "")
        if not re.match(r"^[0-9]{1,6}\Z", size) or int(size) > MAX_TEXT:
            return await reply("413 Too Large")
        data = await asyncio.wait_for(reader.readexactly(int(size)), 10)
        try:
            token = self.room.ride_alone(json.loads(data.decode("utf-8")))
        except (UnicodeDecodeError, ValueError, RecursionError):
            token = None
        if token is None or self.store is None:
            return await reply("400 Bad Request")
        await reply("200 OK", json.dumps({"upload": token}).encode(), "application/json")

    async def player(self, reader, method, path, query, headers, reply):
        """Who plays here and what is theirs, only for the page this program serves itself."""
        origin = headers.get("origin")
        if origin is not None and origin.partition("://")[2].lower() != headers.get("host", "").lower():
            return await reply("403 Forbidden", b"Only this game's own page.\n")
        # Reading and writing files: not on the thread that relays positions, and one at a time.
        async def do(work, *what):
            async with self.keeping:
                return await asyncio.get_running_loop().run_in_executor(None, work, *what)
        try:
            if method == "GET":
                found = await do(self.kept.list) if path == "/players" else await do(
                    self.kept.read, dict(parse_qsl(query)).get("id", ""))
            elif method == "POST":
                size = headers.get("content-length", "")
                if not re.match(r"^[0-9]{1,7}\Z", size) or int(size) > players.MAX_BODY:
                    return await reply("413 Too Large")
                data = await asyncio.wait_for(reader.readexactly(int(size)), 20)
                try:
                    ask = json.loads(data.decode("utf-8"))
                except (UnicodeDecodeError, ValueError, RecursionError):
                    raise players.Refused("400 Bad Request")
                if path == "/player":
                    found = await do(self.kept.save, ask)
                else:
                    found = await do(self.kept.add, ask.get("name") if isinstance(ask, dict) else None)
            else:
                return await reply("405 Method Not Allowed")
        except players.Refused as refused:
            return await reply(refused.status)
        await reply("200 OK", json.dumps(found).encode(), "application/json")

    async def ride(self, reader, method, query, headers, reply):
        """One file of one player's rides. A player may be on their own app's page, hence CORS."""
        origin = headers.get("origin")
        if not origin_allowed(origin) or (origin and re.search(r"[^\x21-\x7e]", origin)):
            return await reply("403 Forbidden", b"Only pages on this network may send rides.\n")
        cors = "Access-Control-Allow-Origin: %s\r\nVary: Origin\r\n" % origin if origin else ""
        if method == "OPTIONS":
            return await reply("204 No Content", extra=cors + "Access-Control-Allow-Methods: POST\r\n"
                               "Access-Control-Allow-Headers: x-moto-token, content-type\r\n"
                               "Access-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 600\r\n")
        if method != "POST":
            return await reply("405 Method Not Allowed", extra=cors)
        try:
            size = int(headers.get("content-length", ""))
        except ValueError:
            size = -1
        if size < 0:
            return await reply("411 Length Required", extra=cors)
        if size > rides.MAX_GZ:
            return await reply("413 Too Large", extra=cors)
        token = headers.get("x-moto-token", "")
        who = self.room.uploader(token)
        if self.uploads >= UPLOADS_AT_ONCE:
            return await reply("503 Busy", extra=cors)
        self.uploads += 1
        try:
            data = await asyncio.wait_for(reader.readexactly(size), 60)
            if who is None or self.store is None:
                return await reply("403 Forbidden", b"Join the room first.\n", extra=cors)
            ask = dict(parse_qsl(query))
            first = ask.get("first", "")
            status = "200 OK"
            try:
                # Unpacking a big recording takes a moment: not on the thread that relays positions.
                name = await asyncio.get_running_loop().run_in_executor(
                    None, self.store.save, who[0], who[1], who[2], ask.get("sitting", ""),
                    int(first) if first.isdigit() and len(first) < 8 else 0, ask.get("kind", ""), data,
                    "solo" if token in self.room.solo else "race" if self.room.phase in ("countdown", "racing") else "free ride")
                self.log.dirty = True
                self.used_at = time.monotonic()
                if name.endswith(".gz"):
                    self.log.event("ride", player=who[0], file=name)
            except rides.Refused as refused:
                status = refused.status
                if status[:3] in ("500", "507"):
                    self.log.lost += 1
                    self.log.event("not_saved", player=who[0], why=status)
            await reply(status, extra=cors)
        finally:
            self.uploads -= 1
    async def websocket(self, reader, writer, peer, headers, reply):
        key = headers.get("sec-websocket-key", "")
        if (headers.get("upgrade", "").lower() != "websocket" or headers.get("sec-websocket-version") != "13"
                or "upgrade" not in headers.get("connection", "").lower() or not 16 <= len(key) <= 64):
            return await reply("400 Bad Request", b"This address is for the game.\n")
        if not origin_allowed(headers.get("origin")):
            return await reply("403 Forbidden", b"Only pages on this network may join.\n")
        accept = base64.b64encode(hashlib.sha1((key + GUID).encode("latin-1")).digest()).decode()
        writer.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                      "Sec-WebSocket-Accept: %s\r\n\r\n" % accept).encode())
        sock = Socket(reader, writer)
        player = None
        watch = asyncio.ensure_future(self.watch(sock))
        try:
            async for opcode, data in sock.messages():
                if sock.dead:
                    break
                if opcode == 10:
                    if player is not None and len(data) == 8:
                        sent = struct.unpack("!d", data)[0]
                        rtt = self.room.now() - sent
                        if 0 <= rtt < 60000:
                            player.ping = int(rtt)
                elif opcode == 2:
                    if player is None:
                        raise Closed(1008, "say hello first")
                    self.state(player, data)
                else:
                    player = self.text(sock, player, data, peer)
                if player is not None and player.socket is not sock:
                    break
        except Closed as closed:
            sock.close(closed.code, closed.why)
        except (asyncio.IncompleteReadError, OSError):
            pass
        finally:
            watch.cancel()
            sock.dead = True
            if player is not None and player.socket is sock:
                self.room.dropped(player)

    async def watch(self, sock):
        """Pings, and cuts a connection that has gone quiet."""
        while not sock.dead:
            sock.send(9, struct.pack("!d", self.room.now()))
            await asyncio.sleep(PING_EVERY)
            if time.monotonic() - sock.heard > SILENT_LIMIT:
                sock.abort()

    def state(self, player, data):
        if len(data) != STATE_BYTES + 1 or data[0] != TYPE_STATE:
            raise Closed(1008, "bad state")
        if not player.states.take():
            raise Closed(1008, "too fast")
        player.state = data[1:]
        player.seen_state = self.room.clock()
        if len(player.transits) < 1000:
            player.transits.append(self.room.now() - int.from_bytes(data[1:5], "little"))
        # Bytes 37..39 of the state: distance along the route, in 1/16 m, offset.
        player.distance = int.from_bytes(data[38:41], "little") / 16 - 1000

    def text(self, sock, player, data, peer):
        if player is not None and not player.texts.take():
            raise Closed(1008, "too fast")
        try:
            message = json.loads(data.decode("utf-8"))
        except (UnicodeDecodeError, ValueError, RecursionError):
            raise Closed(1007, "not JSON")
        if not isinstance(message, dict):
            raise Closed(1008, "not a message")
        kind = message.get("t")
        if kind == "sync":
            if player is None:
                raise Closed(1008, "say hello first")
            if number(message.get("c"), 0, 1e15):
                sock.json({"t": "sync", "c": message["c"], "s": self.room.now()})
        elif player is None:
            if kind != "hello":
                raise Closed(1008, "say hello first")
            player, old = self.room.join(message, peer, peer in self.own and not self.proxied)
            if old is not None:
                old.close(4003, "replaced")
            player.socket = sock
            sock.json({"t": "welcome", "v": PROTOCOL, "id": player.id, "now": self.room.now(),
                       "addresses": self.addresses, "build": self.build, "local": player.local,
                       "upload": player.token if self.store else None})
            sock.json(self.room.wreckage())
            sock.json(self.room.snapshot())
            self.room.check_start()
        elif kind == "bye":
            self.room.forget(player)
            if self.room.host == player.id:
                self.room.pass_host()
            player.socket = None
            sock.close(1000, "bye")
            self.room.check_start()
        elif kind == "stats":
            if number(message.get("fps"), 0, 1000):
                player.fps = round(message["fps"])
        elif kind == "shutdown":
            if player.local:
                self.log_event("stop", player=player.name)
                self.stop()
        else:
            self.room.handle(player, message)
        return player

    def relay(self):
        """Passes on the newest state of everyone, one message to each player."""
        fresh = [p for p in self.room.players.values() if p.online and p.state is not None]
        for to in self.room.players.values():
            if to.socket is None or to.socket.backlog > BACKLOG_DROP:
                continue
            body = b"".join(bytes((p.id,)) + p.state for p in fresh if p is not to)
            if body:
                to.socket.send(2, bytes((TYPE_STATES,)) + body)
        for p in fresh:
            p.state = None

    def log_event(self, what, **fields):
        if self.log:
            self.log.event(what, **fields)

    def stop(self):
        """Says so to everyone, and ends once they have had time to send their rides."""
        if self.stop_at is None:
            self.stop_at = time.monotonic() + STOP_AFTER
            for p in self.room.players.values():
                if p.socket is not None:
                    p.socket.json({"t": "stopping"})

    def note_lines(self):
        """Each player's connection over the last while, for the log."""
        for p in self.room.players.values():
            if not p.online:
                continue
            seconds = self.room.clock() - p.counted_from
            transits, p.transits = p.transits, []
            p.counted_from = self.room.clock()
            row = {"player": p.name, "ping": p.ping, "jitter": None, "late": None, "missing": None, "fps": p.fps}
            if transits and seconds > 1:
                middle = statistics.median(transits)
                row["jitter"] = round(sum(abs(t - middle) for t in transits) / len(transits))
                row["late"] = round(100 * sum(t > middle + 100 for t in transits) / len(transits))
                row["missing"] = round(100 * max(0.0, 1 - len(transits) / (SEND_HZ * seconds)))
            else:
                row["away"] = True      # no positions: a hidden tab
            p.fps = None
            self.log_event("net", **row)

    async def run(self, idle=IDLE):
        told = 0.0
        noted = time.monotonic()
        while self.stop_at is None or time.monotonic() < self.stop_at:
            await asyncio.sleep(TICK)
            self.room.tick()
            self.relay()
            news = self.room.broken_news()
            if news:
                # Before the room: a race begins with everything standing.
                for p in self.room.players.values():
                    if p.socket is not None:
                        p.socket.json(news)
            now = time.monotonic()
            if any(p.online for p in self.room.players.values()):
                self.used_at = now
            elif 0 < idle < now - self.used_at:
                self.log_event("stop", why="nobody connected")
                break
            if now - noted >= STATS_EVERY:
                noted = now
                self.note_lines()
                if self.log:
                    self.log.save(force=True)
            if self.room.changed or now - told >= ROSTER_EVERY:
                self.room.changed, told = False, now
                message = self.room.snapshot()
                for p in self.room.players.values():
                    if p.socket is not None:
                        p.socket.json(message)


def lan_addresses():
    """This computer's addresses on the local network, best first. Sends nothing."""
    found = []
    try:
        # Connecting a UDP socket only picks a route; no packet leaves.
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(("10.254.254.254", 9))
            found.append(probe.getsockname()[0])
    except OSError:
        pass
    for command in (["/sbin/ifconfig"], ["/usr/sbin/ifconfig"]):
        if os.path.exists(command[0]):
            try:
                text = subprocess.run(command, capture_output=True, text=True, timeout=5).stdout
                found += re.findall(r"inet (?:addr:)?(\d+\.\d+\.\d+\.\d+)", text)
            except (OSError, subprocess.SubprocessError):
                pass
            break
    try:
        found += socket.gethostbyname_ex(socket.gethostname())[2]
    except OSError:
        pass
    usable = [a for a in dict.fromkeys(found) if is_private(a) and not a.startswith("127.")]
    # A self-assigned 169.254 address is the last one worth giving out.
    return sorted(usable, key=lambda a: a.startswith(("169.254.", "100.")))


def bonjour_name():
    if sys.platform == "darwin":
        try:
            name = subprocess.run(["/usr/sbin/scutil", "--get", "LocalHostName"],
                                  capture_output=True, text=True, timeout=5).stdout.strip()
            if name:
                return name + ".local"
        except (OSError, subprocess.SubprocessError):
            pass
        return socket.gethostname().split(".")[0] + ".local"
    return None


def read_app_files(folder):
    """The install files that are there; a game without them still plays."""
    found = {}
    for path, (name, kind) in APP_FILES.items():
        try:
            with open(os.path.join(folder, name), "rb") as f:
                found[path] = (f.read(), kind)
        except OSError:
            pass
    return found


def find_page(folder):
    """motox.html next to this file, or the newest page there that is the game."""
    exact = os.path.join(folder, NAME_PAGE)
    if os.path.isfile(exact):
        return exact
    pages = []
    for name in os.listdir(folder):
        path = os.path.join(folder, name)
        if name.lower().endswith(".html") and os.path.isfile(path):
            with open(path, "rb") as f:
                if b"<title>Moto" in f.read(4096):
                    pages.append(path)
    return max(pages, key=os.path.getmtime) if pages else None


def taken(port):
    """macOS lets two programs share a port in some cases, so ask first."""
    with socket.socket() as probe:
        probe.settimeout(0.3)
        return probe.connect_ex(("127.0.0.1", port)) == 0


async def listen(server, bind, port):
    tries = [0] if port == 0 else range(port, port + PORTS_TRIED)
    for p in tries:
        if p and taken(p):
            continue
        try:
            return await asyncio.start_server(server.serve, bind, p, limit=MAX_HEADER)
        except OSError:
            continue
    raise SystemExit("No free port from %d to %d." % (port, port + PORTS_TRIED - 1))


async def amain(args, ready=None):
    path = args.page or find_page(os.path.dirname(os.path.abspath(__file__)))
    if path is None or not os.path.isfile(path):
        raise SystemExit("Cannot find the game file. Put motox.html in the same folder as host.py.")
    with open(path, "rb") as f:
        page = f.read()
    beside = os.path.abspath(args.rides or os.path.dirname(os.path.abspath(__file__)))
    home = os.path.abspath(args.home) if args.home else beside
    store = rides.Store(home, None if home == beside else beside)
    log = rides.Log(store)
    server = Server(Room(args.countdown, args.grace, note=log.event), page, store, log,
                    read_app_files(os.path.dirname(os.path.abspath(__file__))),
                    players.Players(home) if players else None)
    log.event("build", build=server.build)
    listener = await listen(server, args.bind, args.port)
    port = listener.sockets[0].getsockname()[1]
    addresses = lan_addresses() if args.bind == "0.0.0.0" else [args.bind]
    server.own.update(addresses)
    server.proxied = args.proxy
    NAMES.update(n.lower().rstrip(".") for n in args.name)
    urls = ["https://%s" % n for n in args.name] if args.proxy else []
    urls += ["http://%s:%d" % (a, port) for a in addresses]
    name = bonjour_name() if args.bind == "0.0.0.0" else None
    if name:
        urls.append("http://%s:%d" % (name.lower(), port))
    server.addresses = urls
    mine = "http://%s:%d/#join" % ("127.0.0.1" if args.bind == "0.0.0.0" else args.bind, port)
    print("MotoX host is running.  Game file: %s" % os.path.basename(path))
    print("\n  On this computer:   %s" % mine)
    if urls:
        print("  Give the others:    %s" % "\n                      ".join(urls))
    else:
        print("  No local network address found. Is Wi-Fi on?")
    print("  Rides and log:      %s" % store.folder)
    print("\nOnly this local network can reach it. Press Ctrl+C or close this window to stop.", flush=True)
    try:
        asyncio.get_running_loop().add_signal_handler(signal.SIGTERM, server.stop)
    except (NotImplementedError, RuntimeError):
        pass
    if ready:
        ready(port)
    if args.open:
        webbrowser.open(mine)
    try:
        await server.run(args.idle)
    finally:
        log.save()
        store.flush()
        listener.close()


def arguments(argv=None):
    parser = argparse.ArgumentParser(description="Host MotoX on the local network.")
    parser.add_argument("--port", type=int, default=8000, help="first port to try (0: any)")
    parser.add_argument("--page", help="the game file to serve")
    parser.add_argument("--rides", help="rides go to DIR/recordings (default: beside this program)")
    parser.add_argument("--home", help="write them here first, then copy to --rides")
    parser.add_argument("--bind", default="0.0.0.0", help="local address to listen on")
    parser.add_argument("--open", action="store_true", help="open the game in the browser")
    parser.add_argument("--countdown", type=float, default=5.0, help=argparse.SUPPRESS)
    parser.add_argument("--grace", type=float, default=90.0, help="seconds after the winner before a race ends")
    parser.add_argument("--idle", type=float, default=IDLE, help="stop after this long with nobody connected, s; 0: never")
    parser.add_argument("--name", action="append", default=[], help="a full name this host also goes by; may be repeated")
    parser.add_argument("--proxy", action="store_true",
                        help="an HTTPS proxy on this computer passes players on: take their addresses from X-Forwarded-For")
    args = parser.parse_args(argv)
    if args.bind != "0.0.0.0" and not is_private(args.bind):
        parser.error("--bind must be a local network address")
    return args


def main(argv=None):
    args = arguments(argv)
    try:
        asyncio.run(amain(args))
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
