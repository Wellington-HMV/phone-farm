import { test, mock, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { promisify } from "node:util";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const state = { devices: [], names: {}, avds: [], listFails: false };
const spawned = [];
let nextSpawnExit = null; // { code } | { error }

function fakeExecFile() {}
fakeExecFile[promisify.custom] = async (_cmd, args) => {
  if (args[0] === "-list-avds") {
    if (state.listFails) throw new Error("emulator quebrado");
    return { stdout: state.avds.join("\n") + "\n" };
  }
  if (args[0] === "devices") {
    return { stdout: "List of devices attached\n" + state.devices.map((s) => `${s}\tdevice`).join("\n") + "\n" };
  }
  if (args[0] === "-s" && args[2] === "emu" && args[3] === "avd" && args[4] === "name") {
    return { stdout: `${state.names[args[1]]}\nOK\n` };
  }
  if (args[0] === "-s" && args[2] === "emu" && args[3] === "kill") {
    state.devices = state.devices.filter((s) => s !== args[1]);
    return { stdout: "OK\n" };
  }
  throw new Error("cmd inesperado " + args.join(" "));
};

function fakeSpawn(_cmd, args) {
  const proc = new EventEmitter();
  proc.kill = () => {};
  proc.stdin = { write() {}, end() {} };
  proc.stderr = new EventEmitter();
  if (!Array.isArray(args)) {
    // avdmanager (spawn com shell)
    setImmediate(() => proc.emit("exit", 0));
    return proc;
  }
  spawned.push(args);
  const cfg = nextSpawnExit;
  nextSpawnExit = null;
  if (cfg) setImmediate(() => (cfg.error ? proc.emit("error", cfg.error) : proc.emit("exit", cfg.code)));
  return proc;
}

mock.module("node:child_process", { namedExports: { execFile: fakeExecFile, spawn: fakeSpawn } });
mock.module(new URL("./adbPath.js", import.meta.url).href, { namedExports: { sdkRoot: () => "C:/fake-sdk" } });

const { createEmulatorManager } = await import(new URL("./emulators.js", import.meta.url).href);
const { createPortStore } = await import(new URL("./emulatorPorts.js", import.meta.url).href);

let store;
beforeEach(() => {
  state.devices = [];
  state.names = {};
  state.avds = [];
  state.listFails = false;
  spawned.length = 0;
  nextSpawnExit = null;
  const dir = mkdtempSync(join(tmpdir(), "pf-emu-"));
  store = createPortStore({ min: 5554, max: 5584, file: join(dir, "ports.json") });
});

const mk = (extra = {}) => createEmulatorManager({ ports: store, gpu: "auto", bootGraceMs: 20, ...extra });

test("start usa porta do store e -gpu configurado", async () => {
  const emu = mk({ gpu: "host" });
  state.avds = ["A"];
  const r = await emu.start("A");
  assert.deepEqual(r, { name: "A", port: 5554, serial: "emulator-5554" });
  const args = spawned.at(-1);
  assert.equal(args[args.indexOf("-port") + 1], "5554");
  assert.equal(args[args.indexOf("-gpu") + 1], "host");
});

test("porta fixa após stop/start", async () => {
  const emu = mk();
  state.avds = ["A", "B"];
  assert.equal((await emu.start("A")).port, 5554);
  assert.equal((await emu.start("B")).port, 5556);
  await emu.stop("A");
  assert.equal((await emu.start("A")).port, 5554);
});

test("porta ocupada por outro AVD", async () => {
  const emu = mk();
  state.avds = ["A", "X"];
  store.assign("A");
  state.devices = ["emulator-5554"];
  state.names = { "emulator-5554": "X" };
  await assert.rejects(emu.start("A"), /porta 5554 ocupada por X/);
  assert.equal(spawned.length, 0);
});

test("AVD já rodando externo: sem spawn e sem consumir slot", async () => {
  const emu = mk();
  state.avds = ["A"];
  state.devices = ["emulator-5600"];
  state.names = { "emulator-5600": "A" };
  assert.deepEqual(await emu.start("A"), { name: "A", port: 5600, serial: "emulator-5600" });
  assert.equal(spawned.length, 0);
  assert.equal(store.get("A"), undefined);
});

test("cliques duplos: um spawn", async () => {
  const emu = mk();
  state.avds = ["A"];
  const [a, b] = await Promise.all([emu.start("A"), emu.start("A")]);
  assert.equal(spawned.length, 1);
  assert.deepEqual(a, b);
});

test("saída precoce vira erro", async () => {
  const emu = mk();
  state.avds = ["A"];
  nextSpawnExit = { code: 1 };
  await assert.rejects(emu.start("A"), /emulador A saiu ao iniciar \(porta 5554, código 1\)/);
  assert.equal(emu.runningList().length, 0);
});

test("erro do spawn (ENOENT) vira erro com a mensagem", async () => {
  const emu = mk();
  state.avds = ["A"];
  nextSpawnExit = { error: new Error("spawn emulator ENOENT") };
  await assert.rejects(emu.start("A"), /spawn emulator ENOENT/);
  assert.equal(emu.runningList().length, 0);
});

test("create atribui porta e devolve { ok, name, port }", async () => {
  const emu = mk();
  state.avds = ["Novo"];
  assert.deepEqual(await emu.create("Novo"), { ok: true, name: "Novo", port: 5554 });
  assert.equal(store.get("Novo"), 5554);
});

test("statusList inclui port", async () => {
  const emu = mk();
  state.avds = ["A", "B"];
  store.assign("A");
  assert.deepEqual(await emu.statusList(), [
    { name: "A", running: false, serial: null, port: 5554 },
    { name: "B", running: false, serial: null, port: null },
  ]);
});

// Mesmo fluxo de server/src/manager.js (poll a cada 2s)
async function managerPoll(emu) {
  const serials = [...state.devices];
  await emu.ensureNames(serials);
  return serials.map((s) => emu.nameOf(s));
}

test("porta reciclada: start do outro AVD limpa o nome em cache", async () => {
  const emu = mk();
  state.avds = ["AVD-A", "AVD-B"];
  await emu.start("AVD-A");
  state.devices = ["emulator-5554"];
  state.names = { "emulator-5554": "AVD-A" };
  assert.deepEqual(await managerPoll(emu), ["AVD-A"]);
  await emu.stop("AVD-A"); // some do adb; cache ainda guarda AVD-A até o próximo poll
  store.assign("AVD-B", ["AVD-B"]); // AVD-A fora da lista viva -> AVD-B herda 5554
  assert.equal(store.get("AVD-B"), 5554);
  await emu.start("AVD-B");
  state.devices = ["emulator-5554"];
  state.names = { "emulator-5554": "AVD-B" };
  assert.deepEqual(await managerPoll(emu), ["AVD-B"]);
});

test("ensureNames remove do cache serials fora da lista (porta some e volta)", async () => {
  const emu = mk();
  state.devices = ["emulator-5556"];
  state.names = { "emulator-5556": "AVD-A" };
  await managerPoll(emu);
  state.devices = [];
  await managerPoll(emu);
  state.devices = ["emulator-5556"];
  state.names = { "emulator-5556": "AVD-B" };
  assert.deepEqual(await managerPoll(emu), ["AVD-B"]);
});

test("-list-avds falhando não apaga mapeamentos existentes (start)", async () => {
  const emu = mk();
  store.assign("A"); // 5554
  store.assign("B"); // 5556
  state.listFails = true;
  assert.equal((await emu.start("C")).port, 5558);
  assert.equal(store.get("A"), 5554);
  assert.equal(store.get("B"), 5556);
});

test("-list-avds falhando não apaga mapeamentos existentes (create)", async () => {
  const emu = mk();
  store.assign("A");
  state.listFails = true;
  assert.deepEqual(await emu.create("Novo"), { ok: true, name: "Novo", port: 5556 });
  assert.equal(store.get("A"), 5554);
});
