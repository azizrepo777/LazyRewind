import { extension } from "../../api";
import { adjacent, type Revision } from "@lazy/core";
import { prepared, applied, type Operation } from "../../adapters/contracts";
import { workspace } from "../../storage";
import { snapshot, move, type Book } from "../../workspace";
import { site, type Site } from "./site";
type Intent = { label: string; expected?: Revision; move?: "undo" | "redo" };
export async function prepare(
  s: Site,
  book: Book,
  targets: Revision[],
  intent: Intent,
) {
  if (!targets.length || targets.length > 20)
    throw Error("Select between 1 and 20 fields.");
  const response = prepared.parse(
    await extension().tabs.sendMessage(s.tabId, {
      type: "prepare",
      page: s.page,
      fields: targets.map((r) => r.field),
    }),
  );
  if (response.fields.length !== targets.length)
    throw Error("Incomplete field discovery.");
  const operations: Operation[] = [];
  const info = response.fields.map((match, i) => {
    const target = targets[i]!;
    if (
      match.field.fingerprint !== target.field.fingerprint ||
      !match.live ||
      match.value === null ||
      match.match !== "exact"
    )
      throw Error("Cannot resolve " + target.field.id + " · " + match.reason);
    if (
      intent.expected &&
      (match.match !== "exact" || match.value !== intent.expected.value)
    )
      throw Error(
        "Conflict · " +
          target.field.id +
          " has changed. Review its versions instead.",
      );
    const op = { field: match.live, before: match.value, after: target.value };
    if (op.before !== op.after) operations.push(op);
    return { ...match, op, target };
  });
  if (new Set(info.map((i) => i.op.field.id)).size !== info.length)
    throw Error("Conflict · multiple versions point to one field.");
  const same = info.length === 1 && !operations.length && !intent.move;
  return {
    info,
    operations,
    intent,
    steps: same
      ? adjacent(book.rows, targets[0]!, info[0]!.op.before)
      : undefined,
    documentId: response.documentId,
    expires: Date.now() + 30000,
    generation: book.meta.generation,
  };
}
export type Preview = Awaited<ReturnType<typeof prepare>>;
export async function save(s: Site, token: string, change: (b: Book) => void) {
  const result = await workspace(s.origin, s.page, (b) => {
    if (token !== b.meta.generation)
      throw Error("History changed. Refresh history and try again.");
    change(b);
    return true;
  });
  if (!result) throw Error("Capture paused.");
  return result;
}
export async function applyPreview(s: Site, p: Preview) {
  const now = await site();
  if (now.page !== s.page || now.tabId !== s.tabId || Date.now() > p.expires)
    throw Error("Page changed or preview expired. Try again.");
  const b = await workspace(s.origin, s.page);
  if (!b || b.meta.generation !== p.generation)
    throw Error("History changed. Preview again.");
  const { intent, operations } = p;
  if (operations.length) {
    const outcome = applied.safeParse(
      await extension().tabs.sendMessage(s.tabId, {
        type: "apply",
        page: s.page,
        operations,
        documentId: p.documentId,
        expires: p.expires,
      }),
    );
    if (!outcome.success)
      throw Error("Could not verify the page response. Check the fields.");
    const result = outcome.data;
    if (
      result.status !== "verified" ||
      result.verified.length !== operations.length
    )
      throw Error(
        "Could not verify · " +
          result.status +
          " · " +
          result.rolledBack.length +
          " rolled back. Check the page.",
      );
  } else throw Error("Already current.");
  try {
    return await save(s, p.generation, (book) => {
      const m = book.meta;
      const rollback = p.info.map((i) => ({
        ...i.target,
        field: i.op.field,
        value: i.op.before,
        time: Date.now(),
      }));
      if (operations.length) snapshot(m, "Before restoration", true, rollback);
      if (intent.move) move(m, intent.move);
      else if (operations.length) {
        m.redo = [];
        m.undo = [];
      }
      for (const i of p.info) {
        const target = { ...i.target, field: i.op.field };
        m.heads = [
          target,
          ...m.heads.filter((r) => r.field.id !== target.field.id),
        ].slice(0, 100);
      }
      m.receipt =
        "Restored and verified · " +
        operations.length +
        " field" +
        (operations.length > 1 ? "s" : "") +
        " · " +
        (p.info.length - operations.length) +
        " already current.";
    });
  } catch {
    throw Error(
      "Page applied, but local history could not be updated. Check the fields and refresh.",
    );
  }
}
