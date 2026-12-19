import { extension } from "./api";
import Dexie, { type Table } from "dexie";
import { type Revision, type edit } from "@lazy/core";
import {
  generateKey,
  seal,
  unseal,
  wrapWorkspace,
  openWorkspace,
  type Envelope,
} from "@lazy/core/vault";
import type { z } from "zod";
type Metadata = { page: string; origin: string; time: number };
import { type Book, metadata, compact, initial, record } from "./workspace";
type StoredPage = Metadata & { payload: Envelope; extra?: Envelope };
const db = new Dexie("LazyRewind");
db.version(1).stores({ sites: "origin", pages: "page,origin,time" });
db.version(2)
  .stores({ keys: "origin" })
  .upgrade(async (tx) => {
    const legacy = tx.table<Metadata & { history: Revision[] }>("pages");
    for (const { origin, page, time, history } of await legacy.toArray()) {
      const key = await ensureKey(origin);
      const payload = await Dexie.waitFor(seal(key, origin, page, history));
      await tx.table<StoredPage>("pages").put({ origin, page, time, payload });
    }
  });
const sites: Table<
  { origin: string; enabled: boolean; days?: number },
  string
> = db.table("sites");
const pages: Table<StoredPage, string> = db.table("pages");
const keys: Table<{ origin: string; key: CryptoKey }, string> =
  db.table("keys");
async function ensureKey(origin: string) {
  const current = await keys.get(origin);
  if (current) return current.key;
  const key = await Dexie.waitFor(generateKey());
  await keys.add({ origin, key });
  return key;
}
export async function enabled(origin: string) {
  return (await sites.get(origin))?.enabled === true;
}
export async function toggle(origin: string, on: boolean) {
  await db.transaction("rw", sites, keys, async () => {
    if (on) await ensureKey(origin);
    await sites.put({ origin, enabled: on, days: await retention(origin) });
  });
  await signal();
}
async function signal() {
  await extension().storage.local.set({ policyChange: crypto.randomUUID() });
}
export async function clear(origin?: string) {
  await db.transaction("rw", sites, pages, keys, async () => {
    if (origin) {
      await sites.delete(origin);
      await pages.where({ origin }).delete();
      await keys.delete(origin);
    } else {
      await sites.clear();
      await pages.clear();
      await keys.clear();
    }
  });
  await signal();
}

async function read(row: StoredPage): Promise<Book> {
  const key = (await keys.get(row.origin))?.key;
  if (!key) throw Error("Missing encryption key");
  const rows = await Dexie.waitFor(
    unseal(key, row.origin, row.page, row.payload),
  );
  if (!row.extra) return initial(rows);
  const meta = metadata.parse(
    await Dexie.waitFor(openWorkspace(key, row.origin, row.page, row.extra)),
  );
  return { rows, meta };
}
async function write(meta: Metadata, book: Book) {
  const { origin, page, time } = meta;
  const key = await ensureKey(origin);
  book.meta.generation = crypto.randomUUID();
  const extra = await Dexie.waitFor(
    wrapWorkspace(key, origin, page, metadata.parse(book.meta)),
  );
  const payload = await Dexie.waitFor(seal(key, origin, page, book.rows));
  await pages.put({ page, origin, time, payload, extra });
}
export async function expire() {
  const results = await Promise.allSettled(
    (await pages.toCollection().primaryKeys()).map((page) =>
      db.transaction("rw", pages, keys, sites, async () => {
        const row = await pages.get(page);
        if (!row) return;
        const cutoff = Date.now() - (await retention(row.origin)) * 86400000;
        if (row.time <= cutoff) return pages.delete(page);
        const book = await read(row),
          kept = compact(book, cutoff);
        if (!kept.rows.length) await pages.delete(page);
        else if (JSON.stringify(kept) !== JSON.stringify(book))
          await write(row, kept);
      }),
    ),
  );
  if (results.some((r) => r.status === "rejected"))
    throw Error("Some pages could not be expired");
}
export async function workspace(
  origin: string,
  page: string,
  update?: (book: Book) => boolean,
) {
  return db.transaction(update ? "rw" : "r", sites, pages, keys, async () => {
    if (!(await enabled(origin))) return null;
    const row = await pages.get(page);
    if (row && row.origin !== origin) throw Error("Origin mismatch");
    const now = Date.now();
    const book = row
      ? compact(await read(row), now - (await retention(origin)) * 86400000)
      : initial();
    if (update?.(book)) {
      if (!row && (await pages.count()) >= 20)
        throw Error("Page limit reached");
      await write({ origin, page, time: now }, book);
    }
    return book;
  });
}
export async function access(
  origin: string,
  page: string,
  change?: z.infer<typeof edit>,
) {
  const b = await workspace(
    origin,
    page,
    change ? (book) => record(book, change, Date.now()) : undefined,
  );
  return b?.rows ?? null;
}
export async function approvedOrigins() {
  return (await sites.toArray()).filter((s) => s.enabled).map((s) => s.origin);
}
export async function retention(origin: string) {
  const days = (await sites.get(origin))?.days;
  return days === 1 || days === 3 ? days : 7;
}
export async function setRetention(origin: string, days: number) {
  if (![1, 3, 7].includes(days)) throw Error("Choose 1, 3 or 7 days.");
  // Discard expired records under the old policy before a longer period can revive them.
  await expire();
  if (!(await sites.update(origin, { days })))
    throw Error("Site policy no longer exists.");
  await expire();
}
export async function usage() {
  return { total: await pages.count() };
}
