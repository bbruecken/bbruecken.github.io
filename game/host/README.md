# Hosting MotoX on your own network

One computer hosts; everyone else on the same Wi-Fi or cable joins it. Nothing
goes to the internet, and there is nothing to install on a Mac that has the
Xcode Command Line Tools (for `python3`).

## The folder

`npm run host-kit` (in `game/`, on a computer with Node) makes `game/dist/host/`:

- `motox.html` (the game, one file)
- `host.py`
- `Host MotoX.command`
- `README.md` (this)

Copy that folder to the hosting computer; it needs no Node. To use a newer game,
replace `motox.html`. Another file name works if you change `PAGE=` near the top
of the command file.

## Host

1. Double-click **Host MotoX.command**. A Terminal window opens and the game opens
   in the browser, already in the room. Leave the window open while you play.
2. The window, and the Multiplayer panel, show the address for the others, such as
   `http://192.168.1.20:8000`.

### The two warnings to expect on a Mac

- **"cannot be opened because it is from an unidentified developer" / "Apple
  could not verify..."** (only if the files were downloaded or AirDropped): try to
  open it once, then System Settings, Privacy & Security, scroll to Security,
  **Open Anyway**. Or skip the double-click: in Terminal, `cd` to the folder and run
  `python3 host.py --open`.
- **"Do you want the application Python to accept incoming network
  connections?"**: **Allow**. If you pressed Deny: System Settings, Network,
  Firewall, Options.

If double-clicking says you lack permission to run it:
`chmod +x "Host MotoX.command"` in that folder.

## Join

Easiest: type the address into Chrome (`http://192.168.1.20:8000`, or the
`.local` one), press a button on your controller, open **Multiplayer on this
network**, pick a name and colour, **Join**.

Or open your own copy of `motox.html` and type the address into **Host address**.
This keeps "Choose the recordings folder", which pages served over plain http
do not get (there, **Save session** downloads the files instead). Use the same
version as the host's: the game only notices a change in the network format.

A joining Mac may ask to let Chrome **find devices on your local network**: Allow.
(Later: System Settings, Privacy & Security, Local Network.)

## Race

The host picks the mode, map and laps. In a race everyone presses **Ready** in the
menu (with a controller: Options, then Cross); the host can press **Start now**.
Anyone who joins mid-race rides freely until the next one. Opening the menu does
not pause anyone's world, including yours. Bikes pass through each other: there
are no collisions between riders yet.

## If it does not work

- "No answer": is the Terminal window still open? Same network, not a guest
  network (many keep computers apart)? Firewall allowed? A VPN turned off?
- The address changed: routers hand out new ones now and then. Use the one shown.
- Port 8000 busy: the host takes the next free one and shows it.

`host.py` lets in only private network addresses (10.x, 172.16-31.x, 192.168.x,
169.254.x), serves only the game file, holds 8 players and writes nothing to disk.
Options: `python3 host.py --help`.
