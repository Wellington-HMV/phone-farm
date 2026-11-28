// Emulator Manager — sobe/derruba emuladores Android (AVD) locais como processos.
// Cada AVD tem uma porta console fixa (persistida em emulatorPorts.js) e aparece no
// `adb devices` como emulator-<porta>.

import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { sdkRoot } from "./adbPath.js";
import { readPortConfig, createPortStore } from "./emulatorPorts.js";

const execP = promisify(execFile);

const SDK = sdkRoot();
const isWin = process.platform === "win32";
const EMULATOR = SDK ? join(SDK, "emulator", isWin ? "emulator.exe" : "emulator") : "emulator";
const ADB = SDK ? join(SDK, "platform-tools", isWin ? "adb.exe" : "adb") : "adb";
const AVDMANAGER = SDK
  ? join(SDK, "cmdline-tools", "latest", "bin", isWin ? "avdmanager.bat" : "avdmanager")
  : "avdmanager";

// Pacote de system-image usado p/ criar AVDs novos (detectado em sdkAvailable()).
let DEFAULT_PKG = "system-images;android-35;google_apis_playstore;x86_64";
let DEFAULT_DEVICE = "pixel_7";

// Perfis de device oferecidos no provisionamento (ids do avdmanager).
export const DEVICE_PROFILES = [
  { id: "pixel_7", label: "Pixel 7" },
  { id: "pixel_6", label: "Pixel 6" },
  { id: "pixel_5", label: "Pixel 5" },
  { id: "pixel_4", label: "Pixel 4" },
  { id: "pixel_tablet", label: "Pixel Tablet" },
  { id: "Nexus 5", label: "Nexus 5" },
];

const API_TO_VER = { 36: "16", 35: "15", 34: "14", 33: "13", 32: "12L", 31: "12", 30: "11", 29: "10" };

export function sdkAvailable() {
  return Boolean(SDK) && existsSync(EMULATOR);
}

/** system-images instaladas no SDK → opções p/ criar AVD. */
export function listImages() {
  const root = SDK ? join(SDK, "system-images") : "";
  if (!root || !existsSync(root)) return [];
  const out = [];
  for (const plat of safeDirs(root)) {
    const api = Number((plat.match(/android-(\d+)/) || [])[1]) || 0;
    for (const tag of safeDirs(join(root, plat))) {
      for (const abi of safeDirs(join(root, plat, tag))) {
        const play = /playstore/i.test(tag); // imagem com Google Play / GMS
        out.push({
          pkg: `system-images;${plat};${tag};${abi}`,
          api,
          tag,
          abi,
          play,
          label: `Android ${API_TO_VER[api] || "?"} · ${tag} · ${abi}${play ? " (Play)" : ""}`,
        });
      }
    }
  }
  // sem-Play (AOSP/google_apis) primeiro → default comercial limpo; depois por API desc
  return out.sort((a, b) => Number(a.play) - Number(b.play) || b.api - a.api);
}

/** Pacote default p/ criar AVD: prefere imagem SEM Play Store (uso comercial limpo). */
function defaultPkg() {
  const imgs = listImages();
  return (imgs.find((i) => !i.play) || imgs[0])?.pkg || DEFAULT_PKG;
}

function safeDirs(p) {
  try {
    return readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
}

export function createEmulatorManager({ ports, gpu, bootGraceMs = 3000 } = {}) {
  if (!ports) {
    const cfg = readPortConfig(); // config inválida lança aqui -> servidor não sobe
    ports = createPortStore(cfg);
    gpu = gpu ?? cfg.gpu;
  }
  gpu = gpu || "auto";
  const pending = new Map(); // avdName -> Promise do start em andamento
  const running = new Map(); // avdName -> { proc, port, serial, startedAt }
  const nameCache = new Map(); // serial -> nome do AVD (não muda; cacheado)

  async function listAvds() {
    try {
      const { stdout } = await execP(EMULATOR, ["-list-avds"], { timeout: 8000 });
      return stdout.split("\n").map((s) => s.trim()).filter(Boolean);
    } catch {
      return [];
    }
  }

  /** Como listAvds, mas devolve undefined em falha (assign então não poda o mapa). */
  async function listAvdsOrUndefined() {
    try {
      const { stdout } = await execP(EMULATOR, ["-list-avds"], { timeout: 8000 });
      return stdout.split("\n").map((s) => s.trim()).filter(Boolean);
    } catch {
      return undefined;
    }
  }

  function start(name) {
    const e = running.get(name);
    if (e) return Promise.resolve({ name, port: e.port, serial: e.serial });
    if (pending.has(name)) return pending.get(name);
    const p = doStart(name).finally(() => pending.delete(name));
    pending.set(name, p);
    return p;
  }

  async function doStart(name) {
    // já rodando fora do nosso controle: não sobe de novo nem consome slot de porta
    const live = await avdSerials();
    const external = live[name];
    if (external) return { name, port: Number(external.split("-")[1]), serial: external };

    // porta nova: evita também as já vivas no adb (ex.: emuladores iniciados por versão antiga)
    const port = ports.get(name) ?? ports.assign(name, await listAvdsOrUndefined(), await livePorts());
    const serial = `emulator-${port}`;
    const other = Object.keys(live).find((n) => live[n] === serial);
    if (other) throw new Error(`porta ${port} ocupada por ${other} — pare-o antes de iniciar ${name}`);

    nameCache.delete(serial); // porta pode ter sido usada por outro AVD antes
    const args = [
      "-avd", name,
      "-port", String(port),
      "-qt-hide-window", // janela oculta (não -no-window): permite GPU real, -no-window força software
      "-no-boot-anim",
      "-no-snapshot",
      "-no-audio",
      "-gpu", gpu,
    ];
    const proc = spawn(EMULATOR, args, { detached: false, stdio: "ignore", windowsHide: true });
    const entry = { proc, port, serial, startedAt: Date.now(), name };
    running.set(name, entry);
    const forget = () => { if (running.get(name) === entry) running.delete(name); };
    proc.on("exit", forget);

    // janela de graça: saída/erro logo ao iniciar vira falha clara
    await new Promise((resolve, reject) => {
      const to = setTimeout(done, bootGraceMs);
      function done(err) {
        clearTimeout(to);
        proc.off("exit", onExit);
        proc.off("error", onError);
        if (err) { forget(); reject(err); } else resolve();
      }
      const onExit = (code) => done(new Error(`emulador ${name} saiu ao iniciar (porta ${port}, código ${code})`));
      const onError = (e) => done(new Error(`emulador ${name} falhou ao iniciar (porta ${port}): ${e.message}`));
      proc.on("exit", onExit);
      proc.on("error", onError);
    });
    return { name, port, serial };
  }

  async function stop(name) {
    const e = running.get(name);
    // resolve serial: rastreado por nós, ou externo (via adb emu avd name)
    const serial = e?.serial || (await avdSerials())[name];
    if (!serial) return { ok: false, error: "não está rodando" };
    try {
      await execP(ADB, ["-s", serial, "emu", "kill"], { timeout: 5000 }); // desligamento limpo
    } catch {
      try { e?.proc?.kill(); } catch {}
    }
    running.delete(name);
    return { ok: true };
  }

  function create(rawName, { pkg, device } = {}) {
    // sanitiza nome (sem injeção no shell)
    const name = String(rawName).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 40);
    if (!name) return Promise.reject(new Error("nome inválido"));
    const k = pkg || defaultPkg(); // sem pkg → prefere imagem sem Play (AOSP)
    const d = device || DEFAULT_DEVICE;

    // avdmanager.bat no Windows precisa de shell; comando em string com pacote entre
    // aspas (os ';' do pacote são separadores no cmd se não escapados). Responde "no"
    // ao prompt "custom hardware profile?" via stdin.
    return new Promise((resolve, reject) => {
      const cmd = `"${AVDMANAGER}" create avd -n "${name}" -k "${k}" -d "${d}" --force`;
      const p = spawn(cmd, { shell: true, windowsHide: true });
      let err = "";
      p.stderr.on("data", (d) => (err += d));
      p.stdin.write("no\n");
      p.stdin.end();
      const to = setTimeout(() => { try { p.kill(); } catch {} reject(new Error("timeout criando AVD")); }, 60000);
      p.on("error", (e) => { clearTimeout(to); reject(e); });
      p.on("exit", (code) => {
        clearTimeout(to);
        if (code === 0) {
          listAvdsOrUndefined().then(
            (avds) => { try { resolve({ ok: true, name, port: ports.assign(name, avds) }); } catch (e) { reject(e); } },
            reject
          );
        } else reject(new Error(err.trim().split("\n").pop() || `avdmanager saiu com código ${code}`));
      });
    });
  }

  function runningList() {
    return [...running.values()].map(({ name, port, serial, startedAt }) => ({
      name, port, serial, startedAt,
    }));
  }

  /** Portas console dos emuladores vivos no adb agora (com ou sem nome resolvido). */
  async function livePorts() {
    try {
      const { stdout } = await execP(ADB, ["devices"], { timeout: 5000 });
      return stdout.split("\n").map((l) => l.match(/^emulator-(\d+)\b/)?.[1]).filter(Boolean).map(Number);
    } catch {
      return [];
    }
  }

  /** Mapa nome-do-AVD -> serial p/ TODOS emuladores no adb (inclui externos). */
  async function avdSerials() {
    const map = {};
    let serials = [];
    try {
      const { stdout } = await execP(ADB, ["devices"], { timeout: 5000 });
      serials = stdout.split("\n").map((l) => l.match(/^(emulator-\d+)\b/)?.[1]).filter(Boolean);
    } catch {
      return map;
    }
    // uma porta/serial pode ser reciclada por outro AVD após o anterior cair —
    // descarta cache de quem não está mais em "adb devices" p/ evitar nome preso.
    const live = new Set(serials);
    for (const cachedSerial of nameCache.keys()) {
      if (!live.has(cachedSerial)) nameCache.delete(cachedSerial);
    }
    await Promise.all(
      serials.map(async (serial) => {
        const name = await nameOfSerial(serial);
        if (name) map[name] = serial;
      })
    );
    return map;
  }

  /** Nome do AVD p/ um serial (cacheado — não muda em runtime). */
  async function nameOfSerial(serial) {
    if (nameCache.has(serial)) return nameCache.get(serial);
    try {
      const { stdout } = await execP(ADB, ["-s", serial, "emu", "avd", "name"], { timeout: 4000 });
      const name = stdout.split("\n").map((s) => s.trim()).filter((s) => s && s !== "OK")[0];
      if (name) nameCache.set(serial, name);
      return name || null;
    } catch {
      return null;
    }
  }

  /** Garante nomes cacheados p/ os serials dados (só consulta os faltantes). */
  async function ensureNames(serials) {
    const keep = new Set(serials);
    for (const cached of nameCache.keys()) if (!keep.has(cached)) nameCache.delete(cached);
    await Promise.all(serials.filter((s) => !nameCache.has(s)).map((s) => nameOfSerial(s)));
  }

  function nameOf(serial) {
    return nameCache.get(serial) || null;
  }

  /** Lista de AVDs com running/serial reconciliados (rastreados + externos). */
  async function statusList() {
    const [avds, map] = await Promise.all([listAvds(), avdSerials()]);
    return avds.map((name) => {
      const serial = map[name] || running.get(name)?.serial || null;
      return { name, running: Boolean(serial), serial, port: ports.get(name) ?? null };
    });
  }

  function isRunning(serial) {
    return [...running.values()].some((r) => r.serial === serial);
  }

  function nameForSerial(serial) {
    for (const r of running.values()) if (r.serial === serial) return r.name;
    return null;
  }

  function stopAll() {
    for (const e of running.values()) { try { e.proc.kill(); } catch {} }
    running.clear();
  }

  return { listAvds, start, stop, create, runningList, statusList, ensureNames, nameOf, isRunning, nameForSerial, stopAll };
}
