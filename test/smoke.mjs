import { spawn } from "node:child_process";
import assert from "node:assert/strict";

const proc = spawn(process.execPath, ["dist/index.js"], { stdio: ["pipe", "pipe", "pipe"] });
let buf = "";
const responses = [];

proc.stdout.on("data", (c) => {
  buf += c.toString();
  const lines = buf.split("\n");
  buf = lines.pop();
  for (const l of lines) if (l.trim()) responses.push(JSON.parse(l));
});
proc.stderr.on("data", (c) => process.stderr.write(c));

const sampleBirth = {
  year: 1995, month: 6, day: 15, hour: 14, minute: 30,
  gender: "female", longitude: 121.56, latitude: 25.03, utcOffsetHours: 8,
};

const calls = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: {} },
  { jsonrpc: "2.0", method: "notifications/initialized" },
  { jsonrpc: "2.0", id: 2, method: "tools/list" },
  { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "calculate_true_solar_time", arguments: sampleBirth } },
  { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "calculate_bazi", arguments: sampleBirth } },
  { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "calculate_ziwei", arguments: { ...sampleBirth, locale: "en" } } },
  { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "calculate_natal_chart", arguments: sampleBirth } },
  { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "calculate_human_design", arguments: { ...sampleBirth, locale: "en" } } },
  { jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "calculate_vedic", arguments: { ...sampleBirth, locale: "en" } } },
  { jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "calculate_sukuyo", arguments: { year: 1995, month: 6, day: 15, locale: "en" } } },
  { jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "calculate_compatibility", arguments: { personA: sampleBirth, personB: { ...sampleBirth, year: 1993, month: 11, day: 8, gender: "male" }, lens: "couple" } } },
  { jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "calibrate_birth_time", arguments: { ...sampleBirth, events: [{ year: 2021, type: "breakthrough" }], locale: "en" } } },
  { jsonrpc: "2.0", id: 12, method: "tools/call", params: { name: "calculate_bzti", arguments: { ...sampleBirth, locale: "en" } } },
  { jsonrpc: "2.0", id: 13, method: "tools/call", params: { name: "check_huangli_almanac", arguments: { date: "2027-02-14", purpose: "wedding", locale: "en" } } },
  { jsonrpc: "2.0", id: 14, method: "tools/call", params: { name: "check_tai_sui", arguments: { birthYear: 1995, locale: "en" } } },
  { jsonrpc: "2.0", id: 15, method: "tools/call", params: { name: "draw_tarot", arguments: { spread: "three_card", question: "2027 career" } } },
];

for (const c of calls) proc.stdin.write(JSON.stringify(c) + "\n");
proc.stdin.end();

proc.on("close", (code) => {
  assert.equal(code, 0, "MCP process exited non-zero");
  assert.equal(responses.length, 15, "Expected 15 JSON-RPC responses (notifications must stay silent)");
  const list = responses.find((r) => r.id === 2);
  assert.equal(list?.result?.tools?.length, 13, "Expected 13 tools");
  for (let id = 3; id <= 15; id++) {
    const r = responses.find((x) => x.id === id);
    assert.ok(r?.result && !r.result.isError && r.result.content?.[0]?.text, `Tool call id=${id} failed`);
  }
  console.log("PASS: 13/13 deterministic MCP tools verified.");
});
