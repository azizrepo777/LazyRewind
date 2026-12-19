import { digest, draft, field, safeMetadata } from "@lazy/core";
import type { Field } from "./contracts";

export interface Snapshot {
  element: HTMLElement;
  kind: NonNullable<Field["kind"]>;
  value: string;
  // Only transient metadata. These strings never leave the isolated content world.
  identity: string;
  context?: string;
  canWrite: (value: string) => boolean;
  write: (value: string) => void;
}
type Native = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
export const selector =
  'input[id],textarea[id],select[id],[contenteditable="plaintext-only"][data-rewind-text][id]';
const excluded =
  "[hidden],[aria-hidden=true i],[aria-disabled=true i],[aria-readonly=true i],[inert],[data-sensitive],[data-private],[data-rewind-ignore],[data-lazyrewind-ignore]";
function attributes(el: HTMLElement) {
  const form =
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
      ? el.form
      : el.closest("form");
  const labelledBy = el.getAttribute("aria-labelledby") ?? "";
  const references = labelledBy
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "");
  const aria = el.getAttribute("aria-label");
  const labels =
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
      ? Array.from(el.labels ?? [], (label) => label.textContent)
      : [];
  const name = el.getAttribute("name") ?? "";
  const formId = form
    ? (Element.prototype.getAttribute.call(form, "id") ?? "")
    : undefined;
  const formName = form
    ? (Element.prototype.getAttribute.call(form, "name") ?? "")
    : undefined;
  const label = [...references, aria, ...labels]
    .filter(Boolean)
    .join(" ")
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFC");
  return { formId, formName, label, labels, aria, labelledBy, name };
}
function allowed(el: HTMLElement) {
  if (
    !el.isConnected ||
    !field.shape.id.safeParse(el.id).success ||
    !draft.safeParse(el.id).success ||
    el.matches(":disabled") ||
    el.closest(excluded) ||
    !el.offsetWidth ||
    !el.offsetHeight ||
    typeof el.checkVisibility !== "function" ||
    !el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ||
    document.querySelectorAll("#" + CSS.escape(el.id)).length !== 1
  )
    return;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    if (
      el.readOnly ||
      !["", "none"].includes(
        getComputedStyle(el).getPropertyValue("-webkit-text-security"),
      ) ||
      el.matches(":autofill")
    )
      return;
  }
  const meta = attributes(el);
  const description = [
    el.id,
    meta.name,
    meta.formId,
    meta.formName,
    meta.label,
    meta.labelledBy,
    el.title,
    el.getAttribute("placeholder"),
    el.getAttribute("autocomplete"),
    el.closest("fieldset")?.querySelector(":scope > legend")?.textContent,
  ].join(" ");
  if (
    description.length > 4096 ||
    !safeMetadata(description) ||
    !draft.safeParse(description).success
  )
    return;
  return meta;
}
function editable(
  el: HTMLElement,
  meta: ReturnType<typeof attributes>,
): Snapshot | undefined {
  if (
    !el.matches('[contenteditable="plaintext-only"][data-rewind-text]') ||
    !el.isContentEditable ||
    el.parentElement?.isContentEditable ||
    el.childNodes.length > 1 ||
    (el.firstChild && el.firstChild.nodeType !== Node.TEXT_NODE)
  )
    return;
  const value = el.textContent;
  if (!draft.safeParse(value).success) return;
  return {
    element: el,
    kind: "plaintext",
    identity: JSON.stringify([el.id, "plaintext", meta]),
    value,
    canWrite: () => true,
    write: (text) => {
      el.textContent = text;
    },
  };
}
function radio(el: HTMLInputElement): Snapshot | undefined {
  if (!el.name) return;
  const named = document.getElementsByName(el.name);
  if (named.length > 64) return;
  const members = Array.from(named)
    .filter(
      (r): r is HTMLInputElement =>
        r instanceof HTMLInputElement &&
        r.type === "radio" &&
        r.form === el.form,
    )
    .sort((a, b) => (a.id < b.id ? -1 : a.id === b.id ? 0 : 1));
  const element = members[0];
  if (!element || members.length < 2) return;
  const options = new Set<string>();
  const group = [];
  for (const r of members) {
    const meta = allowed(r);
    if (
      !meta ||
      !r.value ||
      !draft.safeParse(r.value).success ||
      !safeMetadata(r.value) ||
      options.has(r.value)
    )
      return;
    options.add(r.value);
    group.push([r.id, r.value, meta]);
  }
  return {
    element,
    kind: "radio",
    identity: JSON.stringify(["radio", group]),
    value: members.find((r) => r.checked)?.value ?? "",
    canWrite: (next) => next === "" || options.has(next),
    write: (next) => {
      for (const member of members) member.checked = member.value === next;
    },
  };
}
function select(
  el: HTMLSelectElement,
  meta: ReturnType<typeof attributes>,
): Snapshot | undefined {
  if (el.multiple || el.options.length > 500 || el.selectedIndex < 0) return;
  const options = Array.from(el.options);
  const valid = new Set<string>();
  const seen = new Set<string>();
  const meanings = [];
  for (const option of options) {
    const value = option.value;
    if (
      value.length > 512 ||
      option.text.length > 512 ||
      seen.has(value) ||
      !draft.safeParse(value).success ||
      !safeMetadata(value + " " + option.text)
    )
      return;
    seen.add(value);
    if (!option.matches(":disabled") && !option.closest(excluded))
      valid.add(value);
    meanings.push([value, option.text, valid.has(value)]);
  }
  if (!valid.has(el.value)) return;
  return {
    element: el,
    kind: "select",
    identity: JSON.stringify([el.id, "select", meta, meanings]),
    value: el.value,
    canWrite: (next) => valid.has(next),
    write: (next) => {
      el.value = next;
    },
  };
}
function text(
  el: Exclude<Native, HTMLSelectElement>,
  meta: ReturnType<typeof attributes>,
): Snapshot | undefined {
  if (!draft.safeParse(el.value).success) return;
  const kind = el instanceof HTMLTextAreaElement ? "textarea" : "text";
  // Preserve the 0.1 fingerprint for fields with unchanged attributes.
  const identity = JSON.stringify([
    el.id,
    el.type,
    meta.name,
    meta.formId,
    meta.aria,
    meta.labels,
  ]);
  const context = meta.label
    ? JSON.stringify([kind, meta.label, meta.name, meta.formId, meta.formName])
    : undefined;
  return {
    element: el,
    kind,
    identity,
    context,
    value: el.value,
    canWrite: (next) =>
      (el.maxLength < 0 || next.length <= el.maxLength) &&
      (kind !== "text" || !/[\r\n]/.test(next)),
    write: (next) => {
      el.value = next;
    },
  };
}
export function snapshot(el: unknown): Snapshot | undefined {
  if (!(el instanceof HTMLElement)) return;
  if (
    el instanceof HTMLInputElement &&
    !["text", "checkbox", "radio"].includes(el.type)
  )
    return;
  if (!el.matches(selector)) return;
  const meta = allowed(el);
  if (!meta) return;
  if (el instanceof HTMLSelectElement) return select(el, meta);
  if (el instanceof HTMLInputElement) {
    if (el.type === "radio") return radio(el);
    if (el.type === "checkbox") {
      if (el.indeterminate) return;
      return {
        element: el,
        kind: "checkbox",
        identity: JSON.stringify([el.id, "checkbox", meta]),
        value: String(el.checked),
        canWrite: (next) => next === "true" || next === "false",
        write: (next) => {
          el.checked = next === "true";
        },
      };
    }
    return text(el, meta);
  }
  if (el instanceof HTMLTextAreaElement) return text(el, meta);
  return editable(el, meta);
}
export async function identify(s: Snapshot): Promise<Field> {
  const [fingerprint, context] = await Promise.all([
    digest(s.identity),
    s.context ? digest(s.context) : undefined,
  ]);
  return field.parse({ id: s.element.id, kind: s.kind, fingerprint, context });
}
export function stillCurrent(state: Snapshot, value = state.value): boolean {
  const fresh = snapshot(state.element);
  return (
    !!fresh &&
    fresh.element === state.element &&
    fresh.identity === state.identity &&
    fresh.context === state.context &&
    fresh.value === value
  );
}
