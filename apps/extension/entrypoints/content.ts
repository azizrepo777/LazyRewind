import { extension } from "../api";
import { defineContentScript } from "wxt/utils/define-content-script";
import { digest, field, limit } from "@lazy/core";
import { requests, type Field, type Operation } from "../adapters/contracts";
import { Bindings, exact, resolve } from "../adapters/resolve";
import { snapshot, identify, stillCurrent, selector } from "../adapters/native";
import { commit, stale } from "../adapters/apply";

export default defineContentScript({
  registration: "runtime",
  main() {
    const marker = Symbol.for("lazyrewind");
    if (Reflect.has(globalThis, marker)) return;
    Reflect.set(globalThis, marker, true);
    let documentId = crypto.randomUUID();
    let active = false,
      generation = 0,
      writing = false;
    let observer: MutationObserver | undefined,
      observerTimer = 0;
    let url = location.href,
      page = digest(url);
    let rows: Field[] = [],
      bindings: Bindings | undefined;
    const pending = new Map<HTMLElement, { timer: number; expected: string }>();
    function failed() {
      console.warn("LazyRewind could not synchronize this document");
    }
    function cancel(el: HTMLElement) {
      clearTimeout(pending.get(el)?.timer);
      pending.delete(el);
    }
    async function flush(el: HTMLElement, expected: string) {
      cancel(el);
      const token = generation,
        state = snapshot(el);
      if (!active || !state || state.value !== expected) return;
      const [target, key] = await Promise.all([identify(state), page]);
      if (
        !active ||
        token !== generation ||
        location.href !== url ||
        !stillCurrent(state)
      )
        return;
      const result: unknown = await extension().runtime.sendMessage({
        type: "save",
        page: key,
        edit: { field: target, value: state.value },
      });
      if (token !== generation) return;
      if (result === false) failed();
      if (result === null) active = false;
      if (result === true && rows.some((r) => r.id === target.id)) {
        rows = rows.filter((r) => r.id !== target.id);
        await notify();
      }
    }
    function capture(event: Event) {
      const el = event.target;
      if (
        !active ||
        url !== location.href ||
        !event.isTrusted ||
        !(el instanceof HTMLElement)
      )
        return;
      cancel(el);
      if (
        event.type === "compositionstart" ||
        (event instanceof InputEvent && event.isComposing)
      )
        return;
      const state = snapshot(el);
      if (!state) return;
      if (
        event.type === "input" &&
        ["checkbox", "select", "radio"].includes(state.kind)
      )
        return;
      const expected = state.value;
      if (event.type !== "input" || pending.size >= 32)
        void flush(el, expected).catch(failed);
      else
        pending.set(el, {
          expected,
          timer: window.setTimeout(
            () => void flush(el, expected).catch(failed),
            350,
          ),
        });
    }
    for (const name of [
      "input",
      "change",
      "compositionstart",
      "compositionend",
    ])
      document.addEventListener(name, capture, true);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden)
        for (const [el, { expected }] of pending)
          void flush(el, expected).catch(failed);
    });
    async function notify() {
      const token = generation;
      const key = await page;
      const observed = rows;
      const current = await Promise.all(observed.map(exact));
      if (token !== generation || observed !== rows || url !== location.href)
        return;
      const count = current.filter((item) => item?.current.value === "").length;
      await extension().runtime.sendMessage({
        type: "badge",
        count,
        page: key,
      });
    }
    async function lookup(key: string) {
      const result: unknown = await extension().runtime.sendMessage({
        type: "lookup",
        page: key,
      });
      if (result === null) return null;
      return field.array().max(limit).parse(result);
    }
    async function initialize() {
      const token = ++generation;
      active = false;
      documentId = crypto.randomUUID();
      url = location.href;
      page = digest(url);
      bindings = undefined;
      observer?.disconnect();
      clearTimeout(observerTimer);
      rows = [];
      for (const el of pending.keys()) cancel(el);
      // Only retry read-only discovery when a cold worker is starting.
      const key = await page;
      let result: Field[] | null;
      try {
        result = await lookup(key);
      } catch {
        await new Promise((resolve) => window.setTimeout(resolve, 250));
        if (token !== generation) return;
        result = await lookup(key);
      }
      if (token !== generation) return;
      if (result === null) {
        await notify();
        return;
      }
      rows = result;
      active = true;
      if (rows.length) {
        observer = new MutationObserver((changes) => {
          if (
            changes.some((c) =>
              Array.from(c.addedNodes).some(
                (n) =>
                  n instanceof Element &&
                  (n.matches(selector) || n.querySelector(selector)),
              ),
            )
          ) {
            clearTimeout(observerTimer);
            observerTimer = window.setTimeout(
              () => void notify().catch(failed),
              400,
            );
          }
        });
        observer.observe(document, { childList: true, subtree: true });
      }
      await notify();
    }
    function navigate() {
      if (url !== location.href) void initialize().catch(failed);
    }
    window.addEventListener("popstate", navigate);
    window.addEventListener("hashchange", navigate);
    if ("navigation" in window && window.navigation instanceof EventTarget)
      window.navigation.addEventListener("currententrychange", navigate);
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) void initialize().catch(failed);
    });
    extension().storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.policyChange)
        void initialize().catch(failed);
    });
    void initialize().catch(failed);

    async function apply(
      key: string,
      doc: string,
      expires: number,
      operations: Operation[],
    ) {
      const valid = () =>
        active &&
        doc === documentId &&
        url === location.href &&
        expires >= Date.now();
      const bound = bindings;
      if (writing || !bound || !valid()) return stale(operations);
      writing = true;
      bindings = undefined;
      try {
        if (!(await lookup(key))) return stale(operations);
        const states = await bound.confirm(operations);
        if (!states || !valid()) return stale(operations);
        for (const state of states) cancel(state.element);
        const result = await commit(operations, states, valid);
        if (result.status === "verified") {
          rows = rows.filter(
            (r) => !operations.some((o) => o.field.id === r.id),
          );
          void notify().catch(failed);
        }
        return result;
      } finally {
        writing = false;
      }
    }
    extension().runtime.onMessage.addListener((raw: unknown, sender, reply) => {
      if (
        sender.id !== extension().runtime.id ||
        sender.url?.split(/[?#]/)[0] !==
          extension().runtime.getURL("popup.html")
      )
        return false;
      async function run() {
        const request = requests.parse(raw);
        const doc = documentId;
        if (
          !active ||
          url !== location.href ||
          request.page !== (await page) ||
          doc !== documentId
        )
          return null;
        if (request.type === "apply")
          return apply(
            request.page,
            request.documentId,
            request.expires,
            request.operations,
          );
        if (request.type === "restore") {
          const result = await apply(
            request.page,
            request.documentId,
            request.expires,
            [
              {
                field: request.field,
                before: request.before,
                after: request.after,
              },
            ],
          );
          return result.status === "verified";
        }
        if (writing || !(await lookup(request.page))) return null;
        const requested =
          request.type === "read"
            ? [request.field]
            : request.type === "prepare"
              ? request.fields
              : undefined;
        const fields = await resolve(requested);
        if (!active || doc !== documentId || url !== location.href) return null;
        bindings = new Bindings(fields);
        if (request.type === "read")
          return {
            documentId,
            value: fields[0]?.match === "exact" ? fields[0].value : null,
          };
        return { documentId, fields };
      }
      run()
        .then(reply)
        .catch(() => {
          failed();
          reply(null);
        });
      return true;
    });
  },
});
