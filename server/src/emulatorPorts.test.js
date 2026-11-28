import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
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
  assert.deepEqual(c, { min: 9000, max: 9100, gpu: "host", file: resolve("/x/p.json") });
});
test("readPortConfig: PF_EMU_PORTS_FILE relativo vira absoluto", () => {
  const c = readPortConfig({ PF_EMU_PORTS_FILE: "rel/p.json" });
  assert.equal(c.file, resolve("rel/p.json"));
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

const cfg = () => ({ min: 5554, max: 5584, file });

test("assign: falha ao salvar não deixa porta em memória", () => {
  writeFileSync(join(dir, "blocker"), "x");
  const s = createPortStore({ min: 5554, max: 5584, file: join(dir, "blocker", "sub", "ports.json") });
  assert.throws(() => s.assign("A"));
  assert.equal(s.get("A"), undefined);
  assert.deepEqual(s.all(), {});
  assert.throws(() => s.assign("A")); // retry não devolve porta não salva
});
test("nomes que coincidem com chaves de Object.prototype", () => {
  const s = createPortStore(cfg());
  assert.equal(s.get("constructor"), undefined);
  assert.equal(s.get("__proto__"), undefined);
  assert.equal(typeof s.assign("constructor"), "number");
  assert.equal(typeof s.assign("__proto__"), "number");
  assert.equal(s.get("constructor"), 5554);
  const s2 = createPortStore(cfg());
  assert.equal(s2.get("constructor"), 5554);
});
for (const [label, content] of [
  ["porta string", '{"A":"5554"}'],
  ["porta ímpar", '{"A":5555}'],
  ["porta fora do intervalo (baixa)", '{"A":1000}'],
  ["porta fora do intervalo (alta)", '{"A":65536}'],
  ["porta não inteira", '{"A":5554.5}'],
  ["porta duplicada", '{"A":5554,"B":5554}'],
]) test(`arquivo inválido: ${label} -> erro com o caminho e arquivo intacto`, () => {
  writeFileSync(file, content);
  assert.throws(() => createPortStore(cfg()), (e) => e.message.includes(file));
  assert.equal(readFileSync(file, "utf8"), content);
});
test("arquivo com BOM UTF-8 carrega", () => {
  writeFileSync(file, "\uFEFF" + JSON.stringify({ A: 5556 }));
  assert.equal(createPortStore(cfg()).get("A"), 5556);
});
test("assign: busyPorts são ignoradas e não salvas", () => {
  const s = createPortStore(cfg());
  assert.equal(s.assign("A", undefined, [5554, 5556]), 5558);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { A: 5558 });
  assert.equal(s.assign("B", undefined, new Set([5560])), 5554);
});
test("assign: busyPorts não afetam porta já salva", () => {
  const s = createPortStore(cfg());
  s.assign("A");
  assert.equal(s.assign("A", undefined, [5554]), 5554);
});
