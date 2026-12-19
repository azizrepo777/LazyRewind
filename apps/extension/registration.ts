import { extension } from "./api";
import { digest } from "@lazy/core";
import { approvedOrigins, toggle } from "./storage";
export function hostPattern(origin: string) {
  const u = new URL(origin);
  if (!["https:", "http:"].includes(u.protocol))
    throw Error("Unsupported site");
  return u.protocol + "//" + u.hostname + "/*";
}
export async function register(pattern: string) {
  const api = extension().scripting;
  const id = "site-" + (await digest(pattern));
  const present = async () =>
    (await api.getRegisteredContentScripts({ ids: [id] })).length > 0;
  if (await present()) return;
  try {
    await api.registerContentScripts([
      {
        id,
        matches: [pattern],
        js: ["content-scripts/content.js"],
        persistAcrossSessions: true,
      },
    ]);
  } catch (error) {
    if (!(await present())) throw error;
  }
}
export async function connect(tabId: number, origin: string) {
  const api = extension();
  const tab = await api.tabs.get(tabId);
  if (!tab.url || tab.incognito || new URL(tab.url).origin !== origin)
    throw Error("Page changed. Reopen LazyRewind.");
  await api.scripting.executeScript({
    target: { tabId },
    files: ["content-scripts/content.js"],
  });
}
export async function reconcile() {
  const api = extension();
  const sites = new Set(await approvedOrigins());
  for (const origin of sites) {
    const pattern = hostPattern(origin);
    if (!(await api.permissions.contains({ origins: [pattern] }))) {
      await toggle(origin, false);
      sites.delete(origin);
    } else await register(pattern);
  }
  if (!sites.size) return;
  for (const tab of await api.tabs.query({})) {
    if (!tab.id || tab.incognito || !tab.url) continue;
    const origin = new URL(tab.url).origin;
    if (sites.has(origin))
      await connect(tab.id, origin).catch(() =>
        console.warn("Could not reconnect one tab"),
      );
  }
}
