import { expect, test } from "vitest";
import { constantTimeEqual, signRequest, verifyRequest } from "./hmac";

// Computed independently:
//   printf '%s' '1700000000.{"asOf":"2026-12-13"}' | openssl dgst -sha256 -hmac 'test-n8n-to-convex-secret'
const secret = "test-n8n-to-convex-secret";
const timestamp = "1700000000";
const rawBody = '{"asOf":"2026-12-13"}';
const signature = "7a2e1bbca73feb9a9738a950eefced0f07b99ef82f98694b3505a4deb8bd2ef1";

test("signs `${timestamp}.${rawBody}` as lowercase hex HMAC-SHA256", async () => {
  expect(await signRequest(secret, timestamp, rawBody)).toBe(signature);
});

test("accepts a valid signature within five minutes either way", async () => {
  for (const nowSeconds of [1700000000 - 300, 1700000000, 1700000000 + 300]) {
    expect(await verifyRequest({ secret, timestamp, signature, rawBody, nowSeconds })).toEqual({ ok: true });
  }
  expect(
    await verifyRequest({ secret, timestamp, signature: signature.toUpperCase(), rawBody, nowSeconds: 1700000000 }),
  ).toEqual({ ok: true });
});

test.each([
  ["stale_timestamp", { nowSeconds: 1700000301 }],
  ["stale_timestamp", { nowSeconds: 1699999699 }],
  ["bad_signature", { rawBody: '{"asOf":"2026-12-14"}' }],
  ["bad_signature", { secret: "another-secret" }],
  ["bad_signature", { timestamp: "1700000001", nowSeconds: 1700000001 }],
  ["bad_signature", { signature: signature.slice(0, 63) }],
  ["missing_headers", { signature: null }],
  ["missing_headers", { timestamp: null }],
  ["bad_timestamp", { timestamp: "1.7e9" }],
  ["no_secret", { secret: "" }],
] as const)("rejects with %s", async (reason, override) => {
  const input = { secret, timestamp, signature, rawBody, nowSeconds: 1700000000, ...override };
  expect(await verifyRequest(input)).toEqual({ ok: false, reason });
});

test("constantTimeEqual compares whole strings", () => {
  expect(constantTimeEqual("abc", "abc")).toBe(true);
  expect(constantTimeEqual("abc", "abd")).toBe(false);
  expect(constantTimeEqual("abc", "abcd")).toBe(false);
});
