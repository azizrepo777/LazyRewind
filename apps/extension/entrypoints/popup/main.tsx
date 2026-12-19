import { extension } from "../../api";
import { z } from "zod";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Command,
  Pause,
  ShieldCheck,
  Trash2,
  Undo2,
  Redo2,
} from "lucide-react";
import { type Revision } from "@lazy/core";
import { workspace, clear, toggle } from "../../storage";
import { initial, snapshot, type Book } from "../../workspace";
import { site, activate, reconnect, type Site } from "./site";
import { prepare, applyPreview, save, type Preview } from "./actions";
import { Timeline } from "./Timeline";
import { Checkpoints } from "./Checkpoints";
import { Review } from "./Review";
import { Settings } from "./Settings";
import { Commands, type Command as Cmd } from "./Commands";
import "./style.css";
const tabs = ["History", "Checkpoints", "Tools"];
function Popup() {
  const [s, setSite] = useState<Site>(),
    [book, setBook] = useState<Book>(initial()),
    [on, enable] = useState(false),
    [busy, loading] = useState(false),
    [preview, setPlan] = useState<Preview>(),
    [status, say] = useState(""),
    [tab, go] = useState("History"),
    [palette, open] = useState(false);
  const { meta, rows } = book;
  async function run(job: () => Promise<void>) {
    loading(true);
    say("");
    try {
      await job();
    } catch (err) {
      say(
        err instanceof Error && err.name === "Error"
          ? err.message
          : "Operation failed. Check site access and reload.",
      );
    } finally {
      loading(false);
    }
  }
  async function load() {
    const current = await site();
    setSite(current);
    const next = (await extension().permissions.contains({
      origins: [current.pattern],
    }))
      ? await workspace(current.origin, current.page)
      : null;
    if (next) {
      try {
        await reconnect(current);
      } catch {
        enable(false);
        setBook(initial());
        throw Error("Could not connect. Check site access and reload.");
      }
    }
    enable(!!next);
    setBook(next ?? initial());
    setPlan(undefined);
    if (!next) go("History");
    return { current, next };
  }
  function jump(mode: "undo" | "redo", current = s, b = book) {
    return run(async () => {
      const step = b.meta[mode][0];
      if (!current || !step)
        throw Error("Capture two edits to the same field first.");
      const back = mode === "undo";
      setPlan(
        await prepare(current, b, [back ? step.before : step.after], {
          move: mode,
          label: back ? "Universal Undo" : "Universal Redo",
          expected: back ? step.after : step.before,
        }),
      );
    });
  }
  useEffect(() => {
    void run(async () => {
      const { current, next } = await load();
      const pending = z
        .strictObject({
          tab: z.number(),
          mode: z.enum(["undo", "redo"]),
          at: z.number(),
        })
        .safeParse(
          (await extension().storage.session.get("pending")).pending,
        ).data;
      if (pending) {
        await extension().storage.session.remove("pending");
        if (
          next &&
          pending.tab === current.tabId &&
          Date.now() - pending.at < 3000 &&
          ["undo", "redo"].includes(pending.mode)
        )
          await jump(pending.mode, current, next);
      }
    });
  }, []);
  useEffect(() => {
    if (preview || status) window.scrollTo(0, 0);
  }, [preview, status]);
  if (!s)
    return (
      <main className="p-5" role="status">
        {status || "Opening local history…"}
      </main>
    );
  const current = s;
  function inspect(targets: Revision[], label = "Field recovery") {
    void run(async () =>
      setPlan(await prepare(current, book, targets, { label })),
    );
  }
  async function commit() {
    if (!preview) return;
    setPlan(undefined);
    const next = await applyPreview(current, preview);
    setBook(next);
    say(next.meta.receipt ?? "Verified");
  }
  function change(op: (b: Book) => void) {
    return run(async () => {
      setBook(await save(current, meta.generation, op));
    });
  }
  function pause() {
    return run(async () => {
      await toggle(current.origin, false);
      await extension().action.setBadgeText({ tabId: current.tabId, text: "" });
      await load();
    });
  }
  async function erase(global: boolean) {
    if (
      !confirm(
        global
          ? "Delete all site histories and disable all capture?"
          : "Delete this site’s history and key?",
      )
    )
      return;
    await clear(global ? undefined : current.origin);
    await extension().action.setBadgeText({ tabId: current.tabId, text: "" });
    await load();
    say("History deleted. Capture disabled.");
  }
  const commands: Cmd[] = [
    {
      name: "Undo last reversible edit",
      run: () => jump("undo"),
      disabled: !meta.undo.length,
    },
    {
      name: "Redo last undo",
      run: () => jump("redo"),
      disabled: !meta.redo.length,
    },
    ...tabs.map((name, i) => ({
      name: [
        "Open Time Machine",
        "Create or restore a checkpoint",
        "Settings and shortcuts",
      ][i]!,
      run: () => go(name),
    })),
    {
      name: "Refresh history",
      run: () =>
        run(async () => {
          await load();
        }),
    },
    { name: "Pause capture here", run: pause },
    { name: "Clear site history", run: () => run(() => erase(false)) },
  ];
  return (
    <main
      className="p-4"
      aria-busy={busy}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !palette && preview) {
          e.preventDefault();
          setPlan(undefined);
        }
        if (
          (e.metaKey || e.ctrlKey) &&
          e.key.toLowerCase() === "k" &&
          on &&
          !preview
        ) {
          e.preventDefault();
          open(true);
        }
      }}
    >
      <header>
        <img src="/logo.svg" width="32" alt="" />
        <strong className="text-xl tracking-tight">lazyrewind</strong>
        {on && !preview ? (
          <button
            disabled={busy}
            className="shortcut"
            aria-label="Command Center"
            onClick={() => open(true)}
          >
            <Command /> K
          </button>
        ) : (
          <small className="ml-auto">lazy.dev</small>
        )}
      </header>
      <div role="status" className="live">
        {status}
      </div>
      <fieldset disabled={busy}>
        {preview ? (
          <Review
            p={preview}
            cancel={() => setPlan(undefined)}
            confirm={() => run(commit)}
            select={(r) => inspect([r])}
          />
        ) : (
          <>
            <section className="origin">
              <div className="flex items-center gap-2">
                <b className="truncate">{s.origin}</b>
                <small className={"ml-auto " + (on ? "live" : "")}>
                  {on ? "● Capturing" : "Off"}
                </small>
              </div>
              {on ? (
                <div className="actions">
                  <button
                    onClick={() => jump("undo")}
                    disabled={!meta.undo.length}
                  >
                    <Undo2 />
                    Undo
                  </button>
                  <button
                    onClick={() => jump("redo")}
                    disabled={!meta.redo.length}
                  >
                    <Redo2 />
                    Redo
                  </button>
                  <button onClick={pause}>
                    <Pause />
                    Pause capture
                  </button>
                </div>
              ) : (
                <>
                  <h2>Keep a local draft</h2>
                  <p>
                    Save edits to eligible controls with stable IDs. Sensitive
                    fields are filtered, but detection can miss secrets. Choose
                    trusted sites only.
                  </p>
                  <p>
                    Your browser grants this host across ports. Saving is
                    limited to this origin. Encryption keys live in your browser
                    profile.
                  </p>
                  <button
                    className="primary"
                    onClick={() =>
                      run(async () => {
                        await activate(current);
                        await load();
                      })
                    }
                  >
                    <ShieldCheck />
                    Enable capture
                  </button>
                </>
              )}
            </section>
            {on && (
              <>
                <nav aria-label="Workspace">
                  {tabs.map((name) => (
                    <button
                      aria-pressed={tab === name}
                      key={name}
                      onClick={() => {
                        go(name);
                        say("");
                      }}
                    >
                      {name}
                    </button>
                  ))}
                </nav>
                {tab === "History" && (
                  <Timeline
                    rows={rows}
                    select={(r) => inspect([r])}
                    refresh={() =>
                      run(async () => {
                        await load();
                      })
                    }
                  />
                )}
                {tab === "Checkpoints" && (
                  <Checkpoints
                    book={book}
                    create={(name) => change((b) => snapshot(b.meta, name))}
                    remove={(i) =>
                      change((b) => {
                        b.meta.checkpoints.splice(i, 1);
                      })
                    }
                    inspect={inspect}
                  />
                )}
                {tab === "Tools" && (
                  <>
                    <Settings
                      site={current}
                      book={book}
                      run={run}
                      reload={async () => {
                        await load();
                      }}
                    />
                  </>
                )}
              </>
            )}
            <details>
              <summary>Privacy & storage</summary>
              <p>
                Up to 7 days · 100 versions per page · 20 pages. Adjust
                retention in Tools. Revoke host access in browser settings.
                Deletion includes saved checkpoints and keys.
              </p>
              <button onClick={() => run(() => erase(false))}>
                <Trash2 />
                Clear site history
              </button>
              <button onClick={() => run(() => erase(true))}>
                Clear all history
              </button>
            </details>
          </>
        )}
      </fieldset>
      <footer>We’re all too lazy to do the same work twice.</footer>
      {palette && <Commands commands={commands} close={() => open(false)} />}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Popup />);
