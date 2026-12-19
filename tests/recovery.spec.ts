import { test, expect, chromium } from "@playwright/test";
import path from "node:path";
test("recovery", async () => {
  const dir = path.resolve("apps/extension/.output/chrome-mv3");
  const fs = await import("node:fs/promises");
  const fixture = test.info().outputPath("extension");
  await fs.cp(dir, fixture, { recursive: true });
  const manifest = fixture + "/manifest.json";
  await fs.writeFile(
    manifest,
    JSON.stringify({
      ...JSON.parse(await fs.readFile(manifest, "utf8")),
      host_permissions: ["http://127.0.0.1/*"],
    }),
  );
  const context = await chromium.launchPersistentContext("", {
    ignoreDefaultArgs: ["--disable-extensions"],
    channel: "chromium",
    executablePath: process.env.CHROMIUM,
    args: [
      "--disable-extensions-except=" + fixture,
      "--load-extension=" + fixture,
    ],
  });
  try {
    const page = context.pages()[0]!;
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker", { timeout: 4000 }));
    await page.goto("http://127.0.0.1:4173/");
    const open = async () => {
      const loaded = context.waitForEvent("page", { timeout: 4000 });
      await worker.evaluate(() =>
        chrome.tabs.create({ url: "popup.html", active: false }),
      );
      return loaded;
    };
    const popup = await open();
    await popup.getByText("Enable capture").click({ timeout: 4000 });
    await expect(popup.getByText("Pause capture")).toBeVisible({
      timeout: 3000,
    });
    await page.locator("#letter").fill("Design systems at scale");
    await page.locator("#title").fill("Winter portfolio");
    await page.locator("#add").click();
    await page.locator("#project").fill("Research");
    await page.locator("summary").click();
    for (const id of ["password", "otp", "card"])
      await page.locator("#" + id).fill("canary");
    await page
      .locator("#hidden")
      .evaluate((e) => e.dispatchEvent(new Event("input", { bubbles: true })));
    await expect(async () => {
      await popup.getByRole("button", { name: "Refresh history" }).click();
      await expect(popup.getByText("3 versions")).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 5000 });
    await expect(popup.getByText("canary")).toHaveCount(0);
    const cdp = await context.newCDPSession(page);
    await cdp.send("ServiceWorker.enable");
    await cdp.send("ServiceWorker.stopAllWorkers");
    await page.reload();
    await expect
      .poll(() =>
        popup.evaluate(async () =>
          chrome.action.getBadgeText({
            tabId: (
              await chrome.tabs.query({ active: true, currentWindow: true })
            )[0]!.id,
          }),
        ),
      )
      .toBe("2");
    await popup.reload();
    await popup.getByRole("searchbox").fill("scale");
    await expect(popup.getByText("Research")).toHaveCount(0);
    await popup.getByText("Design systems at scale").click();
    await page.locator("#letter").evaluate((e) => {
      if (e instanceof HTMLTextAreaElement) e.value = "New work";
    });
    await popup.getByText("Restore field").click();
    await expect(popup.getByRole("status")).toContainText("Could not verify");
    await expect(page.locator("#letter")).toHaveValue("New work");
    await popup.getByText("Design systems at scale").click();
    await popup.getByText("Restore field").click();
    await expect(popup.getByRole("status")).toContainText(
      "Restored and verified",
    );
    await expect(page.locator("#letter")).toHaveValue(
      "Design systems at scale",
    );
    await expect(page.locator("#title")).toHaveValue("");
    await popup.emulateMedia({ colorScheme: "dark" });
    await popup.bringToFront();
    if (process.env.SCREENSHOT)
      await popup.locator("main").screenshot({ path: "docs/popup.png" });
    await page.bringToFront();
    await page.locator("#letter").fill("Design systems at scale today");
    await page.locator("#letter").blur();
    await page.waitForTimeout(500);
    await popup.getByText("Refresh history").click();
    await popup.getByText("Design systems at scale today").click();
    await popup.getByText("Preview previous edit").click();
    await expect(popup.locator("del")).toHaveText(" today");
    await popup.getByText("Restore field").click();
    await expect(page.locator("#letter")).toHaveValue(
      "Design systems at scale",
    );
    await popup.getByText("Design systems at scale", { exact: true }).click();
    await popup.getByText("Preview next edit").click();
    await popup.getByText("Restore field").click();
    await expect(page.locator("#letter")).toHaveValue(
      "Design systems at scale today",
    );
    await popup.getByText("Pause capture").click();
    await expect(popup.getByText("Enable capture")).toBeVisible();
    await page.locator("#title").fill("paused");
    await page.locator("#title").blur();
    await page.waitForTimeout(600);
    await popup.getByText("Enable capture").click();
    await expect(popup.getByText("4 versions")).toBeVisible();
    await popup.locator("summary").click();
    popup.on("dialog", (d) => d.accept());
    await popup.getByText("Clear site history").click();
    await expect(popup.getByRole("status")).toContainText("deleted");
    await popup.getByText("Enable capture").click();
    await expect(popup.getByText("0 versions", { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});
test("production manifest loads without persistent site access", async () => {
  const dir = path.resolve("apps/extension/.output/chrome-mv3");
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
  });
  try {
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker", { timeout: 8000 }));
    expect(await worker.evaluate(() => chrome.runtime.getManifest().name)).toBe(
      "LazyRewind",
    );
    expect(
      await worker.evaluate(() =>
        chrome.permissions.contains({ origins: ["http://127.0.0.1/*"] }),
      ),
    ).toBe(false);
  } finally {
    await context.close();
  }
});
