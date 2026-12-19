import React from "react";
import { RotateCcw } from "lucide-react";
import type { Preview } from "./actions";
import type { Revision } from "@lazy/core";
import { Diff } from "./Timeline";
export function Review({
  p,
  confirm,
  cancel,
  select,
}: {
  p: Preview;
  confirm: () => void;
  cancel: () => void;
  select: (r: Revision) => void;
}) {
  const { steps, intent, operations, info } = p;
  return (
    <section className="review">
      <small>UNDO PREVIEW</small>
      <h2>{intent.label}</h2>
      {info.map(({ op, reason }) => (
        <div className="change" key={op.field.id}>
          <b>{op.field.id}</b>
          <p>{reason}</p>
          <Diff before={op.before} after={op.after} />
        </div>
      ))}
      {!operations.length && <p>This version is already in the field.</p>}
      {steps?.older && (
        <button onClick={() => select(steps.older!)}>
          Preview previous edit
        </button>
      )}
      {steps?.newer && (
        <button onClick={() => select(steps.newer!)}>Preview next edit</button>
      )}
      <p>
        Only listed fields can change. The site can read them. Nothing is
        submitted by LazyRewind. Expires in 30 seconds.
      </p>
      <button
        className="primary"
        disabled={!operations.length}
        onClick={confirm}
      >
        <RotateCcw />
        {info.length > 1 ? "Restore fields" : "Restore field"}
      </button>
      <button onClick={cancel}>Cancel</button>
    </section>
  );
}
