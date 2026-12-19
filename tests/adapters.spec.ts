import { test, expect, chromium, type Page } from "@playwright/test";
import { cp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  applied,
  prepared,
  type Field,
  type Prepared,
} from "../apps/extension/adapters/contracts";
import { digest } from "../packages/core/index";

const url = "http://127.0.0.1:4173/adapter-fixture";
const fixture = `<!doctype html><title>Adapter test</title><form id="draft">
<label>Title<input id="title"></label><label>Summary<textarea id="summary"></textarea></label>
<label>Include figures<input type="checkbox" id="figures"></label>
<label>Series<select id="series"><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label>
<label>First<input id="left" type="radio" name="side" value="left" checked></label>
<label>Second<input id="right" type="radio" name="side" value="right"></label>
<div style="height:48px" id="editor" data-rewind-text contenteditable="plaintext-only" aria-label="Notes"></div>
<input id="privateEntry" type="password"><input id="verify" autocomplete="one-time-code">
<fieldset><legend>Payment card</legend><input id="number"></fieldset>
<label id="financial">Bank details</label><input id="bankInfo" aria-labelledby="financial">
<input id="ignored" data-rewind-ignore><input id="concealed" style="opacity:0">
<input id="locked" disabled><input id="duplicate"><input id="duplicate">
<input id="masked" style="-webkit-text-security:disc">
<input id="hidden" type="hidden"><input id="restricted" value="4111 1111 1111 1111">
</form>`;

async function harness(run: (page: Page, popup: Page) => Promise<void>) {
  const dir = test.info().outputPath("extension");
  await cp(path.resolve("apps/extension/.output/chrome-mv3"), dir, {
    recursive: true,
  });
  const manifest = path.join(dir, "manifest.json");
  await writeFile(
    manifest,
    JSON.stringify({
      ...JSON.parse(await readFile(manifest, "utf8")),
      host_permissions: ["http://127.0.0.1/*"],
    }),
  );
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
  });
  try {
    const page = context.pages()[0]!;
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));
    await page.route(url, (route) =>
      route.fulfill({ contentType: "text/html", body: fixture }),
    );
    await page.goto(url);
    const next = context.waitForEvent("page");
    await worker.evaluate(() =>
      chrome.tabs.create({ url: "popup.html", active: false }),
    );
    const popup = await next;
    await popup
      .getByRole("button", { name: "Enable capture", exact: true })
      .click();
    await expect(
      popup.getByText("Pause capture", { exact: true }),
    ).toBeVisible();
    await expect.poll(() => message(popup, { type: "discover" })).toBeTruthy();
    await run(page, popup);
  } finally {
    await context.close();
  }
}
async function message(popup: Page, request: object) {
  return popup.evaluate(
    async (args) => {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tab?.id) throw Error("Expected controlled tab");
      const response: unknown = await chrome.tabs.sendMessage(tab.id, args);
      return response;
    },
    { page: await digest(url), ...request },
  );
}
async function discover(popup: Page) {
  return prepared
    .parse(await message(popup, { type: "discover" }))
    .fields.map((m) => m.field);
}
async function prepare(popup: Page, fields: Field[]) {
  return prepared.parse(await message(popup, { type: "prepare", fields }));
}
async function apply(
  popup: Page,
  preview: Prepared,
  values: string[],
  expires = Date.now() + 10000,
) {
  const operations = preview.fields.map((m, i) => ({
    field: m.live,
    before: m.value,
    after: values[i],
  }));
  return applied.parse(
    await message(popup, {
      type: "apply",
      documentId: preview.documentId,
      expires,
      operations,
    }),
  );
}

test("native controls and opt-in plain text capture, restore and verify without replay", async () => {
  await harness(async (page, popup) => {
    await page.locator("#figures").check();
    await page.locator("#series").press("ArrowDown");
    await page.locator("#right").check();
    await page.locator("#editor").fill("Plain note");
    await page.locator("#editor").blur();
    for (const id of [
      "privateEntry",
      "verify",
      "number",
      "bankInfo",
      "ignored",
      "concealed",
      "masked",
    ])
      await page.locator("#" + id).fill("canary");
    await page.locator("#masked").blur();
    await expect(async () => {
      await popup
        .getByRole("button", { name: "Refresh history", exact: true })
        .click();
      await expect(popup.getByText("4 versions", { exact: true })).toBeVisible({
        timeout: 500,
      });
    }).toPass({ timeout: 9000 });
    await expect(popup.getByText("canary")).toHaveCount(0);
    await page.reload();
    await page.evaluate(() => {
      for (const name of ["input", "change", "submit"])
        document.addEventListener(
          name,
          () => document.body.setAttribute("data-replayed", "yes"),
          true,
        );
    });
    await popup.reload();
    for (const text of ["true", "weekly", "right", "Plain note"]) {
      await popup
        .locator("button.version")
        .filter({ hasText: text })
        .first()
        .click();
      await popup
        .getByRole("button", { name: "Restore field", exact: true })
        .click();
      await expect(popup.getByRole("status")).toContainText(
        "Restored and verified",
      );
    }
    await expect(page.locator("#figures")).toBeChecked();
    await expect(page.locator("#series")).toHaveValue("weekly");
    await expect(page.locator("#right")).toBeChecked();
    await expect(page.locator("#left")).not.toBeChecked();
    await expect(page.locator("#editor")).toHaveText("Plain note");
    await expect(page.locator("body")).not.toHaveAttribute(
      "data-replayed",
      "yes",
    );
  });
});

test("V1 refuses changed identities and private controls", async () => {
  await harness(async (page, popup) => {
    const fields = await discover(popup);
    expect(fields.map((f) => f.id)).toEqual(["title", "summary"]);
    const source = fields[1]!;
    await page.locator("#summary").evaluate((el) => {
      const wrapper = document.createElement("div");
      el.replaceWith(wrapper);
      el.id = "pitch";
      wrapper.appendChild(el);
    });
    const first = await prepare(popup, [source]);
    expect(first.fields[0]?.match).toBe("missing");
    await expect(page.locator("#pitch")).toHaveValue("");
    await page.locator("#pitch").evaluate((el) => (el.id = "summary"));
    const fresh = await prepare(popup, [source]);
    expect(fresh.fields[0]?.match).toBe("exact");
    expect((await apply(popup, fresh, ["Earlier draft"])).status).toBe(
      "verified",
    );
    await expect(page.locator("#summary")).toHaveValue("Earlier draft");
    await page
      .locator("#summary")
      .evaluate((el) => el.setAttribute("data-private", ""));
    expect((await prepare(popup, [source])).fields[0]?.match).toBe("missing");
  });
});

test("batch checks document binding, URL, expiry, prior values and post-write rollback", async () => {
  await harness(async (page, popup) => {
    const ids = await discover(popup);
    const values = ["New title", "Draft"];
    const wrong = await message(popup, {
      type: "discover",
      page: await digest("https://example.org/"),
    });
    expect(wrong).toBeNull();
    const expired = await prepare(popup, ids);
    expect((await apply(popup, expired, values, Date.now() - 100)).status).toBe(
      "stale",
    );
    const changed = await prepare(popup, ids);
    await page.locator("#summary").evaluate((el) => {
      if (el instanceof HTMLTextAreaElement) el.value = "External";
    });
    expect((await apply(popup, changed, values)).status).toBe("stale");
    await expect(page.locator("#title")).toHaveValue("");
    const replaced = await prepare(popup, ids);
    await page
      .locator("#summary")
      .evaluate((el) => el.replaceWith(el.cloneNode(true)));
    expect((await apply(popup, replaced, values)).status).toBe("stale");
    const ready = await prepare(popup, ids);
    await page.evaluate(() => {
      const el = document.querySelector("textarea")!;
      const saved = el.value;
      const timer = window.setInterval(() => {
        if (el.value === "Draft") {
          el.value = saved;
          clearInterval(timer);
        }
      }, 1);
    });
    const rolled = await apply(popup, ready, values);
    expect(rolled.status).toBe("rolled-back");
    expect(rolled.rolledBack.sort()).toEqual(["summary", "title"]);
    await expect(page.locator("#title")).toHaveValue("");
    await expect(page.locator("#summary")).toHaveValue("External");
    const retry = await prepare(popup, ids);
    expect((await apply(popup, retry, values)).verified).toEqual([
      "title",
      "summary",
    ]);
    await expect(page.locator("#title")).toHaveValue("New title");
    await expect(page.locator("#summary")).toHaveValue("Draft");
  });
});
