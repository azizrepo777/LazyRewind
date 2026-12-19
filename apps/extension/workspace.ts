import { z } from "zod";
import {
  step,
  draft,
  revision,
  latest,
  limit,
  type Revision,
  type Step,
  type edit,
} from "@lazy/core";
export const checkpoint = z.strictObject({
  name: draft.pipe(z.string().trim().min(1).max(48)),
  time: z.number().int(),
  rows: revision.array().min(1).max(20),
  auto: z.boolean(),
});
export const metadata = z.strictObject({
  heads: revision.array().max(limit),
  undo: step.array().max(50),
  redo: step.array().max(50),
  checkpoints: checkpoint.array().max(12),
  generation: z.string().max(64),
  receipt: z.string().max(300).optional(),
});
export type Meta = z.infer<typeof metadata>;
export type Book = { rows: Revision[]; meta: Meta };
export function initial(rows: Revision[] = []): Book {
  return {
    rows,
    meta: {
      heads: latest(rows),
      undo: [],
      redo: [],
      checkpoints: [],
      generation: "",
    },
  };
}
export function compact(book: Book, cutoff: number): Book {
  const keep = (r: Revision) => r.time > cutoff;
  const rows = book.rows.filter(keep),
    m = book.meta;
  const pairs = (s: Step) =>
    keep(s.before) &&
    keep(s.after) &&
    rows.some((r) => r.sequence === s.after.sequence);
  return {
    rows,
    meta: {
      ...m,
      heads: m.heads.filter(keep),
      undo: m.undo.filter(pairs),
      redo: m.redo.filter(pairs),
      checkpoints: m.checkpoints.filter(
        (c) => c.time > cutoff && c.rows.every(keep),
      ),
    },
  };
}
export function snapshot(
  meta: Meta,
  name: string,
  auto = false,
  rows = meta.heads,
) {
  if (!rows.length || rows.length > 20) {
    if (auto) return;
    throw Error("Checkpoints need 1–20 captured fields.");
  }
  const result = checkpoint.safeParse({ name, auto, time: Date.now(), rows });
  if (!result.success) throw Error("Choose a short, non-sensitive name.");
  const all = [result.data, ...meta.checkpoints];
  meta.checkpoints = all
    .filter(
      (c, i) => !c.auto || all.slice(0, i).filter((r) => r.auto).length < 5,
    )
    .slice(0, 12);
}
export function record(
  book: Book,
  change: z.infer<typeof edit>,
  now: number,
  user = true,
) {
  const m = book.meta;
  const prev = m.heads.find(
    (r) => r.field.fingerprint === change.field.fingerprint,
  );
  if (prev?.value === change.value) return false;
  const row: Revision = {
    ...change,
    sequence: (book.rows[0]?.sequence ?? 0) + 1,
    version: 1,
    time: now,
  };
  if (user && prev) {
    if (
      prev.value.length &&
      (!row.value || prev.value.length - row.value.length >= 60)
    )
      snapshot(m, "Before text removal", true);
    const pair = { before: prev, after: row };
    m.undo = [pair, ...m.undo].slice(0, 50);
  }
  if (user) m.redo = [];
  m.heads = [row, ...m.heads.filter((r) => r.field.id !== row.field.id)].slice(
    0,
    limit,
  );
  book.rows = [row, ...book.rows].slice(0, limit);
  return true;
}
export function move(meta: Meta, mode: "undo" | "redo") {
  const dest = mode === "undo" ? "redo" : "undo";
  const op = meta[mode].shift();
  if (!op) throw Error("No reversible edit is available.");
  meta[dest] = [op, ...meta[dest]].slice(0, 50);
}
