import React, { useState, useRef, useEffect } from "react";
export type Command = { name: string; run: () => void; disabled?: boolean };
function match(value: string, query: string) {
  let cursor = 0;
  for (const char of query.toLowerCase().trim()) {
    const index = value.toLowerCase().indexOf(char, cursor);
    if (index < 0) return false;
    cursor = index + 1;
  }
  return true;
}
export function Commands({
  commands,
  close,
}: {
  commands: Command[];
  close: () => void;
}) {
  const [query, set] = useState(""),
    [index, select] = useState(0);
  const filtered = commands.filter((c) => match(c.name, query));
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} aria-label="Command Center" onCancel={close}>
      <header>
        <h2>Command Center</h2>
        <button aria-label="Close commands" className="mini" onClick={close}>
          ×
        </button>
      </header>
      <input
        autoFocus
        aria-label="Find command"
        placeholder="Type a command…"
        value={query}
        onChange={(e) => {
          set(e.target.value);
          select(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            const c = filtered[index];
            if (c && !c.disabled) {
              close();
              c.run();
            }
          }
          if (filtered.length && ["ArrowUp", "ArrowDown"].includes(e.key)) {
            e.preventDefault();
            const next =
              (index + filtered.length + (e.key === "ArrowUp" ? -1 : 1)) %
              filtered.length;
            select(next);
            document
              .getElementById("cmd" + next)
              ?.scrollIntoView({ block: "nearest" });
          }
        }}
      />
      {filtered.map((c, i) => (
        <button
          key={c.name}
          id={"cmd" + i}
          disabled={c.disabled}
          className={i === index ? "active" : ""}
          onClick={() => {
            close();
            c.run();
          }}
        >
          {c.name}
        </button>
      ))}
      {!filtered.length && <p>No matching commands.</p>}
    </dialog>
  );
}
