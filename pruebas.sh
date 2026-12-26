#!/usr/bin/env bash
# Suite local rápida y reproducible de Núcleo IA (Python, Node, Deno y sintaxis).
# Instala dependencias de prueba FUERA del repositorio (la raíz se publica tal cual).
#
# Uso:
#   ./pruebas.sh               Ejecución completa en paralelo (por defecto)
#   ./pruebas.sh --serial      Ejecución secuencial (para comparar tiempos)
#   ./pruebas.sh --verbose     Muestra la salida completa de cada suite
#   ./pruebas.sh --clean-cache Borra la caché externa y reinstala dependencias
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

MODE="parallel"
VERBOSE=0
CLEAN_CACHE=0
for arg in "$@"; do
  case "$arg" in
    --serial) MODE="serial" ;;
    --parallel) MODE="parallel" ;;
    --verbose|-v) VERBOSE=1 ;;
    --clean-cache) CLEAN_CACHE=1 ;;
    --help|-h)
      sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Opción desconocida: $arg (usa --help)" >&2
      exit 2
      ;;
  esac
done

# Versiones fijadas en sintonía con .github/workflows/pruebas.yml
TS_VER="5.6.3"
JSDOM_VER="25.0.1"
PGLITE_VER="0.3.16"
DENO_VER="${DENO_VER:-2.9.9}"
DEPS_KEY="ts-${TS_VER}_jsdom-${JSDOM_VER}_pglite-${PGLITE_VER}"

CACHE_ROOT="${NUCLEO_CI_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/nucleo-ia-ci}"
DEPS_DIR="${CACHE_ROOT}/deps-${DEPS_KEY}"
DENO_DIR_CACHE="${CACHE_ROOT}/deno-${DENO_VER}"
PGLITE_CLUSTER_CACHE="${CACHE_ROOT}/pglite-empty-clean-${PGLITE_VER}.tar"

if [[ "$CLEAN_CACHE" -eq 1 ]]; then
  rm -rf "$DEPS_DIR" "$DENO_DIR_CACHE" "$PGLITE_CLUSTER_CACHE" \
    "$CACHE_ROOT"/deps-* "$CACHE_ROOT"/deno-* "$CACHE_ROOT"/pglite-*.tar "$CACHE_ROOT"/node-cc-*
fi

# Elegir Python (3.12 si existe, si no python3 >= 3.9)
if command -v python3.12 >/dev/null 2>&1; then
  PYTHON_BIN="$(command -v python3.12)"
elif command -v python3 >/dev/null 2>&1; then
  PYTHON_BIN="$(command -v python3)"
else
  echo "Error: se requiere python3 (>= 3.9)." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Error: se requiere node (>= 22)." >&2
  exit 1
fi

# 1. Dependencias Node de prueba fuera del repo (cacheadas)
if [[ ! -f "$DEPS_DIR/.ready" ]]; then
  mkdir -p "$DEPS_DIR"
  echo "[cache] Instalando dependencias de prueba en $DEPS_DIR ..."
  npm install --prefix "$DEPS_DIR" --ignore-scripts --no-audit --no-fund --silent \
    "typescript@${TS_VER}" "jsdom@${JSDOM_VER}" "@electric-sql/pglite@${PGLITE_VER}"
  touch "$DEPS_DIR/.ready"
fi

# 2. Binario nativo de Deno (sistema si existe, si no cacheado fuera del repo)
if command -v deno >/dev/null 2>&1; then
  DENO_BIN="$(command -v deno)"
elif [[ -x "$DENO_DIR_CACHE/node_modules/deno/deno" ]]; then
  DENO_BIN="$DENO_DIR_CACHE/node_modules/deno/deno"
elif [[ -x "$DENO_DIR_CACHE/node_modules/.bin/deno" ]]; then
  DENO_BIN="$DENO_DIR_CACHE/node_modules/.bin/deno"
else
  mkdir -p "$DENO_DIR_CACHE"
  echo "[cache] Instalando Deno ${DENO_VER} en $DENO_DIR_CACHE ..."
  if ! npm install --prefix "$DENO_DIR_CACHE" --no-audit --no-fund --silent "deno@${DENO_VER}" 2>/dev/null; then
    npm install --prefix "$DENO_DIR_CACHE" --no-audit --no-fund --silent "deno@^2.9.0"
  fi
  if [[ -x "$DENO_DIR_CACHE/node_modules/deno/deno" ]]; then
    DENO_BIN="$DENO_DIR_CACHE/node_modules/deno/deno"
  else
    DENO_BIN="$DENO_DIR_CACHE/node_modules/.bin/deno"
  fi
fi

# Detectar núcleos de rendimiento (P-cores en Apple Silicon; total en Linux) para evitar sobre-suscripción y derrame a E-cores.
PERF_CORES=""
if command -v sysctl >/dev/null 2>&1; then
  PERF_CORES="$(sysctl -n hw.perflevel0.logicalcpu 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || true)"
fi

# Orquestador único en Node: evita decenas de subprocesos perl/find/node --check y planifica con LPT respetando los P-cores.
exec node - "$MODE" "$VERBOSE" "$PYTHON_BIN" "$DENO_BIN" "$DEPS_DIR" "$CACHE_ROOT" "$PGLITE_CLUSTER_CACHE" "${PERF_CORES:-0}" <<'NODE_ORCHESTRATOR'
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const [mode, verboseStr, pythonBin, denoBin, depsDir, cacheRoot, pgliteCache, perfCoresArg] = process.argv.slice(2);
const verbose = verboseStr === '1';
const isSerial = mode === 'serial';
const totalStart = performance.now();
const totalCores = os.availableParallelism ? os.availableParallelism() : os.cpus().length;
const perfCores = Number(perfCoresArg) > 0 ? Number(perfCoresArg) : totalCores;
// En chips híbridos (p. ej. Apple M4: 4 P-cores + 6 E-cores), reservar los P-cores para la ruta crítica
// y abrir un carril extra de baja prioridad (nice +10) para las suites cortas en los E-cores.
const hasHybridCores = process.platform === 'darwin' && totalCores > perfCores;
const poolCap = Math.max(4, hasHybridCores ? perfCores + 1 : totalCores);

const compileCacheDir = path.join(cacheRoot, `node-cc-${process.version}`);
fs.mkdirSync(compileCacheDir, { recursive: true });

// Descubrimiento dinámico en memoria (sin invocar `find`).
const nodeIsolated = [];
const nodeUnit = [];
const denoTests = [];
const pyFiles = [];

function walk(relDir) {
  const fullDir = relDir ? path.join(process.cwd(), relDir) : process.cwd();
  const entries = fs.readdirSync(fullDir, { withFileTypes: true });
  for (const e of entries) {
    if (e.name === '.git' || e.name === 'node_modules' || e.name === '__pycache__') continue;
    const rel = relDir ? `${relDir}/${e.name}` : e.name;
    if (e.isDirectory()) {
      walk(rel);
    } else if (e.isFile()) {
      const dotRel = `./${rel}`;
      if (e.name.endsWith('.py')) pyFiles.push(dotRel);
      else if (e.name.endsWith('.test.ts')) denoTests.push(dotRel);
      else if (e.name.endsWith('.test.mjs') || e.name.endsWith('.test.cjs')) {
        if (rel.startsWith('sala/supabase/functions/tests/') && e.name.endsWith('.test.mjs')) {
          nodeUnit.push(dotRel);
        } else {
          nodeIsolated.push(dotRel);
        }
      }
    }
  }
}
walk('');
nodeUnit.sort();
nodeIsolated.sort();
denoTests.sort();
pyFiles.sort();

const denoJobs = 2;
const nodeMajor = Number(process.versions.node.split('.')[0]) || 22;
const nodeIsolationFlag = nodeMajor >= 23 ? '--test-isolation=none' : '--experimental-test-isolation=none';
const nodeTestFlags = ['--test', nodeIsolationFlag, '--test-reporter=spec'];
const jobTimeoutMs = Math.max(0, Number(process.env.NUCLEO_CI_TIMEOUT ?? 60) * 1000);
const baseNodeEnv = {
  ...process.env,
  NODE_PATH: path.join(depsDir, 'node_modules'),
  NODE_COMPILE_CACHE: compileCacheDir,
};

const activeChildren = new Set();
function killChild(child, forceImmediate = false) {
  if (!child || !child.pid) return;
  const pid = child.pid;
  if (forceImmediate) {
    try { process.kill(-pid, 'SIGKILL'); } catch {}
    try { child.kill('SIGKILL'); } catch {}
    return;
  }
  try { process.kill(-pid, 'SIGTERM'); } catch {}
  try { child.kill('SIGTERM'); } catch {}
  const t = setTimeout(() => {
    try { process.kill(-pid, 'SIGKILL'); } catch {}
    try { child.kill('SIGKILL'); } catch {}
  }, 400);
  if (t.unref) t.unref();
}
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    for (const child of activeChildren) killChild(child, true);
    process.exit(sig === 'SIGINT' ? 130 : 143);
  });
}

function spawnCapture(cmd, args, env = process.env, lowPriority = false, stdinText = null) {
  return new Promise((resolve) => {
    const start = performance.now();
    const child = spawn(cmd, args, {
      env,
      detached: true,
      stdio: [stdinText !== null ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });
    activeChildren.add(child);
    if (lowPriority && child.pid) {
      try { os.setPriority(child.pid, 10); } catch {}
    }
    if (stdinText !== null) {
      child.stdin.end(stdinText);
    }
    const chunks = [];
    let timedOut = false;
    let settled = false;
    let timer = null;
    if (jobTimeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        killChild(child);
      }, jobTimeoutMs);
      if (timer.unref) timer.unref();
    }
    const finish = (rc, extra = '') => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      activeChildren.delete(child);
      const log = Buffer.concat(chunks).toString('utf8') + extra;
      resolve({ rc, elapsed: performance.now() - start, log });
    };
    child.stdout.on('data', (c) => chunks.push(c));
    child.stderr.on('data', (c) => chunks.push(c));
    child.on('error', (err) => {
      finish(1, String(err.stack || err));
    });
    child.on('close', (code) => {
      if (timedOut) {
        finish(124, `\nError: tiempo límite agotado (${(jobTimeoutMs / 1000).toFixed(0)}s) ejecutando ${cmd} ${args.join(' ')}\n`);
      } else {
        finish(code ?? 1);
      }
    });
  });
}

// 1. Python unificado en un solo proceso: compilación de todos los .py + agentes/tests + sala/cli (con aislamiento limpio de sys.modules).
const PY_RUNNER = `
import os, sys, unittest

py_files = sys.argv[1:]
for path in py_files:
    with open(path, encoding="utf-8") as fh:
        compile(fh.read(), path, "exec", dont_inherit=True)
print(f"sintaxis-py OK ({len(py_files)} archivos)", flush=True)

def run_suite(label, start_dir, extra_path=None):
    saved_path = list(sys.path)
    saved_mods = set(sys.modules.keys())
    try:
        if extra_path:
            sys.path.insert(0, os.path.abspath(extra_path))
        sys.path.insert(0, os.path.abspath(start_dir))
        loader = unittest.TestLoader()
        suite = loader.discover(start_dir, top_level_dir=start_dir)
        runner = unittest.TextTestRunner(stream=sys.stdout, verbosity=1)
        res = runner.run(suite)
        print(f"PY_SUITE {label} ran={res.testsRun} skipped={len(res.skipped)} ok={res.wasSuccessful()}", flush=True)
        if not res.wasSuccessful() or res.testsRun == 0 or len(res.skipped) > 0:
            return False
        return True
    finally:
        sys.path[:] = saved_path
        for name in list(sys.modules.keys()):
            if name not in saved_mods:
                del sys.modules[name]

ok1 = run_suite("python-agentes", "agentes/tests", "agentes")
ok2 = run_suite("python-cli", "sala/cli")
sys.exit(0 if (ok1 and ok2) else 1)
`;

async function runPython() {
  return spawnCapture(
    pythonBin,
    ['-B', '-c', PY_RUNNER, ...pyFiles],
    {
      ...process.env,
      PYTHONDONTWRITEBYTECODE: '1',
    },
    hasHybridCores && !isSerial
  );
}

// 2. Sintaxis JS: scripts clásicos validados estrictamente con V8 (vm.Script) y módulos ES (server.mjs, sala/sala.js) como ESM.
async function runSintaxisJs() {
  const start = performance.now();
  const classicFiles = ['app.js', 'sala/conexion.js'];
  const moduleFiles = ['server.mjs', 'sala/sala.js'];
  const errors = [];
  for (const file of classicFiles) {
    try {
      new vm.Script(fs.readFileSync(file, 'utf8'), { filename: file });
    } catch (err) {
      errors.push(`${file}: ${err.message}`);
    }
  }
  const checks = await Promise.all(
    moduleFiles.map((file) => {
      if (file.endsWith('.mjs')) {
        return spawnCapture(process.execPath, ['--check', file], process.env, hasHybridCores && !isSerial);
      }
      // sala/sala.js se carga como <script type="module"> en producción.
      return spawnCapture(
        process.execPath,
        ['--check', '--input-type=module'],
        process.env,
        hasHybridCores && !isSerial,
        fs.readFileSync(file, 'utf8')
      );
    })
  );
  for (let i = 0; i < checks.length; i++) {
    if (checks[i].rc !== 0) errors.push(`${moduleFiles[i]}:\n${checks[i].log}`);
  }
  const elapsed = performance.now() - start;
  if (errors.length) return { rc: 1, elapsed, log: errors.join('\n') };
  return { rc: 0, elapsed, log: `Sintaxis JS OK (${classicFiles.length + moduleFiles.length} archivos)\n` };
}

// 3. Deno con --cached-only (y respaldo automático sin --cached-only si la caché está fría o cambió una dependencia).
async function runDeno() {
  const baseArgs = ['test', '--node-modules-dir=none', '--no-lock', '--allow-env'];
  if (!isSerial) baseArgs.push('--parallel');
  const env = isSerial
    ? { ...process.env, NO_COLOR: '1' }
    : { ...process.env, NO_COLOR: '1', DENO_JOBS: String(denoJobs) };
  const start = performance.now();
  let res = await spawnCapture(denoBin, [baseArgs[0], '--cached-only', ...baseArgs.slice(1), ...denoTests], env);
  const plain = res.log.replace(/\x1b\[[0-9;]*m/g, '');
  if (
    res.rc !== 0 &&
    /--cached-only is specified|not found in cache|not cached|Could not find .* in cache/i.test(plain)
  ) {
    res = await spawnCapture(denoBin, [...baseArgs, ...denoTests], env);
  }
  res.elapsed = performance.now() - start;
  return res;
}

// 4. Jobs Node: cada suite pesada corre como proceso OS independiente con --test-isolation=none (evita doble arranque de V8).
const interfazFile = './sala/tests/interfaz.test.cjs';
const dbFile = './sala/tests/integracion_db.test.mjs';
const servidorFile = './sala/tests/servidor.test.mjs';
const extraIsolated = nodeIsolated.filter((f) => ![interfazFile, dbFile, servidorFile].includes(f));

const lowPrioShort = hasHybridCores && !isSerial;
const jobs = [
  {
    name: 'python+ast',
    kind: 'python',
    weight: 1,
    priority: 4,
    run: runPython,
  },
  {
    name: 'sintaxis-js',
    kind: 'sintaxis',
    weight: 1,
    priority: 6,
    run: runSintaxisJs,
  },
  {
    name: 'node-funciones',
    kind: 'node',
    weight: 1,
    priority: 5,
    run: () => spawnCapture(process.execPath, [...nodeTestFlags, ...nodeUnit], baseNodeEnv, lowPrioShort),
  },
];

if (nodeIsolated.includes(dbFile)) {
  jobs.push({
    name: 'node-db',
    kind: 'node',
    weight: 1,
    priority: 2,
    run: () =>
      spawnCapture(process.execPath, [...nodeTestFlags, dbFile], {
        ...baseNodeEnv,
        PGLITE_DIR: depsDir,
        PGLITE_CACHE: pgliteCache,
      }),
  });
}

if (nodeIsolated.includes(interfazFile)) {
  const interfazEnv = isSerial ? { ...baseNodeEnv, INTERFAZ_WORKERS: '1' } : baseNodeEnv;
  jobs.push({
    name: 'node-interfaz',
    kind: 'node',
    weight: isSerial || totalCores < 4 ? 1 : 2,
    priority: 1,
    run: () => spawnCapture(process.execPath, [...nodeTestFlags, interfazFile], interfazEnv),
  });
}

if (nodeIsolated.includes(servidorFile)) {
  jobs.push({
    name: 'node-servidor',
    kind: 'node',
    weight: 1,
    priority: 4,
    run: () => spawnCapture(process.execPath, [...nodeTestFlags, servidorFile], baseNodeEnv, lowPrioShort),
  });
}

for (const extra of extraIsolated) {
  jobs.push({
    name: `node-${path.basename(extra).replace(/\.test\..*$/, '')}`,
    kind: 'node',
    weight: 1,
    priority: 4,
    run: () =>
      spawnCapture(process.execPath, [...nodeTestFlags, extra], {
        ...baseNodeEnv,
        PGLITE_DIR: depsDir,
        PGLITE_CACHE: pgliteCache,
      }),
  });
}

jobs.push({
  name: 'deno',
  kind: 'deno',
  weight: 1,
  priority: 3,
  run: runDeno,
});

function validateSuite(job, res) {
  let passed = 0;
  if (res.rc !== 0) return { ok: false, passed };
  const plain = res.log.replace(/\x1b\[[0-9;]*m/g, '');
  if (job.kind === 'python') {
    const matches = [...plain.matchAll(/^PY_SUITE\s+(\S+)\s+ran=(\d+)\s+skipped=(\d+)\s+ok=(True|False)$/gm)];
    if (matches.length < 2) {
      res.log += '\nError: faltan resultados de suites Python.\n';
      return { ok: false, passed };
    }
    for (const m of matches) {
      const ran = Number(m[2]);
      const skipped = Number(m[3]);
      if (ran <= 0 || skipped > 0 || m[4] !== 'True') {
        res.log += `\nError: ${m[1]} omitió o falló pruebas (ran=${ran}, skipped=${skipped}).\n`;
        return { ok: false, passed };
      }
      passed += ran;
    }
  } else if (job.kind === 'node') {
    if (/(skipped|cancelled|fail|todo)\s+[1-9]/i.test(plain)) {
      res.log += `\nError: ${job.name} omitió, canceló o falló pruebas.\n`;
      return { ok: false, passed };
    }
    const passMatches = [...plain.matchAll(/(?:ℹ|#)\s+pass (\d+)/g)];
    passed = passMatches.reduce((acc, m) => acc + Number(m[1]), 0);
    if (passed <= 0) {
      res.log += `\nError: ${job.name} no reportó pruebas aprobadas.\n`;
      return { ok: false, passed };
    }
  } else if (job.kind === 'deno') {
    if (/[1-9]\d*\s+(ignored|filtered out|failed)/i.test(plain)) {
      res.log += '\nError: deno ignoró, filtró o falló pruebas.\n';
      return { ok: false, passed };
    }
    const m = plain.match(/ok\s*\|\s*(\d+)\s+passed\s*\|\s*0\s+failed/);
    if (!m || Number(m[1]) <= 0) {
      res.log += '\nError: deno no reportó pruebas aprobadas.\n';
      return { ok: false, passed };
    }
    passed = Number(m[1]);
  }
  return { ok: true, passed };
}

(async () => {
  const results = new Map();
  if (isSerial) {
    for (const job of jobs) {
      results.set(job.name, await job.run());
    }
  } else {
    // Planificador LPT acotado por peso de núcleos: la ruta crítica (interfaz, db, deno) entra en t=0 a los P-cores
    // sin competir con las suites cortas, que drenan en paralelo en cuanto hay cupo disponible.
    const queue = [...jobs].sort((a, b) => a.priority - b.priority);
    let usedWeight = 0;
    let nextIdx = 0;
    let finished = 0;
    await new Promise((resolve) => {
      function dispatch() {
        while (nextIdx < queue.length) {
          const job = queue[nextIdx];
          if (usedWeight > 0 && usedWeight + job.weight > poolCap) break;
          nextIdx++;
          usedWeight += job.weight;
          job.run().then((res) => {
            results.set(job.name, res);
            usedWeight -= job.weight;
            finished++;
            if (finished === queue.length) resolve();
            else dispatch();
          });
        }
      }
      dispatch();
    });
  }

  let fails = 0;
  let totalTests = 0;
  for (const job of jobs) {
    const res = results.get(job.name);
    const { ok, passed } = validateSuite(job, res);
    totalTests += passed;
    const t = `${(res.elapsed / 1000).toFixed(2)}s`;
    if (ok) {
      const countStr = passed > 0 ? ` (${passed})` : '';
      console.log(`ok     ${job.name.padEnd(16)} ${t}${countStr}`);
      if (verbose) {
        process.stdout.write(
          res.log
            .split('\n')
            .filter((l, i, arr) => i < arr.length - 1 || l !== '')
            .map((l) => `       ${l}\n`)
            .join('')
        );
      }
    } else {
      console.log(`FALLA  ${job.name.padEnd(16)} ${t} (código ${res.rc || 1})`);
      process.stdout.write(
        res.log
          .split('\n')
          .filter((l, i, arr) => i < arr.length - 1 || l !== '')
          .map((l) => `  | ${l}\n`)
          .join('')
      );
      fails++;
    }
  }

  const totalT = `${((performance.now() - totalStart) / 1000).toFixed(2)}s`;
  console.log('---');
  if (fails > 0) {
    console.log(`FALLÓ: ${fails} suite(s) con errores en ${totalT} (modo: ${mode}).`);
    process.exit(1);
  }
  console.log(`Todo en verde en ${totalT} (modo: ${mode}, ${totalTests} pruebas, 0 pruebas omitidas).`);
})();
NODE_ORCHESTRATOR
