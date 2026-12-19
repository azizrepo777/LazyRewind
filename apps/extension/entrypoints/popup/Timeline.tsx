import React, { useState } from "react";
import { History } from "lucide-react";
import { difference, type Revision } from "@lazy/core";
export function Timeline({
  rows,
  select,
  refresh,
}: {
  rows: Revision[];
  select: (r: Revision) => void;
  refresh: () => void;
}) {
  const [query, setQuery] = useState("");
  const filtered = rows.filter((r) =>
    [r.field.id, r.value, new Date(r.time).toLocaleDateString()].some((v) =>
      v.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  return (
    <>
      <h2>
        <History />
        Time Machine{" "}
        <small className="ml-auto">
          {rows.length} {rows.length === 1 ? "version" : "versions"}
        </small>
      </h2>
      <p>Select a version to review it. Preview changes before restoring.</p>
      {rows.length > 0 && (
        <input
          type="search"
          aria-label="Search versions"
          placeholder="Find text, field or date"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <div className="max-h-52 overflow-auto">
        {filtered.map((r) => (
          <div key={r.sequence} className="versionrow">
            <button className="version text-left" onClick={() => select(r)}>
              <div className="flex justify-between">
                <b className="truncate">{r.field.id}</b>
                <small className="shrink-0">
                  {new Date(r.time).toLocaleString()}
                </small>
              </div>
              <div className="truncate">{r.value || "Empty field"}</div>
            </button>
          </div>
        ))}
      </div>
      {!filtered.length && (
        <p>
          {rows.length
            ? "No matching versions."
            : "Edit a supported field, then refresh history."}
        </p>
      )}
      <button onClick={refresh}>Refresh history</button>
    </>
  );
}
export function Diff({ before, after }: { before: string; after: string }) {
  const { prefix, removed, added, suffix } = difference(before, after);
  return (
    <>
      <small>Current</small>
      <pre>
        {before ? (
          <>
            {prefix}
            <del>{removed}</del>
            {suffix}
          </>
        ) : (
          "∅"
        )}
      </pre>
      <small>Proposed</small>
      <pre>
        {after ? (
          <>
            {prefix}
            <ins>{added}</ins>
            {suffix}
          </>
        ) : (
          "∅"
        )}
      </pre>
    </>
  );
}
