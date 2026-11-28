// Porta console fixa por AVD, persistida em disco. Faixa configuravel via env.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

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
    file: env.PF_EMU_PORTS_FILE || join(homedir(), ".phone-farm", "emulator-ports.json"),
  };
}

export function createPortStore({ min, max, file }) {
  let map = {};
  let raw = null;
  try {
    raw = readFileSync(file, "utf8");
  } catch (e) {
    if (e.code !== "ENOENT") throw new Error(`Não foi possível ler ${file}: ${e.message}`);
  }
  if (raw !== null) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      throw new Error(`JSON inválido em ${file}: ${e.message}`);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`Conteúdo inválido em ${file}: esperado um objeto { avd: porta }`);
    }
    map = parsed;
  }

  function save() {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(map, null, 2));
    renameSync(tmp, file);
  }

  return {
    get: (name) => map[name],
    all: () => ({ ...map }),
    assign(name, liveAvds) {
      if (map[name] !== undefined) return map[name];
      if (liveAvds) {
        const live = new Set(liveAvds);
        for (const k of Object.keys(map)) if (!live.has(k)) delete map[k];
      }
      const used = new Set(Object.values(map));
      for (let p = min; p <= max; p += 2) {
        if (!used.has(p)) {
          map[name] = p;
          save();
          return p;
        }
      }
      throw new Error(`sem porta livre na faixa ${min}–${max} — aumente PF_EMU_PORT_MAX`);
    },
  };
}
