import type { Chat } from "./types";

// Chats live in IndexedDB: they can hold images and Claude's raw replies,
// which would outgrow localStorage.
const NAME = "drift-ai", STORE = "chats";

let db: Promise<IDBDatabase> | undefined;
function open(): Promise<IDBDatabase> {
    return db ??= new Promise((resolve, reject) => {
        const req = indexedDB.open(NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
    const d = await open();
    return new Promise((resolve, reject) => {
        const tx = d.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req ? req.result : undefined);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
    });
}

export const allChats = async () => ((await run("readonly", s => s.getAll())) ?? []) as Chat[];
export const saveChat = (c: Chat) => run("readwrite", s => { s.put(c); });
export const deleteChat = (id: string) => run("readwrite", s => { s.delete(id); });
export const deleteAllChats = () => run("readwrite", s => { s.clear(); });
