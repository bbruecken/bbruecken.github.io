import './same-math.ts';
import { el } from '../lab/dom.ts';
import { startRide } from './app.ts';
import { played } from './folder.ts';
import { linkAppFiles } from './install.ts';
import { findPlayer } from './player-store.ts';
import { chooseRider } from './who.ts';

const root = document.getElementById('app')!;
linkAppFiles();

/** A page from a host waits for the player's things. Never starts without them: that would look like a loss. */
async function begin(): Promise<void> {
  if (location.protocol.startsWith('http') && !played()) {
    const wait = el('p', { class: 'why', role: 'status' }, 'The server does not answer yet. Trying again…');
    while (!(await findPlayer(chooseRider(root)).then(() => true, () => false))) {
      root.append(wait);
      await new Promise((r) => setTimeout(r, 2000));
    }
    wait.remove();
  }
  startRide(root);
}
void begin();
