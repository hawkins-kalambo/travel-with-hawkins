import assert from "node:assert/strict";
import test, { afterEach, beforeEach, mock } from "node:test";

const warnings: { message: string; meta?: Record<string, unknown> }[] = [];
mock.module("@/lib/logger", { exports: { logWarn: (message: string, meta?: Record<string, unknown>) => warnings.push({ message, meta }), logError() {}, logInfo() {} } });

const { postChatCompletion, checkAiServices } = await import("./chatClient.ts");

type Call = { url: string; auth: string; model: string; effort?: string };
let calls: Call[];
let answers: Array<() => Response | Promise<Response>>;
const realFetch = globalThis.fetch;
const ENV_KEYS = ["GEMINI_API_KEY", "GEMINI_MODEL", "WHATSAPP_AI_PROVIDER", "WHATSAPP_AI_BASE_URL", "WHATSAPP_AI_API_KEY", "WHATSAPP_AI_MODEL"];
const saved: Record<string, string | undefined> = {};

const payload = { temperature: 0, max_tokens: 50, messages: [{ role: "user" as const, content: "hi" }] };
const reply = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

beforeEach(() => {
  for (const key of ENV_KEYS) { saved[key] = process.env[key]; delete process.env[key]; }
  process.env.WHATSAPP_AI_PROVIDER = "groq";
  process.env.WHATSAPP_AI_BASE_URL = "https://api.groq.com/openai/v1";
  process.env.WHATSAPP_AI_API_KEY = "gsk_groqkey";
  process.env.WHATSAPP_AI_MODEL = "openai/gpt-oss-20b";
  calls = [];
  answers = [];
  warnings.length = 0;
  (globalThis as { fetch: unknown }).fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, auth: String((init.headers as Record<string, string>).Authorization), model: JSON.parse(String(init.body)).model, effort: JSON.parse(String(init.body)).reasoning_effort });
    const next = answers.shift();
    if (!next) throw new Error("unexpected call");
    return next();
  }) as unknown;
});
afterEach(() => {
  (globalThis as { fetch: unknown }).fetch = realFetch;
  for (const key of ENV_KEYS) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
});

test("with a Gemini key, Gemini answers first with the default model", async () => {
  process.env.GEMINI_API_KEY = "AIzaTestKey";
  answers.push(() => reply("hello"));
  const result = await postChatCompletion("test", payload, 1_000);
  assert.equal(result.status, "ok");
  assert.equal(result.status === "ok" && result.provider, "gemini");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
  assert.equal(calls[0].auth, "Bearer AIzaTestKey");
  assert.equal(calls[0].model, "gemini-3.5-flash-lite");
  assert.equal(calls[0].effort, "minimal");
});

test("GEMINI_MODEL picks another Gemini model", async () => {
  process.env.GEMINI_API_KEY = "AIzaTestKey";
  process.env.GEMINI_MODEL = "gemini-3.1-flash-lite";
  answers.push(() => reply("hello"));
  await postChatCompletion("test", payload, 1_000);
  assert.equal(calls[0].model, "gemini-3.1-flash-lite");
});

test("when Gemini is over its free limit, Groq answers instead", async () => {
  process.env.GEMINI_API_KEY = "AIzaTestKey";
  answers.push(() => new Response(JSON.stringify([{ error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Quota exceeded for key AIzaTestKey1234567890abcdef" } }]), { status: 429 }));
  answers.push(() => reply("from groq"));
  const result = await postChatCompletion("test", payload, 1_000);
  assert.equal(result.status === "ok" && result.provider, "groq");
  assert.deepEqual(calls.map((c) => c.auth), ["Bearer AIzaTestKey", "Bearer gsk_groqkey"]);
  // The refusal is logged with the provider, and the key is never written to the log.
  assert.equal(warnings[0].meta?.provider, "gemini");
  assert.equal(warnings[0].meta?.status, 429);
  assert.ok(!JSON.stringify(warnings).includes("AIzaTestKey1234567890abcdef"));
});

test("a network failure on Gemini also falls back", async () => {
  process.env.GEMINI_API_KEY = "AIzaTestKey";
  answers.push(() => { throw new TypeError("fetch failed"); });
  answers.push(() => reply("from groq"));
  const result = await postChatCompletion("test", payload, 1_000);
  assert.equal(result.status === "ok" && result.provider, "groq");
});

test("both refusing gives a plain failure", async () => {
  process.env.GEMINI_API_KEY = "AIzaTestKey";
  answers.push(() => new Response("{}", { status: 500 }));
  answers.push(() => new Response("{}", { status: 401 }));
  assert.deepEqual(await postChatCompletion("test", payload, 1_000), { status: "failed" });
});

test("without a Gemini key, the old Groq setup is used as before", async () => {
  answers.push(() => reply("from groq"));
  const result = await postChatCompletion("test", payload, 1_000);
  assert.equal(result.status === "ok" && result.provider, "groq");
  assert.equal(calls[0].url, "https://api.groq.com/openai/v1/chat/completions");
  // Groq never gets Gemini's thinking setting.
  assert.equal(calls[0].effort, undefined);
});

test("a broken Groq setup doesn't stop Gemini", async () => {
  process.env.GEMINI_API_KEY = "AIzaTestKey";
  delete process.env.WHATSAPP_AI_API_KEY;
  answers.push(() => reply("hello"));
  const result = await postChatCompletion("test", payload, 1_000);
  assert.equal(result.status === "ok" && result.provider, "gemini");
});

test("nothing set up: unconfigured, no request", async () => {
  delete process.env.WHATSAPP_AI_PROVIDER;
  assert.deepEqual(await postChatCompletion("test", payload, 1_000), { status: "unconfigured" });
  assert.equal(calls.length, 0);
});

test("the health check reports each service without keys or replies", async () => {
  process.env.GEMINI_API_KEY = "AIzaTestKey";
  // Both services are asked at the same time; answer by address.
  (globalThis as { fetch: unknown }).fetch = (async (url: string) =>
    url.includes("googleapis") ? reply('{"ok":true}') : new Response(JSON.stringify({ error: { code: "model_not_found", message: "no such model" } }), { status: 404 })) as unknown;
  const result = await checkAiServices();
  assert.equal(result.configured, true);
  assert.deepEqual(result.services.map((s) => [s.provider, s.ok, s.status]), [["gemini", true, 200], ["groq", false, 404]]);
  assert.equal(result.services[1].code, "model_not_found");
  assert.ok(!JSON.stringify(result).includes("AIzaTestKey"));
});
