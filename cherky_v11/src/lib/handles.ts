// The files a board was opened from, on the device. A browser that can write to a chosen file hands out a "handle" to it; it is kept here (in
// the browser's own small database) so that the link between a board and its file is still there the next time the app is opened.

import type { FileHandleLike } from "./files";

type Permission = "granted" | "denied" | "prompt";

/** a file handle with the parts that not every browser has */
export interface DeviceFile extends FileHandleLike {
  queryPermission?: (d: { mode: "read" | "readwrite" }) => Promise<Permission>;
  requestPermission?: (d: { mode: "read" | "readwrite" }) => Promise<Permission>;
  move?: (name: string) => Promise<void>;
}

const DB = "cherky:files";
const STORE = "handles";

const open = (): Promise<IDBDatabase | null> =>
  new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

async function run(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<unknown> {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const r = fn(tx.objectStore(STORE));
      tx.oncomplete = () => {
        db.close();
        resolve(r.result ?? null);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

/** the board `id` is linked to this file */
export const rememberHandle = async (id: string, h: FileHandleLike): Promise<void> => {
  await run("readwrite", (s) => s.put(h, id));
};
/** the file a board is linked to (null = none, or this browser cannot remember them) */
export const recallHandle = async (id: string): Promise<DeviceFile | null> => ((await run("readonly", (s) => s.get(id))) as DeviceFile | null) ?? null;
export const forgetHandle = async (id: string): Promise<void> => {
  await run("readwrite", (s) => s.delete(id));
};

/** the file may be written to right now, without asking (a file that was opened a while ago has to be asked for again) */
export async function canWriteQuietly(h: DeviceFile): Promise<boolean> {
  try {
    return !h.queryPermission || (await h.queryPermission({ mode: "readwrite" })) === "granted";
  } catch {
    return false;
  }
}

/** the same, but asks the person when it has to (only works right after a tap or a key) */
export async function ensureWrite(h: DeviceFile): Promise<boolean> {
  if (await canWriteQuietly(h)) return true;
  try {
    return !!h.requestPermission && (await h.requestPermission({ mode: "readwrite" })) === "granted";
  } catch {
    return false;
  }
}

/** gives the file on the device its new name, where the browser lets it (the title inside the file is written separately) */
export async function renameFile(h: DeviceFile, name: string): Promise<void> {
  if (typeof h.move !== "function" || h.name === name) return;
  try {
    await h.move(name);
  } catch {
    /* this browser does not rename the files it was handed: the file keeps its name */
  }
}
