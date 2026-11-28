// Porta console fixa por AVD, persistida em disco. Faixa configuravel via env.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

function parsePort(env, name, def) {
  const raw = env[name];
  if (raw === undefined || raw === "") return def;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1024 || n > 65534 || n % 2 !== 0) {
    throw new Error(`${name} inválida (${raw}): use um número par entre 1024 e 65534`);
  }
  return n;
}

export function readPortConfig(env = process.env) {
  const min = parsePort(env, "PF_EMU_PORT_MIN", 5554);
  const max = parsePort(env, "PF_EMU_PORT_MAX", 5584);
  if (min > max) throw new Error(`PF_EMU_PORT_MIN (${min}) não pode ser maior que PF_EMU_PORT_MAX (${max})`);
  return {
    min,
    max,
    gpu: env.PF_EMU_GPU || "auto",
    file: env.PF_EMU_PORTS_FILE ? resolve(env.PF_EMU_PORTS_FILE) : join(homedir(), ".phone-farm", "emulator-ports.json"),
  };
}

export function createPortStore({ min, max, file }) {
  let map = Object.create(null); // sem protótipo: "constructor"/"__proto__" são nomes válidos
  let raw = null;
  try {
    raw = readFileSync(file, "utf8");
  } catch (e) {
    if (e.code !== "ENOENT") throw new Error(`Não foi possível ler ${file}: ${e.message}`);
  }
  if (raw !== null) {
    let parsed;
    try {
      parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
    } catch (e) {
      throw new Error(`JSON inválido em ${file}: ${e.message}`);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`Conteúdo inválido em ${file}: esperado um objeto { avd: porta }`);
    }
    const seen = new Map();
    for (const [k, v] of Object.entries(parsed)) {
      if (!Number.isInteger(v) || v < 1024 || v > 65534 || v % 2 !== 0) {
        throw new Error(`Porta inválida para "${k}" em ${file}: ${JSON.stringify(v)} (esperado par entre 1024 e 65534)`);
      }
      if (seen.has(v)) throw new Error(`Porta ${v} duplicada em ${file}: "${seen.get(v)}" e "${k}"`);
      seen.set(v, k);
    }
    map = Object.assign(Object.create(null), parsed);
  }

  function save(data) {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2));
    renameSync(tmp, file);
  }

  return {
    get: (name) => map[name],
    all: () => ({ ...map }),
    /** busyPorts: portas vivas no adb agora — não são escolhidas (nem gravadas). */
    assign(name, liveAvds, busyPorts) {
      if (map[name] !== undefined) return map[name];
      // trabalha numa cópia: se save() falhar, o mapa em memória não muda
      const next = Object.assign(Object.create(null), map);
      if (liveAvds) {
        const live = new Set(liveAvds);
        for (const k of Object.keys(next)) if (!live.has(k)) delete next[k];
      }
      const used = new Set([...Object.values(next), ...(busyPorts ?? [])]);
      for (let p = min; p <= max; p += 2) {
        if (!used.has(p)) {
          next[name] = p;
          save(next);
          map = next;
          return p;
        }
      }
      throw new Error(`sem porta livre na faixa ${min}–${max} — aumente PF_EMU_PORT_MAX`);
    },
  };
}
