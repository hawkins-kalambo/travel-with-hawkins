import assert from "node:assert/strict";
import test, { mock } from "node:test";

let limited = false;
let sent: { html: string }[] = [];
mock.module("@/lib/clientIp", { exports: { getClientIp: () => "203.0.113.1" } });
mock.module("@/lib/rateLimit", { exports: { isRateLimited: async () => limited } });
mock.module("@/lib/resend", {
  exports: {
    sendEmail: async (mail: { html: string }) => {
      sent.push(mail);
      return { success: true };
    },
  },
});
const { POST } = await import("./route.ts");
const post = () =>
  POST(new Request("https://example.com/api/contact", {
    method: "POST",
    body: JSON.stringify({ name: "<img src=x>", email: "a@example.com", subject: "Hi", message: "Hello" }),
  }));

test("a message is sent with its text made safe", async () => {
  assert.equal((await post()).status, 200);
  assert.ok(sent[0].html.includes("&lt;img src=x&gt;"));
});

test("too many messages are refused and not sent", async () => {
  limited = true;
  sent = [];
  assert.equal((await post()).status, 429);
  assert.equal(sent.length, 0);
});
