import { chromium, test, expect, type Page } from "@playwright/test";
import { cp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
const base = "http://127.0.0.1:4173/";
async function build() {
  const dir = test.info().outputPath("extension");
  await cp(path.resolve("apps/extension/.output/chrome-mv3"), dir, {
    recursive: true,
  });
  const file = dir + "/manifest.json";
  await writeFile(
    file,
    JSON.stringify({
      ...JSON.parse(await readFile(file, "utf8")),
      host_permissions: ["http://127.0.0.1/*"],
    }),
  );
  return dir;
}
async function launch(dir: string, profile = "") {
  const ctx = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    executablePath: process.env.CHROMIUM,
    ignoreDefaultArgs: ["--disable-extensions"],
    colorScheme: "dark",
    args: [
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "--disable-extensions-except=" + dir,
      "--load-extension=" + dir,
    ],
  });
  try {
    const worker =
      ctx.serviceWorkers()[0] ??
      (await ctx.waitForEvent("serviceworker", { timeout: 8000 }));
    const page = ctx.pages()[0]!;
    await page.goto(base);
    const opening = ctx.waitForEvent("page");
    await worker.evaluate(() =>
      chrome.tabs.create({ url: "popup.html", active: false }),
    );
    const popup = await opening;
    return { page, popup, ctx };
  } catch (e) {
    await ctx.close();
    throw e;
  }
}
async function enable(p: Page) {
  await p.getByText("Enable capture").click();
  await expect(p.getByText("Pause capture")).toBeVisible();
}
async function edit(p: Page, id: string, value: string) {
  await p.locator(id).fill(value);
  await p.locator(id).blur();
}
async function history(p: Page, count: number) {
  await expect(async () => {
    await p.getByRole("button", { name: "Refresh history" }).click();
    await expect(
      p.getByText(count + (count === 1 ? " version" : " versions"), {
        exact: true,
      }),
    ).toBeVisible({ timeout: 800 });
  }).toPass({ timeout: 10000 });
}
async function restore(p: Page, multiple = false) {
  await p
    .getByText(multiple ? "Restore fields" : "Restore field", { exact: true })
    .click();
  await expect(p.getByRole("status")).toContainText("Restored and verified");
}
test("persistent profile · close browser, reopen, recover and isolate the URL", async () => {
  const dir = await build(),
    profile = test.info().outputPath("profile");
  const a = await launch(dir, profile);
  try {
    await enable(a.popup);
    await edit(a.page, "#letter", "Remember this after restart");
    await history(a.popup, 1);
  } finally {
    await a.ctx.close();
  }
  const b = await launch(dir, profile);
  try {
    await expect(
      b.popup.getByText("Remember this after restart"),
    ).toBeVisible();
    await expect(b.page.locator("#letter")).toHaveValue("");
    await b.popup.getByText("Remember this after restart").click();
    await restore(b.popup);
    await expect(b.page.locator("#letter")).toHaveValue(
      "Remember this after restart",
    );
    await b.page.goto(base + "?different");
    await b.popup.reload();
    await expect(
      b.popup.getByText("0 versions", { exact: true }),
    ).toBeVisible();
  } finally {
    await b.ctx.close();
  }
});
test("undo, redo, automatic and named checkpoints, keyboard command center", async () => {
  test.setTimeout(140000);
  const { page, popup: p, ctx } = await launch(await build());
  try {
    await enable(p);
    await edit(page, "#letter", "First draft");
    await edit(page, "#title", "Transit design");
    await history(p, 2);
    await p.getByRole("button", { name: "Tools" }).click();
    p.once("dialog", (d) => d.accept());
    await p.getByLabel("Site retention").selectOption("3");
    await expect(p.getByLabel("Site retention")).toHaveValue("3", {
      timeout: 12000,
    });
    await p.getByText("Checkpoints", { exact: true }).click();
    await p.getByLabel("Checkpoint name").fill("Before review");
    await p.getByText("Save checkpoint").click();
    await expect(p.getByText("Before review", { exact: true })).toBeVisible();
    await edit(page, "#letter", "");
    await p.getByText("History", { exact: true }).click();
    await history(p, 3);
    await p.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.locator("#letter")).toHaveValue("");
    await restore(p);
    await expect(page.locator("#letter")).toHaveValue("First draft");
    await p.getByRole("button", { name: "Redo", exact: true }).click();
    await restore(p);
    await expect(page.locator("#letter")).toHaveValue("");
    await edit(page, "#title", "Revised project");
    await history(p, 4);
    await expect(
      p.getByRole("button", { name: "Redo", exact: true }),
    ).toBeDisabled();
    await p.getByLabel("Command Center").click();
    await p.getByLabel("Find command").fill("chkpt");
    await p.getByLabel("Find command").press("Enter");
    await expect(p.getByText("Before text removal")).toBeVisible();
    await p.getByText("Before review", { exact: true }).click();
    await restore(p, true);
    await expect(page.locator("#letter")).toHaveValue("First draft");
    await expect(page.locator("#title")).toHaveValue("Transit design");
    await p.locator("summary").click();
    p.on("dialog", (d) => d.accept());
    await p.getByText("Clear all history").click();
    await expect(p.getByRole("status")).toContainText("deleted");
    await enable(p);
    await history(p, 0);
  } finally {
    await ctx.close();
  }
});
