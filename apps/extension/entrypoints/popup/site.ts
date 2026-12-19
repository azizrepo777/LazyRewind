import { connect, register, hostPattern } from "../../registration";
import { extension } from "../../api";
import { digest } from "@lazy/core";
import { toggle } from "../../storage";
export async function site() {
  const [tab] = await extension().tabs.query({
    active: true,
    currentWindow: true,
  });
  if (!tab?.id || !tab.url || tab.incognito)
    throw Error("Open an HTTPS page or a local playground first.");
  const { origin, hostname, protocol } = new URL(tab.url);
  if (
    protocol !== "https:" &&
    !(protocol === "http:" && ["localhost", "127.0.0.1"].includes(hostname))
  )
    throw Error("Only HTTPS and local test pages are supported.");
  const pattern = hostPattern(origin);
  return {
    origin,
    pattern,
    granted: await extension().permissions.contains({ origins: [pattern] }),
    page: await digest(tab.url),
    tabId: tab.id,
  };
}
export type Site = Awaited<ReturnType<typeof site>>;
export async function activate(s: Site) {
  if (
    !s.granted &&
    !(await extension().permissions.request({ origins: [s.pattern] }))
  )
    throw Error("Site permission declined.");
  await register(s.pattern);
  await toggle(s.origin, true);
  try {
    await connect(s.tabId, s.origin);
  } catch {
    await toggle(s.origin, false);
    throw Error("Cannot connect to this page. Check site access and reload.");
  }
}
export async function reconnect(s: Site) {
  await register(s.pattern);
  await connect(s.tabId, s.origin);
}
