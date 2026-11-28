import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readPortConfig, createPortStore } from "./emulatorPorts.js";

let dir, file;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "pf-ports-"));
  file = join(dir, "ports.json");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("readPortConfig: defaults", () => {
  const c = readPortConfig({});
  assert.equal(c.min, 5554); assert.equal(c.max, 5584); assert.equal(c.gpu, "auto");
  assert.match(c.file, /\.phone-farm[\\/]emulator-ports\.json$/);
});
test("readPortConfig: env custom", () => {
  const c = readPortConfig({ PF_EMU_PORT_MIN: "9000", PF_EMU_PORT_MAX: "9100", PF_EMU_GPU: "host", PF_EMU_PORTS_FILE: "/x/p.json" });
  assert.deepEqual(c, { min: 9000, max: 9100, gpu: "host", file: "/x/p.json" });
});
for (const [env, re] of [
  [{ PF_EMU_PORT_MIN: "abc" }, /PF_EMU_PORT_MIN/],
  [{ PF_EMU_PORT_MIN: "5555" }, /PF_EMU_PORT_MIN/],
  [{ PF_EMU_PORT_MAX: "5585" }, /PF_EMU_PORT_MAX/],
  [{ PF_EMU_PORT_MIN: "6000", PF_EMU_PORT_MAX: "5600" }, /PF_EMU_PORT_MIN.*PF_EMU_PORT_MAX|PF_EMU_PORT_MAX.*PF_EMU_PORT_MIN/],
  [{ PF_EMU_PORT_MIN: "1000" }, /PF_EMU_PORT_MIN/],
  [{ PF_EMU_PORT_MAX: "65536" }, /PF_EMU_PORT_MAX/],
]) test(`readPortConfig inválido ${JSON.stringify(env)}`, () => assert.throws(() => readPortConfig(env), re));

test("assign: sequencial e fixo", () => {
  const s = createPortStore({ min: 5554, max: 5584, file });
  assert.equal(s.assign("A"), 5554); assert.equal(s.assign("B"), 5556); assert.equal(s.assign("A"), 5554);
});
test("persiste e recarrega", () => {
  createPortStore({ min: 5554, max: 5584, file }).assign("A");
  assert.equal(createPortStore({ min: 5554, max: 5584, file }).get("A"), 5554);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { A: 5554 });
});
test("faixa cheia", () => {
  const s = createPortStore({ min: 5554, max: 5556, file });
  s.assign("A"); s.assign("B");
  assert.throws(() => s.assign("C"), { message: "sem porta livre na faixa 5554–5556 — aumente PF_EMU_PORT_MAX" });
});
test("AVD apagado libera porta", () => {
  const s = createPortStore({ min: 5554, max: 5556, file });
  s.assign("A"); s.assign("B");
  assert.equal(s.assign("C", ["B", "C"]), 5554);
  assert.equal(s.get("A"), undefined);
});
test("porta fora da faixa nova é mantida", () => {
  createPortStore({ min: 5554, max: 5584, file }).assign("A");
  const s = createPortStore({ min: 9000, max: 9010, file });
  assert.equal(s.get("A"), 5554); assert.equal(s.assign("B"), 9000);
});
test("JSON corrompido: erro e arquivo intacto", () => {
  writeFileSync(file, "{oops");
  assert.throws(() => createPortStore({ min: 5554, max: 5584, file }), (e) => e.message.includes(file));
  assert.equal(readFileSync(file, "utf8"), "{oops");
});
test("cria pasta inexistente", () => {
  const deep = join(dir, "a", "b", "ports.json");
  createPortStore({ min: 5554, max: 5584, file: deep }).assign("A");
  assert.ok(existsSync(deep));
});
