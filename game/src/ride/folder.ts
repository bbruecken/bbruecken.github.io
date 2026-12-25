/**
 * The folder the rider picks for automatic saving. The browser forgets the
 * permission between visits, so the handle is kept for a one-click reconnect.
 */
interface Writable { write(data: Blob | string): Promise<void>; close(): Promise<void> }
export interface Folder {
  name: string;
  getFileHandle(name: string, o: { create: boolean }): Promise<{ createWritable(): Promise<Writable> }>;
  queryPermission?(o: { mode: 'readwrite' }): Promise<string>;
  requestPermission?(o: { mode: 'readwrite' }): Promise<string>;
}
/** True on a page opened by the MotoX app, which saves files itself. */
export const played = (): boolean => document.querySelector('meta[name="moto-play"]') !== null;

/** The recordings folder beside the MotoX app: no picking, no permission. */
export const appFolder: Folder = {
  name: 'recordings',
  getFileHandle: async (name) => ({
    createWritable: async () => {
      const parts: (Blob | string)[] = [];
      return {
        write: async (data) => void parts.push(data),
        close: async () => {
          const done = await fetch(`/recordings/${name}`, { method: 'POST', headers: { 'X-Moto': '1' }, body: new Blob(parts) });
          if (!done.ok) throw new Error(`The MotoX app could not save ${name}.`);
        },
      };
    },
  }),
};

type Picker = (o: { mode: 'readwrite'; id: string }) => Promise<Folder>;

export const picker = (): Picker | undefined => (window as { showDirectoryPicker?: Picker }).showDirectoryPicker;

export async function pickFolder(): Promise<Folder> {
  return picker()!.call(window, { mode: 'readwrite', id: 'moto-recordings' });
}

export async function writeFile(folder: Folder, name: string, data: Blob | string): Promise<void> {
  const out = await (await folder.getFileHandle(name, { create: true })).createWritable();
  await out.write(data);
  await out.close();
}

/** One value in IndexedDB. Every failure means "not remembered", nothing worse. */
export function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest, base = 'moto-ride', box = 'folder'): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open(base, 1);
      open.onupgradeneeded = () => void open.result.createObjectStore(box);
      open.onerror = () => resolve(null);
      open.onsuccess = () => {
        try {
          const request = run(open.result.transaction(box, mode).objectStore(box));
          request.onsuccess = () => {
            resolve((request.result ?? null) as T | null);
            open.result.close();
          };
          request.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      };
    } catch {
      resolve(null);
    }
  });
}

export const rememberFolder = (folder: Folder) => store('readwrite', (s) => s.put(folder, 'recordings'));
export const rememberedFolder = () => store<Folder>('readonly', (s) => s.get('recordings'));
