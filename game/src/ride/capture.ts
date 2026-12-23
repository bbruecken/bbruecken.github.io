/** Saving what was recorded: downloads, the note dialog, and the optional folder. */
import { el } from '../lab/dom.ts';
import { gzip, type Attempt, type Recorder } from './record.ts';
import { hash, physicsHash } from './rerun.ts';
import { connectedPad } from './menu.ts';

interface Writable { write(data: Blob): Promise<void>; close(): Promise<void> }
interface Folder { name: string; getFileHandle(name: string, o: { create: boolean }): Promise<{ createWritable(): Promise<Writable> }> }
type Picker = (o: { mode: 'readwrite' }) => Promise<Folder>;

const CONTENTS = 'The file holds your controls and stick movements, the bike\'s motion and settings, ' +
  'your marks and notes, the controller\'s name, the browser version and the time. Nothing else.';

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

export function createCapture(recorder: Recorder, finalCheck: () => void) {
  const started = stamp(new Date());
  let note = '';
  let build: { page: string; physics: string } | null = null;
  let pad: string | null = null;
  const status = el('p', { class: 'saved', role: 'status', 'data-test': 'saved' });

  function text(only?: number): string {
    build ??= { page: pageBuild(), physics: physicsHash() };
    finalCheck();
    return recorder.text({
      saved: new Date().toISOString(), browser: browserName(), pad: (pad = connectedPad()?.id ?? pad), build, note,
    }, only);
  }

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
      status.textContent = 'Nothing recorded yet: ride first.';
      return;
    }
    try {
      const name = `moto-session-${stamp(new Date())}.json.gz`;
      const blob = await gzip(text());
      download(blob, name);
      status.textContent = `Saved ${name} (${Math.ceil(blob.size / 1024)} kB).`;
    } catch (e) {
      status.textContent = `Could not save: ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  // ---- The dialog ----------------------------------------------------------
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
            void save();
          },
        }, 'Download'),
        el('button', { type: 'button', click: () => (dialog.hidden = true) }, 'Cancel'))));

  function openDialog(): void {
    noteBox.value = note;
    const rows = recorder.marks.map((mark, i) => {
      const box = el('input', { type: 'text', 'data-test': `mark-note-${i}`, maxlength: '200', placeholder: 'What happened?' });
      box.value = mark.note;
      box.addEventListener('input', () => (mark.note = box.value));
      const what = `Attempt ${mark.attempt}, ${(mark.tick / 240).toFixed(1)} s, felt ${mark.kind === 'bad' ? 'wrong' : 'good'}`;
      return el('label', { class: 'field' }, el('span', {}, what), box);
    });
    markList.replaceChildren(...rows);
    dialog.hidden = false;
    noteBox.focus();
  }

  // ---- Automatic saving to a folder -----------------------------------------
  const picker = (window as { showDirectoryPicker?: Picker }).showDirectoryPicker;
  let folder: Folder | null = null;
  let queue = Promise.resolve();
  const folderButton = picker
    ? el('button', { type: 'button', 'data-test': 'folder', click: () => void choose() }, 'Save automatically to a folder')
    : null;

  async function choose(): Promise<void> {
    try {
      folder = await picker!.call(window, { mode: 'readwrite' });
      status.textContent = `Each attempt is now saved to "${folder.name}" as it ends.`;
    } catch (e) {
      if ((e as Error).name !== 'AbortError') status.textContent = 'This page may not use a folder. Use Save session instead.';
    }
  }

  function write(attempt: Attempt): void {
    const to = folder;
    // A reset straight after a reset is not worth a file.
    if (!to || (attempt.ticks < 240 && !recorder.marks.some((m) => m.attempt === attempt.n))) return;
    const body = text(attempt.n);
    const name = `moto-session-${started}_attempt-${String(attempt.n).padStart(3, '0')}.json.gz`;
    queue = queue.then(async () => {
      try {
        const out = await (await to.getFileHandle(name, { create: true })).createWritable();
        await out.write(await gzip(body));
        await out.close();
      } catch {
        folder = null;
        status.textContent = 'Automatic saving stopped: the folder could not be written. Use Save session instead.';
      }
    });
  }
  recorder.onClose = write;

  return {
    save,
    openDialog,
    dialog,
    status,
    folderButton,
    /** Keeps the attempt still being ridden on disk too, when the game pauses. */
    flush() {
      const open = recorder.attempts.at(-1);
      if (open?.end === 'open') write(open);
    },
  };
}
