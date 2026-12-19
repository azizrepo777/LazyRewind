import { reconcile } from "../registration";
import { extension } from "../api";
import { defineBackground } from "wxt/utils/define-background";
import { digest, message, latest } from "@lazy/core";
import { access, expire, workspace } from "../storage";
export default defineBackground(() => {
  function repair() {
    void reconcile().catch(() =>
      console.warn("Could not restore site registration"),
    );
  }
  extension().runtime.onStartup.addListener(repair);
  extension().runtime.onInstalled.addListener(repair);
  extension().permissions.onRemoved.addListener(repair);
  extension().commands.onCommand.addListener(async (mode, tab) => {
    if (!["undo", "redo"].includes(mode) || !tab?.id || tab.incognito) return;
    try {
      await extension().storage.session.set({
        pending: { tab: tab.id, mode, at: Date.now() },
      });
      await extension().action.openPopup();
    } catch {
      console.warn("Shortcut unavailable. Open the toolbar action.");
    }
  });

  void extension()
    .alarms.get("expire")
    .then((existing) => {
      if (!existing)
        return extension().alarms.create("expire", { periodInMinutes: 60 });
    })
    .catch(() => console.error("Could not schedule retention"));
  extension().alarms.onAlarm.addListener(
    () => void expire().catch(() => console.error("Retention failed")),
  );
  extension().runtime.onMessage.addListener((raw: unknown, sender, reply) => {
    const parsed = message.safeParse(raw),
      url = sender.url,
      tabId = sender.tab?.id;
    if (
      !parsed.success ||
      sender.id !== extension().runtime.id ||
      sender.frameId !== 0 ||
      sender.tab?.incognito ||
      !tabId ||
      !url ||
      !/^https?:/.test(url) ||
      (sender.origin !== undefined && sender.origin !== new URL(url).origin)
    )
      return false;
    const m = parsed.data;
    async function handle() {
      if ((await digest(url!)) !== m.page) throw Error("Navigation");
      const { origin, protocol, hostname } = new URL(url!);
      if (
        !(await extension().permissions.contains({
          origins: [protocol + "//" + hostname + "/*"],
        }))
      )
        return null;
      if (m.type === "badge") {
        await extension().action.setBadgeText({
          tabId,
          text: m.count ? String(m.count) : "",
        });
        return true;
      }
      if (m.type === "lookup") {
        const b = await workspace(origin, m.page);
        return b
          ? latest(b.meta.heads)
              .filter((r) => r.value)
              .map((r) => r.field)
          : null;
      }
      const rows = await access(
        origin,
        m.page,
        m.type === "save" ? m.edit : undefined,
      );
      if (rows === null) return null;
      return true;
    }
    handle()
      .then(reply)
      .catch(() => {
        void extension().action.setBadgeText({ tabId, text: "!" });
        reply(false);
      });
    return true;
  });
});
