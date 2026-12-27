# Hosting MotoX on a server at home

The host is one Python 3 program with nothing to install. This repository is public:
the server's real name, addresses and any rides stay out of it.

```bash
mkdir -p ~/motox
python3 "game/play/MotoX Host.app/Contents/Resources/hostapp.py" ~/motox --home ~/motox --serve --idle 0 --proxy --name FULL.SERVER.NAME
```

Run it as a service with that command; it stays in the foreground and stops on SIGTERM.

- At each start it fetches the newest published game, and serves the last one if there is no internet.
  A restart is an update, and drops whoever is playing for a moment.
- `--idle 0`: never stops by itself.
- `--name`: a full name it answers to besides addresses at home, `.local` names and the computer's own name.
  May be repeated. Every other name is refused, which keeps strange web pages out.
- `--proxy`: an HTTPS proxy on the same computer passes players on from `127.0.0.1`. The last address in
  `X-Forwarded-For` is then the player's, and has to be one at home or in the tailnet. Nobody counts as sitting
  at the hosting computer, so nobody sees "Stop hosting". Without `--proxy` that header is ignored.
- Port 8000, or the next free one: the log says which. A proxy needs it fixed, so nothing else may use 8000.
- Everyone should open the one HTTPS address. Another address is another place to a browser: settings, best laps
  and progress would start afresh there.
- The proxy must be for the home network or tailnet only, never the public internet (Tailscale: Serve, not Funnel).
- Rides are saved for everyone who plays from this address, in a room or alone.
- Rides are in `~/motox/recordings`: worth backing up, and private.

## Players

What belongs to a player (rep, upgrades, bikes, looks, best laps, settings) is one file each in `players/` beside the
recordings; `host.py` keeps them, the browser only remembers an id. Resetting works while the game is on, and open pages
load themselves again:

```bash
python3 "game/play/MotoX Host.app/Contents/Resources/players.py" ~/motox list
python3 "game/play/MotoX Host.app/Contents/Resources/players.py" ~/motox reset NAME        # or: reset --everyone
```

What was there is moved to `players/before/`, never deleted.
