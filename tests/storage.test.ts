import "fake-indexeddb/auto";
import Dexie from "dexie";
import { expect, it, vi } from "vitest";
import { append, digest, lifetime } from "../packages/core";
import { access, clear, expire, toggle } from "../apps/extension/storage";

it("upgrades plaintext, enforces policy and quota, expires and deletes records and keys", async () => {
  vi.stubGlobal("chrome", { storage: { local: { set: vi.fn() } } });
  const origin = "https://example.test";
  const page = await digest(origin);
  const change = {
    field: { id: "letter", fingerprint: await digest("letter") },
    value: "Synthetic text",
  };
  const legacy = new Dexie("LazyRewind");
  legacy.version(1).stores({ sites: "origin", pages: "page,origin,time" });
  await legacy.table("sites").add({ origin, enabled: true });
  const now = Date.now();
  const history = append(
    append([], change, now - lifetime - 1),
    { ...change, value: "Latest" },
    now,
  );
  await legacy.table("pages").add({ origin, page, time: now, history });
  legacy.close();
  expect(await access(origin, page)).toEqual(history.slice(0, 1));
  const inspect = new Dexie("LazyRewind");
  await inspect.open();
  const pages = inspect.table("pages"),
    keys = inspect.table("keys");
  const stored = await pages.get(page);
  expect(stored.history).toBeUndefined();
  expect(stored.payload.cipher).toBeInstanceOf(ArrayBuffer);
  expect((await keys.get(origin)).key.extractable).toBe(false);
  await expire();
  expect((await pages.get(page)).payload.iv).not.toEqual(stored.payload.iv);
  await toggle(origin, false);
  expect(await access(origin, page, change)).toBeNull();
  await toggle(origin, true);
  await toggle("https://other.test", true);
  await expect(access("https://other.test", page)).rejects.toThrow(
    "Origin mismatch",
  );
  for (let i = 1; i < 20; i++)
    await access(origin, await digest(String(i)), change);
  await expect(
    access(origin, await digest("overflow"), change),
  ).rejects.toThrow("Page limit");
  await clear(origin);
  expect(await pages.count()).toBe(0);
  expect(await keys.get(origin)).toBeUndefined();
  expect(await keys.count()).toBe(1);
  await clear();
  expect(await keys.count()).toBe(0);
  expect(await inspect.table("sites").count()).toBe(0);
  inspect.close();
  vi.unstubAllGlobals();
});
