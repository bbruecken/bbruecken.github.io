/** Saving what was recorded: downloads, the note dialog, and the recordings folder. */
import { el } from '../lab/dom.ts';
import { indexText } from './compact.ts';
import { appFolder, picker, played, pickFolder, rememberedFolder, rememberFolder, writeFile, type Folder } from './folder.ts';
import { connectedPad } from './menu.ts';
import type { Attempt, Recorder } from './record.ts';
import ReportWorker from './report-worker.ts?worker&inline';
import type { Done, Job } from './report-worker.ts';
import type { RideFiles } from '../net/rides.ts';
import { hash, simBuild } from './rerun.ts';

const CONTENTS = 'The files hold your controls and stick movements, the bike\'s motion and settings, ' +
  'your marks and notes, the controller\'s name, the browser version and the time. Nothing else.';
/** Short attempts are gathered until they add up to this many ticks. */
const BATCH_TICKS = 10 * 240;

const browserName = () => {
  const found = [/Edg\/(\d+)/, /OPR\/(\d+)/, /Firefox\/(\d+)/, /(?:Headless)?Chrome\/(\d+)/, /Version\/(\d+).*Safari/]
    .map((r) => r.exec(navigator.userAgent));
  const i = found.findIndex(Boolean);
  return i < 0 ? 'unknown browser' : `${['Edge', 'Opera', 'Firefox', 'Chrome', 'Safari'][i]} ${found[i]![1]}`;
};

/** Tells builds of the page apart by its one script. */
const pageBuild = () => {
  const script = document.querySelector('script[type="module"]');
  return hash(script?.getAttribute('src') || script?.textContent || '');
};

const stamp = (d: Date) => {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}_${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
};

/** One recording file and its report, named after the attempts in it. */
interface Batch { name: string; attempts: number[] }

export function createCapture(recorder: Recorder, finalCheck: () => void, say: (text: string) => void) {
  const started = stamp(new Date());
  let note = '';
    let pad: string | null = null;
  const status = el('p', { class: 'saved', role: 'status', 'data-test': 'saved' });
  const tell = (text: string) => (status.textContent = text);

  const build = { page: pageBuild(), sim: simBuild() };
  function text(only?: number[]): string {
    finalCheck();
    return recorder.text({
      saved: new Date().toISOString(), browser: browserName(), pad: (pad = connectedPad()?.id ?? pad),
      build, note,
    }, only);
  }

  // ---- Packing and reporting, in a worker -----------------------------------
  let worker: Worker | null = null;
  let jobs = 0;
  const waiting = new Map<number, (done: Done | null) => void>();
  function process(body: string): Promise<Done | null> {
    return new Promise((resolve) => {
      try {
        if (!worker) {
          worker = new ReportWorker();
          worker.onmessage = (e: MessageEvent<Done>) => {
            waiting.get(e.data.id)?.(e.data);
            waiting.delete(e.data.id);
          };
          worker.onerror = () => {
            for (const settle of waiting.values()) settle(null);
            waiting.clear();
            worker = null;
          };
        }
        const id = ++jobs;
        waiting.set(id, resolve);
        worker.postMessage({ id, text: body } satisfies Job);
      } catch {
        resolve(null);
      }
    });
  }
  /** Without a worker the recording is still saved, only the report is missing. */
  const plain = async (body: string): Promise<Done> => ({
    id: 0, report: 'This browser would not start the report. The recording is complete: run scripts/replay.mjs on it.\n',
    blob: await new Response(new Blob([body]).stream().pipeThrough(new CompressionStream('gzip'))).blob(),
  });
  const pack = async (body: string) => (await process(body)) ?? plain(body);

  // ---- Download -------------------------------------------------------------
  function download(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  async function save(): Promise<void> {
    if (recorder.attempts.length === 0) {
      tell('Nothing recorded yet: ride first.');
      say(status.textContent!);
      return;
    }
    try {
      const name = `moto-session-${stamp(new Date())}`;
      tell('Saving…');
      const { blob, report } = await pack(text());
      download(blob, `${name}.json.gz`);
      download(new Blob([report], { type: 'text/plain' }), `${name}.txt`);
      tell(`Saved ${name}.json.gz (${Math.ceil(blob.size / 1024)} kB) and its report ${name}.txt.`);
    } catch (e) {
      tell(`Could not save: ${e instanceof Error ? e.message : String(e)}`);
    }
    say(status.textContent!);
  }

  // ---- The recordings folder ------------------------------------------------
  let folder: Folder | null = null;
  let kept: Folder | null = null;
  let pending: number[] = [];
  /** Takes each file for the host, while in a room. */
  let shared: ((files: RideFiles) => void) | null = null;
  /** The first attempt the host gets: what was ridden before joining stays here. */
  let sharedFrom = 0;
  const batches: Batch[] = [];
  /** Refused by the MotoX app for now; tried again until it works. */
  const unsaved = new Set<Batch>();
  let queue = Promise.resolve();

  const choose = el('button', { type: 'button', 'data-test': 'folder', click: () => void pick() }, 'Choose the recordings folder');
  const reconnect = el('button', {
    type: 'button', class: 'go', hidden: '', 'data-test': 'reconnect', click: () => void allow(),
  });
  const folderNote = el('p', { class: 'saved', 'data-test': 'folder-note' },
    'To save every ride by itself, pick the folder named "recordings" and allow the page to edit files there.');
  const hostNote = el('p', { class: 'saved', hidden: '', 'data-test': 'host-note' }, 'The host saves every ride by itself.');
  const folderControls = played() || picker() ? el('div', { class: 'folder' }, folderNote, el('div', { class: 'row' }, reconnect, choose)) : null;

  function use(next: Folder): void {
    folder = next;
    reconnect.hidden = true;
    choose.textContent = 'Change folder';
    folderNote.textContent = `Saving each ride and its report to "${next.name}".` +
      (next.name === 'recordings' ? '' : ' (Its name is not "recordings": check this is the one you meant.)');
    // What was ridden before the folder was given goes there too.
    const held = new Set([...batches.flatMap((b) => b.attempts), ...pending]);
    pending.push(...recorder.attempts.filter((a) => a.end !== 'open' && !held.has(a.n)).map((a) => a.n));
    for (const batch of batches) write(batch);
    flush();
  }

  async function pick(): Promise<void> {
    choose.blur();
    try {
      const next = await pickFolder();
      await rememberFolder(next);
      use(next);
    } catch (e) {
      const name = (e as Error).name;
      if (name === 'SecurityError') tell('Click that button with the mouse: the browser will not open it from the controller.');
      else if (name !== 'AbortError') tell('This page may not use a folder. Use Save session instead.');
    }
  }

  async function allow(): Promise<void> {
    reconnect.blur();
    try {
      if ((await kept!.requestPermission!({ mode: 'readwrite' })) === 'granted') use(kept!);
    } catch {
      tell('The browser would not reconnect. Choose the folder again.');
    }
  }

  if (played()) {
    use(appFolder);
    folderNote.textContent = 'Every ride is saved by itself.';
    choose.hidden = true;
    // Tells the app that it is still wanted.
    setInterval(() => void fetch('/play').catch(() => {}), 60_000);
    setInterval(() => {
      // Later batches of the same name hold all that the earlier ones did.
      for (const batch of Array.from(unsaved)) {
        unsaved.delete(batch);
        if (batches.includes(batch)) write(batch);
      }
    }, 30_000);
  } else if (picker())
    void rememberedFolder().then(async (found) => {
      if (!found || folder) return;
      kept = found;
      if ((await found.queryPermission?.({ mode: 'readwrite' })) === 'granted') return use(found);
      reconnect.textContent = `Reconnect "${found.name}"`;
      reconnect.hidden = false;
    }).catch(() => {});

  // ---- Multiplayer: rides go to the host as well ----------------------------
  function share(to: typeof shared): void {
    if (to && !shared) {
      const open = recorder.attempts.find((a) => a.end === 'open');
      sharedFrom = open?.n ?? (recorder.attempts.at(-1)?.n ?? 0) + 1;
      pending = pending.filter((n) => n >= sharedFrom);
    }
    shared = to;
    // The host saves them, so there is no folder to pick.
    if (folderControls && !played()) folderControls.hidden = to !== null;
    hostNote.hidden = to === null;
  }

  /** Writes a batch's recording and report, then the index. One at a time. */
  function write(batch: Batch): void {
    const to = folder;
    const theirs = recorder.attempts.map((a) => a.n).filter((n) => n >= sharedFrom && batch.attempts.includes(n));
    const out = shared && theirs.length ? shared : null;
    if (!to && !out) return;
    const body = to ? text(batch.attempts) : '';
    const sent = out ? text(theirs) : '';
    queue = queue.then(async () => {
      if (out) {
        const { blob, report } = await pack(sent);
        out({ sitting: started, first: batch.attempts[0]!, recording: blob, report });
      }
      if (!to) return;
      const { blob, report } = await pack(body);
      await writeFile(to, `${batch.name}.json.gz`, blob);
      await writeFile(to, `${batch.name}.txt`, report);
      await writeIndex(to);
      unsaved.delete(batch);
    }).catch(() => {
      if (to === appFolder) {
        unsaved.add(batch);
        say('That ride is not saved yet: trying again soon.');
        return;
      }
      folder = null;
      tell('Automatic saving stopped: the folder could not be written. Use Save session instead.');
      say(status.textContent!);
    });
  }

  function writeIndex(to: Folder): Promise<void> {
    const files = new Map(batches.flatMap((b) => b.attempts.map((n) => [n, `${b.name}.txt`] as const)));
    return writeFile(to, 'latest.txt', indexText(recorder.attempts, recorder.marks, `${build.page}.${build.sim}`, started, files));
  }

  // A ride is safe without pausing first, and a closed tab loses little.
  let had = 0;
  setInterval(() => {
    if (!played() && !shared) return;
    const ticks = recorder.attempts.find((r) => r.end === 'open')?.ticks ?? 0;
    if (ticks > 0 && ticks !== had) flush();
    had = ticks;
  }, 30_000);

  /** Puts everything waiting, and the attempt being ridden, into a batch and writes it. */
  function flush(): void {
    if (!folder && !shared) return;
    const open = recorder.attempts.find((a) => a.end === 'open');
    const attempts = [...pending, ...(open ? [open.n] : [])];
    if (attempts.length === 0) return;
    const name = `moto-${started}_a${String(attempts[0]).padStart(3, '0')}`;
    const old = batches.findIndex((b) => b.name === name);
    const batch = { name, attempts };
    if (old < 0) batches.push(batch);
    else batches[old] = batch;
    // The open attempt stays in this batch until it ends and fills it up.
    write(batch);
  }

  function ended(attempt: Attempt): void {
    const written = batches.find((b) => b.attempts.includes(attempt.n) && !pending.includes(attempt.n) &&
      !pending.some((n) => b.attempts.includes(n)));
    // A mark made late, on an attempt already on disk.
    if (written) return write(written);
    if (!pending.includes(attempt.n)) pending.push(attempt.n);
    const all = recorder.attempts.filter((a) => pending.includes(a.n));
    const worth = all.reduce((n, a) => n + a.ticks, 0) >= BATCH_TICKS || attempt.crash !== null ||
      recorder.marks.some((m) => pending.includes(m.attempt));
    if (!worth) return;
    flush();
    pending = [];
  }
  recorder.onClose = ended;

  // ---- The dialog -----------------------------------------------------------
  const noteBox = el('textarea', { rows: '3', 'data-test': 'note', placeholder: 'Anything to add? (optional)' });
  const markList = el('div', { class: 'marks' });
  const dialog = el('div', { class: 'menu', role: 'dialog', 'aria-label': 'Save session', hidden: '', 'data-test': 'save-dialog' },
    el('div', { class: 'panel sheet' }, el('h2', {}, 'Save session'), el('p', {}, CONTENTS), noteBox, markList,
      el('div', { class: 'row' },
        el('button', {
          type: 'button', class: 'go', 'data-test': 'download',
          click: () => {
            note = noteBox.value;
            dialog.hidden = true;
            // Notes belong in the folder's reports as well.
            for (const batch of batches)
              if (recorder.marks.some((m) => m.note && batch.attempts.includes(m.attempt))) write(batch);
            void save();
          },
        }, 'Download'),
        el('button', { type: 'button', click: () => (dialog.hidden = true) }, 'Cancel'))));

  function openDialog(): void {
    noteBox.value = note;
    markList.replaceChildren(...recorder.marks.map((mark, i) => {
      const box = el('input', { type: 'text', 'data-test': `mark-note-${i}`, maxlength: '200', placeholder: 'What happened?' });
      box.value = mark.note;
      box.addEventListener('input', () => (mark.note = box.value));
      const what = `Attempt ${mark.attempt}, ${(mark.tick / 240).toFixed(1)} s, felt ${mark.kind === 'bad' ? 'wrong' : 'good'}`;
      return el('label', { class: 'field' }, el('span', {}, what), box);
    }));
    dialog.hidden = false;
    noteBox.focus();
  }

  /** One more file beside the rides, or a download without a folder. True when it went into the folder. */
  async function extra(what: string, body: string): Promise<boolean> {
    const name = `moto-${what}-${stamp(new Date())}.txt`, file = new Blob([body], { type: 'text/plain' });
    try {
      if (folder) {
        await writeFile(folder, name, file);
        return true;
      }
    } catch {
      // Then as a download.
    }
    download(file, name);
    return false;
  }

  return { started, extra, browser: browserName(), save, openDialog, dialog, status, folderControls, hostNote, flush, share, build: `${build.page}.${build.sim}` };
}
