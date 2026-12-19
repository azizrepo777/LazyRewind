import { generateKey, seal, unseal } from "../packages/core/vault";
import { difference, adjacent } from "../packages/core";
import { expect, it } from "vitest";
import {
  append,
  draft,
  safeMetadata,
  latest,
  message,
  revision,
  type Revision,
} from "../packages/core";
it.each([
  "password",
  "OTP",
  "one-time-code",
  "card holder",
  "cc-number",
  "security code",
  "api_key",
  "sessionId",
  "auth token",
  "cvc",
  "cvv",
  "pin",
])("rejects %s", (v) => expect(safeMetadata(v)).toBe(false));
it.each(["4111 1111 1111 1111", "123456", "Bearer example", "token=abc"])(
  "filters risky values %s",
  (v) => expect(draft.safeParse(v).success).toBe(false),
);
it("rejects unknown operations and extra data", () => {
  expect(message.safeParse({ type: "erase" }).success).toBe(false);
  expect(
    message.safeParse({ type: "lookup", page: "a".repeat(64), extra: true })
      .success,
  ).toBe(false);
});
it("orders and bounds immutable revisions", () => {
  let rows: Revision[] = [];
  for (let i = 1; i < 500; i++) {
    const change = {
      field: { id: "field" + (i % 2), fingerprint: String(i % 2).repeat(64) },
      value: "edit " + i,
    };
    const old = rows;
    rows = append(rows, change, 1);
    expect(rows[0]?.sequence).toBe(i);
    expect(old[0]?.sequence).toBe(i === 1 ? undefined : i - 1);
    expect(append(rows, change, 2)).toBe(rows);
  }
  expect(rows.length).toBe(100);
  expect(latest(revision.array().parse(rows)).map((r) => r.sequence)).toEqual([
    499, 498,
  ]);
});
it("reconstructs both sides without splitting emoji", () => {
  for (const a of ["", "🌑 moon", "abc", "aaaa", "ab"])
    for (const b of ["abc", "🌕 moon", "aa", "", "abcde"]) {
      const d = difference(a, b);
      expect(d.prefix + d.removed + d.suffix).toBe(a);
      expect(d.prefix + d.added + d.suffix).toBe(b);
    }
  expect(difference("🌑", "🌕").removed).toBe("🌑");
});
it("steps only from a unique live match on the same field", () => {
  const make = (value: string, sequence: number, id = "a") =>
    revision.parse({
      field: { id, fingerprint: id.repeat(64) },
      version: 1,
      time: 1,
      value,
      sequence,
    });
  const old = make("one", 1),
    now = make("two", 3),
    next = make("three", 4);
  const rows = [next, now, make("other", 2, "b"), old];
  expect(adjacent(rows, now, "two")).toEqual({ older: old, newer: next });
  expect(adjacent(rows, now, "unknown")).toBeUndefined();
  expect(adjacent([make("two", 5), ...rows], now, "two")).toBeUndefined();
});
it("authenticates encrypted history and binds it to its owner and page", async () => {
  const key = await generateKey();
  expect(key.extractable).toBe(false);
  const rows = append(
    [],
    { field: { id: "title", fingerprint: "a".repeat(64) }, value: "my draft" },
    10,
  );
  const a = await seal(key, "site", "page", rows),
    b = await seal(key, "site", "page", rows);
  expect(a.iv).not.toEqual(b.iv);
  expect(await unseal(key, "site", "page", a)).toEqual(rows);
  await expect(unseal(key, "other", "page", a)).rejects.toThrow();
  await expect(unseal(key, "site", "other", a)).rejects.toThrow();
  await expect(
    unseal(await generateKey(), "site", "page", a),
  ).rejects.toThrow();
  new Uint8Array(a.cipher).fill(0);
  await expect(unseal(key, "site", "page", a)).rejects.toThrow();
});
