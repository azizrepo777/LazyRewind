import type { Applied, Operation } from "./contracts";
import { stillCurrent, type Snapshot } from "./native";

export function stale(operations: Operation[]): Applied {
  return {
    status: "stale",
    verified: [],
    failed: operations.map((o) => o.field.id),
    rolledBack: [],
  };
}

// Preflight and writes share one synchronous turn. A short follow-up check detects
// controls that were reset asynchronously without claiming durable site state.
export async function commit(
  operations: Operation[],
  states: Snapshot[],
  valid: () => boolean,
): Promise<Applied> {
  if (
    !valid() ||
    operations.length !== states.length ||
    !states.every((s) => stillCurrent(s))
  )
    return stale(operations);
  const attempted: { state: Snapshot; op: Operation }[] = [];
  try {
    for (const [i, op] of operations.entries()) {
      const state = states[i];
      if (!state || !stillCurrent(state)) throw Error("Precondition changed");
      attempted.push({ state, op });
      state.write(op.after);
      if (!stillCurrent(state, op.after)) throw Error("Write did not verify");
    }
    await new Promise((resolve) => window.setTimeout(resolve, 40));
    if (
      !valid() ||
      !attempted.every(({ state, op }) => stillCurrent(state, op.after))
    )
      throw Error("Readback changed");
    return {
      status: "verified",
      verified: operations.map((o) => o.field.id),
      failed: [],
      rolledBack: [],
    };
  } catch {
    const rolledBack: string[] = [];
    for (const { state, op } of attempted.reverse()) {
      // Never overwrite new user/site edits that arrived during readback.
      try {
        if (stillCurrent(state, op.after)) state.write(op.before);
        if (stillCurrent(state, op.before)) rolledBack.push(op.field.id);
      } catch {
        // An unavailable control is accounted for in the partial result below.
      }
    }
    return {
      status:
        rolledBack.length === attempted.length ? "rolled-back" : "partial",
      failed: operations.map((o) => o.field.id),
      verified: [],
      rolledBack,
    };
  }
}
