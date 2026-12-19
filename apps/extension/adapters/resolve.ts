import { limit } from "@lazy/core";
import { type Field, type Match, type Operation } from "./contracts";
import { identify, snapshot, stillCurrent, type Snapshot } from "./native";

export function sameField(requested: Field, live: Field) {
  return (
    requested.id === live.id &&
    requested.fingerprint === live.fingerprint &&
    (!requested.kind || requested.kind === live.kind) &&
    (!requested.context || requested.context === live.context)
  );
}
export async function exact(requested: Field) {
  const current = snapshot(document.getElementById(requested.id));
  if (!current) return;
  const live = await identify(current);
  if (sameField(requested, live) && stillCurrent(current))
    return { live, current };
}
function unavailable(
  field: Field,
  reason: string,
  match: "missing" | "ambiguous" = "missing",
): Match {
  return { field, match, reason, live: null, value: null };
}
function resolved(
  field: Field,
  live: Field,
  value: string,
  match: "exact",
): Match {
  return {
    field,
    live,
    value,
    match,
    reason: "The ID, control type and fingerprint match.",
  };
}
async function candidates() {
  const list = document.querySelectorAll("input[id],textarea[id]");
  // Avoid unbounded discovery on oversized forms.
  if (list.length > 256) return;
  const found = [];
  for (const el of list) {
    const state = snapshot(el);
    if (!state || !(state.kind === "text" || state.kind === "textarea"))
      continue;
    found.push(state);
  }
  return Promise.all(
    found.map(async (state) => ({ state, field: await identify(state) })),
  );
}
export async function resolve(fields?: Field[]): Promise<Match[]> {
  if (!fields) {
    const found = await candidates();
    return (found ?? [])
      .filter((c) => stillCurrent(c.state))
      .slice(0, limit)
      .map((c) => resolved(c.field, c.field, c.state.value, "exact"));
  }
  return Promise.all(
    fields.map(async (field) => {
      const current = await exact(field);
      return current
        ? resolved(field, current.live, current.current.value, "exact")
        : unavailable(
            field,
            "No eligible field with the original ID and metadata.",
          );
    }),
  );
}

// Keep only the binding while the popup is open. No retained copy of field values.
export class Bindings {
  private entries = new Map<
    string,
    { original: Field; element: WeakRef<Element> }
  >();
  private expires = Date.now() + 60_000;
  constructor(matches: Match[]) {
    for (const { field, live } of matches) {
      if (!live) continue;
      const element = document.getElementById(live.id);
      if (element)
        this.entries.set(live.fingerprint, {
          original: field,
          element: new WeakRef(element),
        });
    }
  }
  async confirm(operations: Operation[]): Promise<Snapshot[] | undefined> {
    if (
      this.expires < Date.now() ||
      new Set(operations.map((o) => o.field.id)).size !== operations.length
    )
      return;
    const sources = [];
    for (const op of operations) {
      const entry = this.entries.get(op.field.fingerprint);
      if (!entry) return;
      sources.push(entry.original);
    }
    const fresh = await resolve(sources);
    const states: Snapshot[] = [];
    for (const [i, op] of operations.entries()) {
      const matched = fresh[i],
        entry = this.entries.get(op.field.fingerprint);
      const current = snapshot(document.getElementById(op.field.id));
      if (
        !current ||
        !entry ||
        entry.element.deref() !== current.element ||
        !matched?.live ||
        !sameField(op.field, matched.live) ||
        current.value !== op.before ||
        !current.canWrite(op.after)
      )
        return;
      states.push(current);
    }
    // Bind the final synchronous preflight to exactly the metadata that was hashed.
    const checked = await Promise.all(states.map(identify));
    if (
      !checked.every(
        (live, i) =>
          live.fingerprint === operations[i]?.field.fingerprint &&
          live.context === fresh[i]?.live?.context,
      )
    )
      return;
    return states;
  }
}
