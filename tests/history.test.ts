import { it, expect } from "vitest";
import {
  record,
  initial,
  snapshot,
  move,
  compact,
  metadata,
} from "../apps/extension/workspace";
import {
  generateKey,
  openWorkspace,
  wrapWorkspace,
  unseal,
} from "../packages/core/vault";
const field = { id: "letter", fingerprint: "a".repeat(64) };
it("takes a bounded snapshot before a substantial removal", () => {
  const book = initial();
  record(book, { field, value: "A draft" }, 10);
  record(book, { field, value: "" }, 20);
  expect(book.meta.checkpoints[0]?.rows[0]?.value).toBe("A draft");
  for (let i = 0; i < 15; i++) snapshot(book.meta, "Milestone " + i, true);
  expect(book.meta.checkpoints.length).toBe(5);
  for (let i = 0; i < 20; i++) snapshot(book.meta, "Manual " + i);
  expect(book.meta.checkpoints.length).toBe(12);
  expect(() => snapshot(book.meta, "4111111111111111")).toThrow();
});
it("preserves working state when duplicate input arrives and invalidates redo on new edits", () => {
  const b = initial();
  for (const [i, value] of ["A", "B", "C"].entries())
    record(b, { field, value }, i + 1);
  move(b.meta, "undo");
  b.meta.heads = [b.meta.redo[0]!.before];
  expect(record(b, { field, value: "B" }, 4)).toBe(false);
  expect(b.meta.redo[0]?.after.value).toBe("C");
  expect(record(b, { field, value: "D" }, 5)).toBe(true);
  expect(b.meta.redo).toHaveLength(0);
  expect(b.meta.undo[0]?.before.value).toBe("B");
  expect(() => move(b.meta, "redo")).toThrow();
});
it("expires dependent undo records and snapshots with their source data", () => {
  const b = initial();
  record(b, { field, value: "past" }, 1);
  snapshot(b.meta, "Saved");
  record(b, { field, value: "new" }, 10);
  const live = compact(b, 5);
  expect(live.meta.undo).toHaveLength(0);
  expect(live.meta.checkpoints).toHaveLength(0);
  expect(live.rows.map((r) => r.value)).toEqual(["new"]);
});
it("binds checkpoint encryption to the origin, URL and payload type", async () => {
  const b = initial();
  record(b, { field, value: "Revision" }, 1);
  snapshot(b.meta, "Saved");
  const key = await generateKey();
  const blob = await wrapWorkspace(key, "a", "b", b.meta);
  expect(metadata.parse(await openWorkspace(key, "a", "b", blob))).toEqual(
    b.meta,
  );
  await expect(openWorkspace(key, "a", "other", blob)).rejects.toThrow();
  await expect(openWorkspace(key, "other", "b", blob)).rejects.toThrow();
  await expect(unseal(key, "a", "b", blob)).rejects.toThrow();
});
it("bounds history and reversible edits over a long editing session", () => {
  const b = initial();
  for (let i = 1; i <= 5000; i++) record(b, { field, value: "draft " + i }, i);
  expect(b.rows[0]?.sequence).toBe(5000);
  expect(b.rows).toHaveLength(100);
  expect(b.meta.undo).toHaveLength(50);
  for (let i = 0; i < 50; i++) move(b.meta, "undo");
  expect(b.meta.redo).toHaveLength(50);
  for (let i = 0; i < 50; i++) move(b.meta, "redo");
  expect(b.meta.undo[0]?.after.value).toBe("draft 5000");
});
