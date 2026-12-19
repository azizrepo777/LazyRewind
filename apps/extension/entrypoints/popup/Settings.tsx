import React, { useEffect, useState } from "react";
import { extension } from "../../api";
import { retention, setRetention, usage } from "../../storage";
import type { Book } from "../../workspace";
import type { Site } from "./site";
export function Settings({
  site,
  book,
  run,
  reload,
}: {
  site: Site;
  book: Book;
  run: (f: () => Promise<void>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [data, set] = useState<{
    days: number;
    total: number;
    keys: chrome.commands.Command[];
  }>();
  useEffect(() => {
    void run(async () => {
      set({
        days: await retention(site.origin),
        ...(await usage()),
        keys: await extension().commands.getAll(),
      });
    });
  }, [site]);
  return (
    <>
      <section>
        <h2>Local history</h2>
        <p>
          {book.meta.heads.length} saved fields · {book.meta.checkpoints.length}{" "}
          checkpoints
        </p>
        {book.rows[0] && (
          <p>Last saved {new Date(book.rows[0].time).toLocaleString()}</p>
        )}
        {book.meta.receipt && <p>{book.meta.receipt}</p>}
        {data && (
          <>
            <p>{data.total} of 20 page slots used in this profile.</p>
            <label>
              Keep drafts on this site
              <select
                aria-label="Site retention"
                value={data.days}
                onChange={(e) => {
                  const days = Number(e.target.value);
                  if (
                    days < data.days &&
                    !confirm(
                      "Permanently delete drafts and checkpoints older than the new limit?",
                    )
                  )
                    return;
                  void run(async () => {
                    await setRetention(site.origin, days);
                    await reload();
                  });
                }}
              >
                {[1, 3, 7].map((d) => (
                  <option key={d} value={d}>
                    {d} {d === 1 ? "day" : "days"}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
      </section>
      <section>
        <h2>Keyboard shortcuts</h2>
        {data?.keys.map((k) => (
          <p key={k.name}>
            {k.description || "Open extension"} · {k.shortcut || "Unassigned"}
          </p>
        ))}
        {location.protocol === "moz-extension:" ? (
          <p>
            Configure shortcuts in Firefox Add-ons Manager → Manage Extension
            Shortcuts.
          </p>
        ) : (
          <button
            onClick={() =>
              run(async () => {
                await extension().tabs.create({
                  url: "chrome://extensions/shortcuts",
                });
              })
            }
          >
            Configure shortcuts
          </button>
        )}
      </section>
    </>
  );
}
