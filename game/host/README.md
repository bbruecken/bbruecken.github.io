# MotoX on your own network

Nothing goes to the internet; the only thing fetched from it is the newest build.

## Host (copy `play/MotoX Host.app` beside a `recordings` folder, on the Desktop say)

1. Double-click **MotoX Host**. Chrome opens, already in the room. No window to keep open.
2. The top of the menu shows the address: press **Copy** and give it to the others.
3. If macOS asks whether Python may accept incoming connections: **Allow**. A downloaded app: System Settings, Privacy & Security, **Open Anyway**.
4. Under **Ride together** you pick the game, track and laps. Everyone's rides and a `summary.txt` appear in `recordings/net-<date_time>/`.
5. **Stop hosting** ends it (so do 30 minutes with nobody connected). Opening the app again only shows the page.

## Join (same Wi-Fi, not a guest network)

1. Open the address in Chrome, choose **Ride together**, type a name, press **Join** (or **Start the game** if nobody is riding). Press a button on your controller.
2. No controller or rumble there? Open your own **MotoX** app, Ride together, type the address (remembered after), **Join**.
3. A Mac may ask to let Chrome find devices on your local network: **Allow**.
4. In a race press **Ready** (controller: Options, then Cross).
5. The host saves your rides (controls, bike motion, name, controller and browser version) to improve the game. Rides under **Ride solo** too,
   when the game was opened from the host's address.

## Details

- Rides are sent every 30 s and on pause, crash and reset. Closing a tab can lose the last 30 s; a lost
  connection or a restarted host loses nothing while the tab stays open.
- Limits: 8 MB a file, 500 MB a player in a session, 2 GB for all sessions together.
- Only private network addresses are let in. `session.jsonl` holds the events; no IP addresses are written.
- Bikes bump into each other; the host can switch that off under Ride together.
- The older Terminal way still works: `npm run host-kit` makes a folder with `Host MotoX.command`.
