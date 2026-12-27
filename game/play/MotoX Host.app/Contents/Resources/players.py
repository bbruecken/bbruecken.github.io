#!/usr/bin/env python3
"""Keeps each player of MotoX: rep, levels, upgrades, bikes, looks, best laps and settings.

One JSON file a player in the folder `players`. What is in them is the page's own
business: here they are only named texts. Files are read afresh every time, so this
program can also be run by hand while the game is on:

    python3 players.py FOLDER list
    python3 players.py FOLDER reset NAME        one player starts from zero
    python3 players.py FOLDER reset --everyone  all of them do
    python3 players.py FOLDER remove NAME       takes a player off the list

A reset keeps name and place in the list. What was there is moved to `players/before`,
never deleted. An open page notices at its next save, and loads itself again.
"""
import json
import os
import re
import secrets
import sys
import time

MAX_PLAYERS = 60
MAX_VALUE = 200 * 1024
MAX_KEYS = 24
MAX_BODY = MAX_VALUE * 2 + 4096
ID = re.compile(r"^[0-9a-f]{32}\Z")
KEY = re.compile(r"^moto\.[a-z0-9.]{1,40}\Z")


class Refused(Exception):
    def __init__(self, status):
        Exception.__init__(self, status)
        self.status = status


def tidy(name):
    """A name as shown: printable, no runs of spaces, at most 16 characters. "" if nothing is left."""
    if not isinstance(name, str):
        return ""
    return " ".join("".join(c if c.isprintable() else " " for c in name[:80]).split())[:16].strip()


class Players:
    def __init__(self, folder):
        self.folder = os.path.join(folder, "players")

    def path(self, player):
        if not isinstance(player, str) or not ID.match(player):
            raise Refused("404 Not Found")
        return os.path.join(self.folder, player + ".json")

    def read(self, player):
        path = self.path(player)
        try:
            with open(path, encoding="utf-8") as file:
                found = json.load(file)
        except FileNotFoundError:
            raise Refused("404 Not Found")
        # Never taken for "nobody": the page would start such a player from zero.
        except (OSError, ValueError):
            raise Refused("500 Unreadable")
        if not isinstance(found, dict) or not isinstance(found.get("data"), dict) or not isinstance(found.get("born"), str):
            raise Refused("500 Unreadable")
        return found

    def write(self, player):
        """All of it or nothing, also when the power goes."""
        path = self.path(player["id"])
        try:
            os.makedirs(self.folder, exist_ok=True)
            with open(path + ".new", "w", encoding="utf-8") as file:
                json.dump(player, file, ensure_ascii=False)
                file.flush()
                os.fsync(file.fileno())
            os.replace(path + ".new", path)
        except OSError:
            raise Refused("507 Not Saved")

    def all(self):
        try:
            names = os.listdir(self.folder)
        except OSError:
            return []
        out = []
        for name in names:
            if name.endswith(".json") and ID.match(name[:-5]):
                try:
                    out.append(self.read(name[:-5]))
                except Refused:
                    pass
        return sorted(out, key=lambda p: str(p.get("name", "")).lower())

    def list(self):
        return [{"id": p["id"], "name": p["name"]} for p in self.all()]

    def add(self, name):
        name = tidy(name)
        if not name:
            raise Refused("400 Bad Request")
        there = self.all()
        if any(p["name"].lower() == name.lower() for p in there):
            raise Refused("409 Conflict")
        if len(there) >= MAX_PLAYERS:
            raise Refused("507 Too Many")
        player = {"id": secrets.token_hex(16), "name": name, "born": secrets.token_hex(8), "data": {}}
        self.write(player)
        return player

    def save(self, ask):
        """Keeps one text. With `was` only if that is still what is kept: else the answer is what is."""
        if not isinstance(ask, dict):
            raise Refused("400 Bad Request")
        player = self.read(ask.get("id"))
        if ask.get("born") != player["born"]:
            raise Refused("410 Gone")
        key, text, was = ask.get("key"), ask.get("text"), ask.get("was")
        if not isinstance(key, str) or not KEY.match(key) or not isinstance(text, str) or len(text) > MAX_VALUE:
            raise Refused("400 Bad Request")
        data = player["data"]
        if "was" in ask and data.get(key) != was:
            return {"saved": False, "now": data.get(key)}
        if key not in data and len(data) >= MAX_KEYS:
            raise Refused("507 Too Many")
        name = tidy(ask.get("name"))
        # Two players of one name could not be told apart in the list.
        if name and name != player["name"] and not any(
                p["name"].lower() == name.lower() for p in self.all() if p["id"] != player["id"]):
            player["name"] = name
        data[key] = text
        self.write(player)
        return {"saved": True}

    def put_away(self, player):
        away = os.path.join(self.folder, "before")
        os.makedirs(away, exist_ok=True)
        stamp = time.strftime("%Y-%m-%d_%H%M%S")
        os.replace(self.path(player["id"]), os.path.join(away, "%s_%s_%s.json" % (stamp, player["id"], secrets.token_hex(2))))

    def reset(self, player):
        fresh = {"id": player["id"], "name": player["name"], "born": secrets.token_hex(8), "data": {}}
        self.put_away(player)
        self.write(fresh)


def main(args):
    if len(args) < 2 or args[1] not in ("list", "reset", "remove"):
        print(__doc__)
        return 2
    players, what = Players(args[0]), args[1]
    if what == "list":
        for p in players.all():
            print(p["name"])
        return 0
    if len(args) != 3:
        print(__doc__)
        return 2
    chosen = players.all() if args[2] == "--everyone" and what == "reset" else [
        p for p in players.all() if p["name"].lower() == args[2].lower()]
    if not chosen:
        print("Nobody of that name.")
        return 1
    for p in chosen:
        if what == "reset":
            players.reset(p)
        else:
            players.put_away(p)
        print("%s: %s" % (p["name"], "starts from zero" if what == "reset" else "taken off the list"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
