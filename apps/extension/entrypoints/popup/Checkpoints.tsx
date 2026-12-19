import React, { useState } from "react";
import type { Book } from "../../workspace";
import type { Revision } from "@lazy/core";
export function Checkpoints({
  book,
  create,
  remove,
  inspect,
}: {
  book: Book;
  create: (name: string) => Promise<void>;
  remove: (index: number) => Promise<void>;
  inspect: (rows: Revision[], label: string) => void;
}) {
  const [name, set] = useState("");
  return (
    <>
      <h2>Checkpoints</h2>
      <p>
        Save the latest recorded state of {book.meta.heads.length} fields. Up to
        12 snapshots, including 5 automatic ones.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void create(name).then(() => set(""));
        }}
      >
        <input
          aria-label="Checkpoint name"
          maxLength={48}
          placeholder="Checkpoint name"
          value={name}
          onChange={(e) => set(e.target.value)}
        />
        <button
          className="primary"
          disabled={!name.trim() || !book.meta.heads.length}
        >
          Save checkpoint
        </button>
      </form>
      {book.meta.checkpoints.map((c, i) => (
        <div key={c.time} className="versionrow">
          <button
            className="version text-left"
            onClick={() => inspect(c.rows, c.name)}
          >
            <b>{c.name}</b>
            <br />
            <small>
              {c.auto ? "Auto" : "Saved"} · {c.rows.length} fields ·{" "}
              {new Date(c.time).toLocaleTimeString()}
            </small>
          </button>
          <button
            className="mini"
            aria-label={"Remove " + c.name}
            onClick={() => void remove(i)}
          >
            ×
          </button>
        </div>
      ))}
      {!book.meta.checkpoints.length && (
        <p>
          New snapshots will appear here. Large deletions and verified restores
          also create recovery points.
        </p>
      )}
    </>
  );
}
