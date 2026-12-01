import fs from "fs";
import os from "os";
import path from "path";
import vm from "vm";
import ts from "typescript";
import { splitChainedCommands, splitPipeStages, tokenizeArgs } from "@/lib/sreShell";

export interface TerminalCodeBlock {
  filePath: string;
  mode: "diff" | "file";
  content: string;
  diffLines?: string[];
  buggyLineNumbers?: number[];
  isPatched: boolean;
}

export interface BenchmarkOutcome {
  ran: boolean;
  passed: boolean;
  measuredMs: number;
  keysTested: number;
  complexity: "O(1)" | "O(N)" | "ERROR";
  nextP95Ms: number;
  nextErrorRatePct: number;
  summary: string;
}

export interface SandboxCommandResult {
  handled: boolean;
  valid: boolean;
  stdout: string;
  cwdDisplay: string;
  codeBlock?: TerminalCodeBlock;
  benchmark?: BenchmarkOutcome;
  errorType?: "command" | "flag" | "file" | "security" | "runtime";
}

interface SessionMeta {
  root: string;
  cwd: string;
  scenarioId: string;
}

const sessionRegistry = new Map<string, SessionMeta>();

function sanitizeSessionId(sessionId: string): string {
  const clean = (sessionId || "default").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48);
  return clean || "default";
}

export function getFaultySourcePath(scenarioId: string): string {
  switch (scenarioId) {
    case "k8s-819":
      return "src/cache/queryCache.ts";
    case "k8s-503":
      return "src/handlers/uploadAvatar.ts";
    case "db-712":
      return "sql/analytics_export.sql";
    case "db-504":
      return "src/routes/orderHistory.ts";
    case "net-305":
      return "deploy/mesh/inventory-mtls.yaml";
    case "auth-501":
    case "auth-502":
      return "edge/cdn-jwks-policy.json";
    case "dns-522":
      return "config/queue.yaml";
    case "pay-409":
    default:
      return "src/services/idempotency.ts";
  }
}

function getSeedFiles(scenarioId: string): {
  files: Record<string, string>;
  baselineContent: string;
  faultyPath: string;
  buggyLines: number[];
} {
  const payBaseline = [
    "// src/services/idempotency.ts — UPI payment duplicate guard",
    "export interface RedisClient {",
    "  exists(key: string): Promise<number> | number;",
    "  keys(pattern: string): Promise<string[]> | string[];",
    "  get(key: string): Promise<string | null> | string | null;",
    "}",
    "",
    "export async function checkUpiIdempotency(redis: RedisClient, txId: string) {",
    "  const key = `idemp:upi:${txId}`;",
    "  // Fast O(1) direct key lookup (<0.4ms)",
    "  const hit = await redis.exists(key);",
    "  return { duplicate: hit === 1, retryJitterMs: 250 };",
    "}",
  ].join("\n");

  const payBuggy = [
    "// src/services/idempotency.ts — UPI payment duplicate guard",
    "export interface RedisClient {",
    "  exists(key: string): Promise<number> | number;",
    "  keys(pattern: string): Promise<string[]> | string[];",
    "  get(key: string): Promise<string | null> | string | null;",
    "}",
    "",
    "export async function checkUpiIdempotency(redis: RedisClient, txId: string) {",
    "  const key = `idemp:upi:${txId}`;",
    "  // Hotfix v2.18.4: wildcard scan blocks single-threaded Redis on 50k+ keys",
    "  const matches = await redis.keys('idemp:upi:*');",
    "  const found = matches.includes(key);",
    "  return { duplicate: found, retryJitterMs: 0 };",
    "}",
  ].join("\n");

  const redisConf = [
    "# config/redis.conf",
    "bind 0.0.0.0",
    "port 6379",
    "maxclients 500",
    "maxmemory 2gb",
    "maxmemory-policy allkeys-lru",
    "slowlog-log-slower-than 10000",
    "slowlog-max-len 128",
  ].join("\n");

  const deploymentYaml = [
    "apiVersion: apps/v1",
    "kind: Deployment",
    "metadata:",
    `  name: ${scenarioId === "k8s-819" ? "search-worker" : "checkout-api"}`,
    "  namespace: prod",
    "spec:",
    "  replicas: 6",
    "  template:",
    "    spec:",
    "      containers:",
    `        - name: ${scenarioId === "k8s-819" ? "search-worker" : "checkout-api"}`,
    `          image: registry.offgrid.dev/${scenarioId === "k8s-819" ? "search-worker:v4.7.0" : "checkout-api:v2.18.4"}`,
    "          resources:",
    "            requests: { cpu: 250m, memory: 256Mi }",
    `            limits: { cpu: 1000m, memory: ${scenarioId === "k8s-819" ? "2Gi" : "1Gi"} }`,
  ].join("\n");

  const nginxConf = [
    "# nginx.conf",
    "worker_processes auto;",
    "events { worker_connections 4096; }",
    "http {",
    "  upstream checkout_pool { server 10.240.14.82:8080; keepalive 128; }",
    "  proxy_connect_timeout 2s;",
    "  proxy_read_timeout 5s;",
    "}",
  ].join("\n");

  const pkgJson = JSON.stringify(
    {
      name: "offgrid-prod-service",
      version: "2.18.4",
      private: true,
      scripts: {
        test: "verify-fix",
        "verify-fix": "node --eval benchmark-50k-keys",
      },
    },
    null,
    2
  );

  const files: Record<string, string> = {
    "src/services/idempotency.ts": payBuggy,
    "config/redis.conf": redisConf,
    "deployment.yaml": deploymentYaml,
    "nginx.conf": nginxConf,
    "package.json": pkgJson,
  };

  let faultyPath = "src/services/idempotency.ts";
  let baselineContent = payBaseline;
  let buggyLines = [11, 12, 13];

  if (scenarioId === "k8s-819") {
    faultyPath = "src/cache/queryCache.ts";
    baselineContent = [
      "// src/cache/queryCache.ts — bounded LRU search query cache",
      "export class SearchQueryCache {",
      "  private maxEntries = 5000;",
      "  private cache = new Map<string, string>();",
      "  set(k: string, v: string) {",
      "    if (this.cache.size >= this.maxEntries) {",
      "      const oldest = this.cache.keys().next().value;",
      "      if (oldest) this.cache.delete(oldest);",
      "    }",
      "    this.cache.set(k, v);",
      "  }",
      "}",
    ].join("\n");
    files[faultyPath] = [
      "// src/cache/queryCache.ts — search query cache (v4.7.0 leak)",
      "export class SearchQueryCache {",
      "  // BUG: unbounded Map never evicts entries -> OOMKilled at 2Gi cgroup limit",
      "  private cache = new Map<string, string>();",
      "  set(k: string, v: string) {",
      "    this.cache.set(k, v);",
      "  }",
      "}",
    ].join("\n");
    buggyLines = [3, 4, 6];
  } else if (scenarioId === "db-712") {
    faultyPath = "sql/analytics_export.sql";
    baselineContent = [
      "-- sql/analytics_export.sql",
      "SET statement_timeout = '5s';",
      "SELECT sku, COUNT(*) FROM orders_replica GROUP BY sku;",
    ].join("\n");
    files[faultyPath] = [
      "-- sql/analytics_export.sql (blocking ShareLock on pg-orders-primary)",
      "SET statement_timeout = '0';",
      "LOCK TABLE orders IN SHARE MODE;",
      "SELECT sku, COUNT(*), SUM(amount_inr) FROM orders GROUP BY sku;",
    ].join("\n");
    buggyLines = [2, 3, 4];
  } else if (scenarioId === "net-305") {
    faultyPath = "deploy/mesh/inventory-mtls.yaml";
    baselineContent = [
      "service: inventory-grpc.mesh.local",
      "mtls_mode: strict",
      "cert_hot_reload: true",
      "coredns_negative_ttl_sec: 5",
    ].join("\n");
    files[faultyPath] = [
      "service: inventory-grpc.mesh.local",
      "mtls_mode: strict",
      "cert_hot_reload: false",
      "leaf_cert_not_after: 2026-12-01T15:10:00Z # EXPIRED",
      "coredns_negative_ttl_sec: 300",
    ].join("\n");
    buggyLines = [3, 4, 5];
  } else if (scenarioId === "auth-501" || scenarioId === "auth-502") {
    faultyPath = "edge/cdn-jwks-policy.json";
    baselineContent = JSON.stringify(
      {
        path: "/.well-known/jwks.json",
        cache_control_max_age_sec: 60,
        prepublish_window_hours: 24,
      },
      null,
      2
    );
    files[faultyPath] = JSON.stringify(
      {
        path: "/.well-known/jwks.json",
        cache_control_max_age_sec: 86400,
        active_signing_kid: "v2",
        edge_cached_kids: ["v1"],
      },
      null,
      2
    );
    buggyLines = [3, 5];
  } else if (scenarioId === "dns-522") {
    faultyPath = "config/queue.yaml";
    baselineContent = [
      "sms_dispatch_worker:",
      "  backoff_strategy: exponential",
      "  retry_backoff_ms: 1000",
      "  jitter: true",
      "  dlq_enabled: true",
    ].join("\n");
    files[faultyPath] = [
      "sms_dispatch_worker:",
      "  backoff_strategy: none",
      "  retry_backoff_ms: 0",
      "  jitter: false",
      "  dlq_enabled: false",
    ].join("\n");
    buggyLines = [2, 3, 4, 5];
  }

  files["deploy-hotfix.diff"] = buildUnifiedDiff(
    faultyPath,
    baselineContent,
    files[faultyPath]
  );

  return { files, baselineContent, faultyPath, buggyLines };
}

export function buildUnifiedDiff(
  relPath: string,
  oldText: string,
  newText: string
): string {
  const oldLines = oldText.split("\n");
  const newLines = newText.split("\n");
  if (oldText.trim() === newText.trim()) {
    return `--- a/${relPath}\n+++ b/${relPath}\n@@ -1,1 +1,1 @@\n (no differences — file matches healthy baseline)`;
  }

  // Find first and last differing index
  let start = 0;
  while (
    start < oldLines.length &&
    start < newLines.length &&
    oldLines[start] === newLines[start]
  ) {
    start++;
  }
  let endOld = oldLines.length - 1;
  let endNew = newLines.length - 1;
  while (
    endOld >= start &&
    endNew >= start &&
    oldLines[endOld] === newLines[endNew]
  ) {
    endOld--;
    endNew--;
  }

  const ctxStart = Math.max(0, start - 2);
  const ctxEndOld = Math.min(oldLines.length - 1, endOld + 2);
  const ctxEndNew = Math.min(newLines.length - 1, endNew + 2);

  const hunkLines: string[] = [
    `diff --git a/${relPath} b/${relPath}`,
    `--- a/${relPath}`,
    `+++ b/${relPath}`,
    `@@ -${ctxStart + 1},${ctxEndOld - ctxStart + 1} +${ctxStart + 1},${ctxEndNew - ctxStart + 1} @@`,
  ];

  for (let i = ctxStart; i < start; i++) {
    hunkLines.push(` ${oldLines[i]}`);
  }
  for (let i = start; i <= endOld; i++) {
    hunkLines.push(`-${oldLines[i]}`);
  }
  for (let i = start; i <= endNew; i++) {
    hunkLines.push(`+${newLines[i]}`);
  }
  for (let i = endOld + 1; i <= ctxEndOld; i++) {
    hunkLines.push(` ${oldLines[i]}`);
  }

  return hunkLines.join("\n");
}

/**
 * Ensures an isolated temp workspace exists at `os.tmpdir()/offgrid-${sessionId}`,
 * seeded with real project files for the active incident, and restores persistent `cwd`.
 */
export function ensureSessionSandbox(
  sessionId: string,
  scenarioId: string
): SessionMeta {
  const safeId = sanitizeSessionId(sessionId);
  const root = path.resolve(os.tmpdir(), `offgrid-${safeId}`);
  const metaMarker = path.join(root, ".offgrid-meta.json");

  const existing = sessionRegistry.get(safeId);
  if (existing && existing.scenarioId === scenarioId && fs.existsSync(root)) {
    return existing;
  }

  let needsSeed = !fs.existsSync(metaMarker);
  let savedCwd = root;

  if (!needsSeed) {
    try {
      const parsed = JSON.parse(fs.readFileSync(metaMarker, "utf8")) as {
        scenarioId?: string;
        cwd?: string;
      };
      if (parsed.scenarioId !== scenarioId) {
        needsSeed = true;
      } else if (parsed.cwd && fs.existsSync(parsed.cwd)) {
        const rel = path.relative(root, parsed.cwd);
        if (!rel.startsWith("..") && !path.isAbsolute(rel)) {
          savedCwd = parsed.cwd;
        }
      }
    } catch {
      needsSeed = true;
    }
  }

  if (needsSeed) {
    fs.mkdirSync(root, { recursive: true });
    const seed = getSeedFiles(scenarioId);
    for (const [relPath, content] of Object.entries(seed.files)) {
      const full = path.join(root, relPath);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, "utf8");
    }
    const baselineDir = path.join(root, ".offgrid-baseline");
    fs.mkdirSync(baselineDir, { recursive: true });
    fs.writeFileSync(
      path.join(baselineDir, "baseline.txt"),
      seed.baselineContent,
      "utf8"
    );
    fs.writeFileSync(
      metaMarker,
      JSON.stringify({
        scenarioId,
        cwd: root,
        faultyPath: seed.faultyPath,
        buggyLines: seed.buggyLines,
      }),
      "utf8"
    );
    savedCwd = root;
  }

  const meta: SessionMeta = { root, cwd: savedCwd, scenarioId };
  sessionRegistry.set(safeId, meta);
  return meta;
}

function persistCwd(meta: SessionMeta) {
  const metaMarker = path.join(meta.root, ".offgrid-meta.json");
  try {
    const prev = fs.existsSync(metaMarker)
      ? (JSON.parse(fs.readFileSync(metaMarker, "utf8")) as Record<string, unknown>)
      : {};
    fs.writeFileSync(
      metaMarker,
      JSON.stringify({ ...prev, scenarioId: meta.scenarioId, cwd: meta.cwd }),
      "utf8"
    );
  } catch {
    // ignore persistence errors
  }
}

export function formatCwdDisplay(root: string, cwd: string): string {
  const rel = path.relative(root, cwd).replace(/\\/g, "/");
  return rel ? `/workspace/${rel}` : "/workspace";
}

/**
 * Strictly resolves a path inside the session's jailed sandbox root.
 * Blocks `..` traversal or absolute host paths escaping `root`.
 */
export function resolveJailedPath(
  root: string,
  cwd: string,
  userTarget: string
): { ok: true; fullPath: string; relPath: string } | { ok: false; error: string } {
  const cleaned = userTarget.trim().replace(/^['"]|['"]$/g, "");
  if (!cleaned) {
    return { ok: true, fullPath: cwd, relPath: path.relative(root, cwd).replace(/\\/g, "/") };
  }

  // Reject Windows drive escapes like C:\... or UNC paths
  if (/^[a-zA-Z]:|^\\\\/.test(cleaned)) {
    return {
      ok: false,
      error: `bash: ${cleaned}: Permission denied (sandbox jail blocks host filesystem access)`,
    };
  }

  let candidate: string;
  if (cleaned === "~" || cleaned === "/workspace") {
    candidate = root;
  } else if (cleaned.startsWith("/workspace/")) {
    candidate = path.resolve(root, cleaned.slice("/workspace/".length));
  } else if (cleaned.startsWith("/")) {
    // Allow sandbox-relative leading slash only if it resolves cleanly inside root (block /etc/passwd etc.)
    const stripped = cleaned.replace(/^\/+/, "");
    const inside = path.resolve(root, stripped);
    if (!fs.existsSync(inside)) {
      return {
        ok: false,
        error: `bash: ${cleaned}: Permission denied or No such file in sandbox`,
      };
    }
    candidate = inside;
  } else {
    candidate = path.resolve(cwd, cleaned);
  }

  const rel = path.relative(root, candidate);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    return {
      ok: false,
      error: `bash: ${cleaned}: Permission denied (cannot traverse outside /workspace sandbox)`,
    };
  }

  return { ok: true, fullPath: candidate, relPath: rel.replace(/\\/g, "/") };
}

export function writeSandboxFile(
  sessionId: string,
  scenarioId: string,
  relFilePath: string,
  content: string
): { ok: true; filePath: string; diff: string; codeBlock: TerminalCodeBlock } | { ok: false; error: string } {
  const meta = ensureSessionSandbox(sessionId, scenarioId);
  const resolved = resolveJailedPath(meta.root, meta.root, relFilePath);
  if (!resolved.ok) return resolved;

  fs.mkdirSync(path.dirname(resolved.fullPath), { recursive: true });
  fs.writeFileSync(resolved.fullPath, content, "utf8");

  // Refresh deploy-hotfix.diff against baseline
  const baselinePath = path.join(meta.root, ".offgrid-baseline", "baseline.txt");
  const baseline = fs.existsSync(baselinePath)
    ? fs.readFileSync(baselinePath, "utf8")
    : "";
  const diff = buildUnifiedDiff(resolved.relPath, baseline, content);
  fs.writeFileSync(path.join(meta.root, "deploy-hotfix.diff"), diff, "utf8");

  const isPatched =
    !content.includes("redis.keys(") &&
    !content.includes("LOCK TABLE orders") &&
    !content.includes("cert_hot_reload: false") &&
    !content.includes("retry_backoff_ms: 0");

  return {
    ok: true,
    filePath: resolved.relPath,
    diff,
    codeBlock: {
      filePath: resolved.relPath,
      mode: "file",
      content,
      diffLines: diff.split("\n"),
      buggyLineNumbers: detectBuggyLines(content),
      isPatched,
    },
  };
}

function detectBuggyLines(source: string): number[] {
  const nums: number[] = [];
  source.split("\n").forEach((line, idx) => {
    if (
      /redis\.keys\s*\(|retryJitterMs:\s*0|LOCK TABLE orders|cert_hot_reload:\s*false|retry_backoff_ms:\s*0|86400/.test(
        line
      )
    ) {
      nums.push(idx + 1);
    }
  });
  return nums;
}

export function getFaultyCodeBlock(
  meta: SessionMeta,
  mode: "diff" | "file",
  explicitFilePath?: string
): TerminalCodeBlock {
  const faultyRel = explicitFilePath || getFaultySourcePath(meta.scenarioId);
  const targetFull = path.join(meta.root, faultyRel);
  const content = fs.existsSync(targetFull)
    ? fs.readFileSync(targetFull, "utf8")
    : "";
  const baselinePath = path.join(meta.root, ".offgrid-baseline", "baseline.txt");
  const baseline = fs.existsSync(baselinePath)
    ? fs.readFileSync(baselinePath, "utf8")
    : "";
  const diff = buildUnifiedDiff(faultyRel, baseline, content);
  const buggyLines = detectBuggyLines(content);

  return {
    filePath: faultyRel,
    mode,
    content,
    diffLines: diff.split("\n"),
    buggyLineNumbers: buggyLines,
    isPatched: buggyLines.length === 0,
  };
}

/**
 * Executes the user's updated `src/services/idempotency.ts` inside a restricted
 * Node `vm` context (500ms timeout) against 50,000 simulated Redis keys to measure
 * real execution latency and verify whether the O(N) `redis.keys` bottleneck is fixed.
 */
export async function runSandboxBenchmark(
  meta: SessionMeta
): Promise<{ stdout: string; benchmark: BenchmarkOutcome; codeBlock: TerminalCodeBlock }> {
  const targetRel = "src/services/idempotency.ts";
  const targetFull = path.join(meta.root, targetRel);
  const source = fs.existsSync(targetFull)
    ? fs.readFileSync(targetFull, "utf8")
    : "";
  const codeBlock = getFaultyCodeBlock(meta, "file", targetRel);

  // Transpile TypeScript -> CommonJS cleanly
  let jsCode = "";
  try {
    jsCode = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
      },
    }).outputText;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      stdout: `FAIL  src/services/idempotency.ts\n  SyntaxError: ${msg}`,
      codeBlock,
      benchmark: {
        ran: true,
        passed: false,
        measuredMs: 0,
        keysTested: 50000,
        complexity: "ERROR",
        nextP95Ms: 4120,
        nextErrorRatePct: 42.0,
        summary: `TypeScript compile error in ${targetRel}: ${msg}`,
      },
    };
  }

  // Build 50,000 real simulated Redis keys
  const KEY_COUNT = 50000;
  const keyArray: string[] = new Array(KEY_COUNT);
  const keySet = new Set<string>();
  for (let i = 0; i < KEY_COUNT; i++) {
    const k = `idemp:upi:tx_${String(i).padStart(5, "0")}`;
    keyArray[i] = k;
    keySet.add(k);
  }

  let keysScanCalls = 0;
  let existsCalls = 0;
  let getCalls = 0;

  const mockRedis = {
    keys(pattern: string): string[] {
      keysScanCalls++;
      const prefix = String(pattern || "").replace(/\*.*$/, "");
      // Real O(N) linear scan across all 50,000 keys
      const out: string[] = [];
      for (let i = 0; i < keyArray.length; i++) {
        if (keyArray[i].startsWith(prefix)) {
          out.push(keyArray[i]);
        }
      }
      return out;
    },
    exists(key: string): number {
      existsCalls++;
      return keySet.has(String(key)) ? 1 : 0;
    },
    get(key: string): string | null {
      getCalls++;
      return keySet.has(String(key)) ? "1" : null;
    },
  };

  try {
    const sandboxExports: Record<string, unknown> = {};
    const sandboxModule = { exports: sandboxExports };
    const ctx = vm.createContext({
      exports: sandboxExports,
      module: sandboxModule,
      console: { log: () => {}, warn: () => {}, error: () => {} },
    });

    vm.runInContext(jsCode, ctx, { timeout: 500 });

    const modExports = sandboxModule.exports as Record<string, unknown>;
    const fn = modExports.checkUpiIdempotency as
      | ((redis: typeof mockRedis, txId: string) => unknown)
      | undefined;

    if (typeof fn !== "function") {
      return {
        stdout: `FAIL  ${targetRel}\n  Error: exported function 'checkUpiIdempotency(redis, txId)' not found.`,
        codeBlock,
        benchmark: {
          ran: true,
          passed: false,
          measuredMs: 0,
          keysTested: KEY_COUNT,
          complexity: "ERROR",
          nextP95Ms: 4050,
          nextErrorRatePct: 39.5,
          summary: `Missing exported checkUpiIdempotency() in ${targetRel}.`,
        },
      };
    }

    // Run 25 lookups inside the restricted vm against the 50,000-key store (500ms timeout guard)
    const ITERATIONS = 25;
    const t0 = performance.now();
    let hitCheckOk = false;
    let missCheckOk = false;

    const runnerScript = new vm.Script(`
      (function() {
        let hitRes, missRes;
        for (let i = 0; i < ${ITERATIONS}; i++) {
          hitRes = __fn(__redis, "tx_49999");
          missRes = __fn(__redis, "tx_99999_new");
        }
        return { hitRes, missRes };
      })()
    `);

    const execCtx = vm.createContext({ __fn: fn, __redis: mockRedis });
    const rawRes = runnerScript.runInContext(execCtx, { timeout: 500 }) as {
      hitRes?: unknown;
      missRes?: unknown;
    };

    const resolvedHit = (await Promise.resolve(rawRes.hitRes)) as
      | { duplicate?: boolean }
      | undefined;
    const resolvedMiss = (await Promise.resolve(rawRes.missRes)) as
      | { duplicate?: boolean }
      | undefined;
    const elapsedMs = Number((performance.now() - t0).toFixed(2));

    hitCheckOk = Boolean(resolvedHit && resolvedHit.duplicate === true);
    missCheckOk = Boolean(resolvedMiss && resolvedMiss.duplicate === false);

    const usedFastLookup = keysScanCalls === 0 && (existsCalls > 0 || getCalls > 0);
    const passed = usedFastLookup && hitCheckOk && missCheckOk && elapsedMs < 40;

    const complexity: "O(1)" | "O(N)" = usedFastLookup ? "O(1)" : "O(N)";
    const projectedP95 = passed
      ? Math.max(135, Math.round(140 + elapsedMs * 8))
      : Math.min(8200, Math.max(3400, Math.round(3200 + elapsedMs * 18)));
    const projectedErr = passed ? 0.2 : 38.6;

    const stdout = passed
      ? [
          `> offgrid-prod-service@2.18.4 verify-fix`,
          `> vm-benchmark ${targetRel} --keys=50,000 --iterations=${ITERATIONS * 2}`,
          "",
          ` PASS  ${targetRel}`,
          `   ✓ Duplicate detection verified (50,000 keys loaded)`,
          `   ✓ Lookup complexity: O(1) (${existsCalls > 0 ? "redis.exists" : "redis.get"} = ${existsCalls + getCalls} calls, redis.keys = 0)`,
          `   ✓ Measured VM latency: ${elapsedMs} ms (SLA threshold < 40 ms)`,
          `   → Live production projection: p95 -> ${projectedP95}ms | Error Rate -> ${projectedErr}% (HEALTHY)`,
        ].join("\n")
      : [
          `> offgrid-prod-service@2.18.4 verify-fix`,
          `> vm-benchmark ${targetRel} --keys=50,000 --iterations=${ITERATIONS * 2}`,
          "",
          ` FAIL  ${targetRel}`,
          keysScanCalls > 0
            ? `   ✗ Bottleneck detected: O(N) redis.keys() called ${keysScanCalls}x scanning 50,000 keys!`
            : `   ✗ Idempotency check failed validation (expected redis.exists(key) or redis.get(key))`,
          `   ✗ Measured VM latency: ${elapsedMs} ms (blocking single-threaded event loop)`,
          `   → Production impact remains critical: p95=${projectedP95}ms | Error Rate=${projectedErr}%`,
          `   Tip: Click "Edit Faulty Code" above or run sed to replace redis.keys('idemp:upi:*') with redis.exists(key).`,
        ].join("\n");

    return {
      stdout,
      codeBlock: { ...codeBlock, isPatched: passed },
      benchmark: {
        ran: true,
        passed,
        measuredMs: elapsedMs,
        keysTested: KEY_COUNT,
        complexity,
        nextP95Ms: projectedP95,
        nextErrorRatePct: projectedErr,
        summary: passed
          ? `VM benchmark PASSED (${elapsedMs}ms across 50,000 keys, O(1) lookup) — production p95 dropped to ${projectedP95}ms.`
          : `VM benchmark FAILED (${elapsedMs}ms across 50,000 keys, O(N) redis.keys detected) — bottleneck still active.`,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      stdout: [
        ` FAIL  ${targetRel}`,
        `   ✗ Restricted VM execution error (500ms timeout): ${msg}`,
      ].join("\n"),
      codeBlock,
      benchmark: {
        ran: true,
        passed: false,
        measuredMs: 500,
        keysTested: KEY_COUNT,
        complexity: "ERROR",
        nextP95Ms: 4280,
        nextErrorRatePct: 44.5,
        summary: `Benchmark failed in VM: ${msg}`,
      },
    };
  }
}

function formatPodNetworkInfo(bin: string, args: string[]): string {
  const isAll = args.some((a) => a.toLowerCase() === "/all");
  if (bin === "ipconfig") {
    return [
      "OffGrid Pod IP Configuration",
      "",
      ...(isAll
        ? [
            "   Host Name . . . . . . . . . . . . : checkout-api-7f9b8d-2x8kl",
            "   Primary Dns Suffix  . . . . . . . : prod.svc.cluster.local",
            "   Node Type . . . . . . . . . . . . : Pod-CNI",
            "",
          ]
        : []),
      "Ethernet adapter eth0 (Calico CNI):",
      "   Connection-specific DNS Suffix  . : prod.svc.cluster.local",
      "   IPv4 Address. . . . . . . . . . . : 10.240.14.82",
      "   Subnet Mask . . . . . . . . . . . : 255.255.0.0",
      "   Default Gateway . . . . . . . . . : 10.240.0.1",
      ...(isAll
        ? [
            "   Physical Address. . . . . . . . . : 0A-58-0A-F0-0E-52",
            "   DHCP Enabled. . . . . . . . . . . : No",
            "   DNS Servers . . . . . . . . . . . : 10.96.0.10",
            "                                       10.96.0.11",
          ]
        : ["   DNS Server  . . . . . . . . . . . : 10.96.0.10"]),
    ].join("\n");
  }

  if (bin === "ifconfig") {
    return [
      "eth0: flags=4163<UP,BROADCAST,RUNNING,MULTICAST>  mtu 1500",
      "        inet 10.240.14.82  netmask 255.255.0.0  broadcast 10.240.255.255",
      "        ether 0a:58:0a:f0:0e:52  txqueuelen 1000  (Ethernet)",
      "        gateway 10.240.0.1  dns 10.96.0.10",
      "",
      "lo: flags=73<UP,LOOPBACK,RUNNING>  mtu 65536",
      "        inet 127.0.0.1  netmask 255.0.0.0",
    ].join("\n");
  }

  // `ip a` / `ip addr` / `ip route`
  if (args[0] === "r" || args[0] === "route") {
    return [
      "default via 10.240.0.1 dev eth0",
      "10.240.0.0/16 dev eth0 proto kernel scope link src 10.240.14.82",
      "10.96.0.10 via 10.240.0.1 dev eth0",
    ].join("\n");
  }
  return [
    "1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 state UNKNOWN",
    "    inet 127.0.0.1/8 scope host lo",
    "2: eth0@if42: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 state UP",
    "    link/ether 0a:58:0a:f0:0e:52 brd ff:ff:ff:ff:ff:ff",
    "    inet 10.240.14.82/16 brd 10.240.255.255 scope global eth0",
    "    # gateway 10.240.0.1 | nameserver 10.96.0.10",
  ].join("\n");
}

function applyPipeFilter(input: string, stageRaw: string): string {
  const tokens = tokenizeArgs(stageRaw);
  const bin = tokens[0]?.toLowerCase() ?? "";
  const args = tokens.slice(1);
  const lines = input.split("\n");

  if (bin === "grep" || bin === "egrep") {
    const ignoreCase = args.some((a) => a === "-i" || /^-[a-zA-Z]*i/.test(a));
    const invert = args.some((a) => a === "-v" || /^-[a-zA-Z]*v/.test(a));
    const countOnly = args.some((a) => a === "-c" || /^-[a-zA-Z]*c/.test(a));
    const lineNums = args.some((a) => a === "-n" || /^-[a-zA-Z]*n/.test(a));
    const pattern = args.find((a) => !a.startsWith("-")) ?? "";
    if (!pattern) return input;
    let re: RegExp;
    try {
      re = new RegExp(pattern, ignoreCase ? "i" : "");
    } catch {
      re = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), ignoreCase ? "i" : "");
    }
    const matched: string[] = [];
    lines.forEach((l, i) => {
      const hit = re.test(l);
      if ((hit && !invert) || (!hit && invert)) {
        matched.push(lineNums ? `${i + 1}:${l}` : l);
      }
    });
    if (countOnly) return String(matched.length);
    return matched.length ? matched.join("\n") : "(no matching lines)";
  }

  if (bin === "head" || bin === "tail") {
    let n = 10;
    const idx = args.indexOf("-n");
    if (idx !== -1 && args[idx + 1]) {
      const parsed = Number(args[idx + 1]);
      if (Number.isFinite(parsed) && parsed > 0) n = parsed;
    } else {
      const shortN = args.find((a) => /^-\d+$/.test(a));
      if (shortN) n = Math.max(1, Number(shortN.slice(1)));
    }
    return (bin === "head" ? lines.slice(0, n) : lines.slice(-n)).join("\n");
  }

  if (bin === "nl") {
    return lines.map((l, i) => `${String(i + 1).padStart(4, " ")}  ${l}`).join("\n");
  }

  if (bin === "wc") {
    const lc = lines.filter((l) => l.length > 0).length;
    if (args.includes("-l")) return String(lc);
    const wc = input.trim().split(/\s+/).filter(Boolean).length;
    return `${lc}  ${wc}  ${input.length}`;
  }

  if (bin === "sort") {
    const out = [...lines].sort();
    if (args.includes("-r")) out.reverse();
    return out.join("\n");
  }

  if (bin === "uniq") {
    const out: string[] = [];
    for (const l of lines) if (out[out.length - 1] !== l) out.push(l);
    return out.join("\n");
  }

  return input;
}

const SANDBOX_NATIVE_BINS = new Set([
  "pwd",
  "cd",
  "ls",
  "mkdir",
  "touch",
  "rm",
  "cp",
  "mv",
  "cat",
  "nl",
  "head",
  "tail",
  "grep",
  "egrep",
  "sed",
  "echo",
  "git",
  "diff",
  "node",
  "npm",
  "verify-fix",
  "ipconfig",
  "ifconfig",
  "ip",
]);

/**
 * Checks whether the command should run inside the real stateful sandbox filesystem
 * (or trigger diff/code inspection / vm benchmark / pod ipconfig).
 */
export function isSandboxNativeCommand(rawInput: string): boolean {
  const firstChain = splitChainedCommands(rawInput.trim())[0] ?? rawInput.trim();
  const firstPipe = splitPipeStages(firstChain)[0] ?? firstChain;
  const tokens = tokenizeArgs(firstPipe);
  const bin = tokens[0]?.toLowerCase() ?? "";
  if (SANDBOX_NATIVE_BINS.has(bin)) return true;
  if ((bin === "kubectl" || bin === "k") && tokens[1]?.toLowerCase() === "diff") {
    return true;
  }
  return false;
}

/**
 * Executes a single command (possibly chained with `&&` / `;` and piped with `|`)
 * inside the session's persistent jailed temp workspace (`os.tmpdir()/offgrid-${sessionId}`).
 */
export async function executeSandboxCommand(
  sessionId: string,
  scenarioId: string,
  rawInput: string
): Promise<SandboxCommandResult> {
  const meta = ensureSessionSandbox(sessionId, scenarioId);
  const chains = splitChainedCommands(rawInput.trim());
  if (chains.length === 0) {
    return {
      handled: false,
      valid: true,
      stdout: "",
      cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
    };
  }

  const outputs: string[] = [];
  let attachedCodeBlock: TerminalCodeBlock | undefined;
  let benchmarkOutcome: BenchmarkOutcome | undefined;
  let anyHandled = false;

  for (const chainSegment of chains) {
    // Handle simple output redirection (`echo foo > file.txt` or `>> file.txt`)
    let redirectMode: "write" | "append" | null = null;
    let redirectTarget: string | null = null;
    let effectiveSegment = chainSegment;

    const redirMatch = chainSegment.match(/^(.*?)\s*(>>|>)\s*([^\s|&;]+)\s*$/);
    if (redirMatch && !chainSegment.includes("=>")) {
      effectiveSegment = redirMatch[1].trim();
      redirectMode = redirMatch[2] === ">>" ? "append" : "write";
      redirectTarget = redirMatch[3].trim();
    }

    const pipes = splitPipeStages(effectiveSegment);
    const baseStage = pipes[0] ?? "";
    const tokens = tokenizeArgs(baseStage);
    const bin = tokens[0]?.toLowerCase() ?? "";
    const args = tokens.slice(1);

    if (!SANDBOX_NATIVE_BINS.has(bin) && !((bin === "kubectl" || bin === "k") && args[0]?.toLowerCase() === "diff")) {
      // Not a native sandbox filesystem command — let SRE/scenario handlers take over if nothing handled yet
      if (!anyHandled) {
        return {
          handled: false,
          valid: true,
          stdout: "",
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      continue;
    }

    anyHandled = true;
    let segOut = "";

    // --- 1. Benchmark (`npm test` / `verify-fix`) ---
    if (bin === "verify-fix" || (bin === "npm" && (args[0] === "test" || (args[0] === "run" && args[1] === "verify-fix")))) {
      const res = await runSandboxBenchmark(meta);
      segOut = res.stdout;
      benchmarkOutcome = res.benchmark;
      attachedCodeBlock = res.codeBlock;
    }

    // --- 2. Network Adapter (`ipconfig`, `ifconfig`, `ip a`) ---
    else if (bin === "ipconfig" || bin === "ifconfig" || bin === "ip") {
      segOut = formatPodNetworkInfo(bin, args);
    }

    // --- 3. `pwd` ---
    else if (bin === "pwd") {
      segOut = formatCwdDisplay(meta.root, meta.cwd);
    }

    // --- 4. `cd` ---
    else if (bin === "cd") {
      const target = args[0] ?? "~";
      const resolved = resolveJailedPath(meta.root, meta.cwd, target);
      if (!resolved.ok) {
        return {
          handled: true,
          valid: false,
          errorType: "security",
          stdout: resolved.error,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      if (!fs.existsSync(resolved.fullPath) || !fs.statSync(resolved.fullPath).isDirectory()) {
        return {
          handled: true,
          valid: false,
          errorType: "file",
          stdout: `bash: cd: ${target}: No such file or directory`,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      meta.cwd = resolved.fullPath;
      persistCwd(meta);
      segOut = "";
    }

    // --- 5. `ls` ---
    else if (bin === "ls") {
      const longFmt = args.some((a) => a.startsWith("-") && a.includes("l"));
      const showAll = args.some((a) => a.startsWith("-") && a.includes("a"));
      const targetArg = args.find((a) => !a.startsWith("-")) ?? ".";
      const resolved = resolveJailedPath(meta.root, meta.cwd, targetArg);
      if (!resolved.ok) {
        return {
          handled: true,
          valid: false,
          errorType: "security",
          stdout: resolved.error,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      if (!fs.existsSync(resolved.fullPath)) {
        return {
          handled: true,
          valid: false,
          errorType: "file",
          stdout: `ls: cannot access '${targetArg}': No such file or directory`,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      const stat = fs.statSync(resolved.fullPath);
      if (!stat.isDirectory()) {
        segOut = longFmt
          ? `-rw-r--r-- 1 sre sre ${String(stat.size).padStart(5)} Dec  1 22:10 ${path.basename(resolved.fullPath)}`
          : path.basename(resolved.fullPath);
      } else {
        const entries = fs
          .readdirSync(resolved.fullPath)
          .filter((name) => {
            if (name === ".offgrid-meta.json" || name === ".offgrid-baseline") return false;
            return showAll || !name.startsWith(".");
          })
          .sort();
        if (longFmt) {
          const rows = entries.map((name) => {
            const st = fs.statSync(path.join(resolved.fullPath, name));
            const perm = st.isDirectory() ? "drwxr-xr-x" : "-rw-r--r--";
            return `${perm} 1 sre sre ${String(st.size).padStart(5)} Dec  1 22:10 ${name}${st.isDirectory() ? "/" : ""}`;
          });
          segOut = `total ${entries.length * 4}\n${rows.join("\n")}`;
        } else {
          segOut = entries
            .map((name) => {
              const st = fs.statSync(path.join(resolved.fullPath, name));
              return st.isDirectory() ? `${name}/` : name;
            })
            .join("  ");
        }
      }
    }

    // --- 6. `mkdir` ---
    else if (bin === "mkdir") {
      const dirs = args.filter((a) => !a.startsWith("-"));
      if (dirs.length === 0) {
        return {
          handled: true,
          valid: false,
          errorType: "flag",
          stdout: "mkdir: missing operand",
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      for (const d of dirs) {
        const resolved = resolveJailedPath(meta.root, meta.cwd, d);
        if (!resolved.ok) {
          return {
            handled: true,
            valid: false,
            errorType: "security",
            stdout: resolved.error,
            cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
          };
        }
        fs.mkdirSync(resolved.fullPath, { recursive: true });
      }
      segOut = "";
    }

    // --- 7. `touch` ---
    else if (bin === "touch") {
      const files = args.filter((a) => !a.startsWith("-"));
      if (files.length === 0) {
        return {
          handled: true,
          valid: false,
          errorType: "flag",
          stdout: "touch: missing file operand",
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      for (const f of files) {
        const resolved = resolveJailedPath(meta.root, meta.cwd, f);
        if (!resolved.ok) {
          return {
            handled: true,
            valid: false,
            errorType: "security",
            stdout: resolved.error,
            cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
          };
        }
        fs.mkdirSync(path.dirname(resolved.fullPath), { recursive: true });
        if (!fs.existsSync(resolved.fullPath)) {
          fs.writeFileSync(resolved.fullPath, "", "utf8");
        } else {
          const now = new Date();
          fs.utimesSync(resolved.fullPath, now, now);
        }
      }
      segOut = "";
    }

    // --- 8. `rm` ---
    else if (bin === "rm") {
      const recursive = args.some((a) => a.startsWith("-") && (a.includes("r") || a.includes("R")));
      const force = args.some((a) => a.startsWith("-") && a.includes("f"));
      const targets = args.filter((a) => !a.startsWith("-"));
      if (targets.length === 0) {
        return {
          handled: true,
          valid: false,
          errorType: "flag",
          stdout: "rm: missing operand",
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      for (const t of targets) {
        const resolved = resolveJailedPath(meta.root, meta.cwd, t);
        if (!resolved.ok || resolved.fullPath === meta.root) {
          return {
            handled: true,
            valid: false,
            errorType: "security",
            stdout: resolved.ok
              ? "rm: refusing to remove /workspace root"
              : resolved.error,
            cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
          };
        }
        if (!fs.existsSync(resolved.fullPath)) {
          if (!force) {
            return {
              handled: true,
              valid: false,
              errorType: "file",
              stdout: `rm: cannot remove '${t}': No such file or directory`,
              cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
            };
          }
          continue;
        }
        const st = fs.statSync(resolved.fullPath);
        if (st.isDirectory() && !recursive) {
          return {
            handled: true,
            valid: false,
            errorType: "flag",
            stdout: `rm: cannot remove '${t}': Is a directory`,
            cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
          };
        }
        fs.rmSync(resolved.fullPath, { recursive: true, force: true });
      }
      segOut = "";
    }

    // --- 9. `cp` / `mv` ---
    else if (bin === "cp" || bin === "mv") {
      const positionals = args.filter((a) => !a.startsWith("-"));
      if (positionals.length < 2) {
        return {
          handled: true,
          valid: false,
          errorType: "flag",
          stdout: `${bin}: missing destination file operand`,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      const src = resolveJailedPath(meta.root, meta.cwd, positionals[0]);
      const dst = resolveJailedPath(meta.root, meta.cwd, positionals[1]);
      if (!src.ok) {
        return { handled: true, valid: false, errorType: "security", stdout: src.error, cwdDisplay: formatCwdDisplay(meta.root, meta.cwd) };
      }
      if (!dst.ok) {
        return { handled: true, valid: false, errorType: "security", stdout: dst.error, cwdDisplay: formatCwdDisplay(meta.root, meta.cwd) };
      }
      if (!fs.existsSync(src.fullPath)) {
        return {
          handled: true,
          valid: false,
          errorType: "file",
          stdout: `${bin}: cannot stat '${positionals[0]}': No such file or directory`,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      const finalDst =
        fs.existsSync(dst.fullPath) && fs.statSync(dst.fullPath).isDirectory()
          ? path.join(dst.fullPath, path.basename(src.fullPath))
          : dst.fullPath;
      fs.mkdirSync(path.dirname(finalDst), { recursive: true });
      if (bin === "cp") {
        fs.cpSync(src.fullPath, finalDst, { recursive: true });
      } else {
        fs.renameSync(src.fullPath, finalDst);
      }
      segOut = "";
    }

    // --- 10. `echo` ---
    else if (bin === "echo") {
      segOut = args.join(" ");
    }

    // --- 11. `cat`, `nl`, `head`, `tail` ---
    else if (bin === "cat" || bin === "nl" || bin === "head" || bin === "tail") {
      const numbered = bin === "nl" || args.some((a) => a === "-n" && bin === "cat");
      const fileArg = args.find((a, idx, arr) => {
        if (a.startsWith("-")) return false;
        const prev = arr[idx - 1];
        if ((bin === "head" || bin === "tail") && prev && ["-n", "-c"].includes(prev)) {
          return false;
        }
        return true;
      });
      if (!fileArg) {
        return {
          handled: true,
          valid: false,
          errorType: "file",
          stdout: `${bin}: missing file operand`,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      // Handle virtual /var/log/syslog cleanly outside sandbox root
      if (fileArg === "/var/log/syslog" || fileArg === "/var/log/nginx/error.log") {
        return {
          handled: false,
          valid: true,
          stdout: "",
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      const resolved = resolveJailedPath(meta.root, meta.cwd, fileArg);
      if (!resolved.ok) {
        return {
          handled: true,
          valid: false,
          errorType: "security",
          stdout: resolved.error,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      if (!fs.existsSync(resolved.fullPath) || fs.statSync(resolved.fullPath).isDirectory()) {
        return {
          handled: true,
          valid: false,
          errorType: "file",
          stdout: `${bin}: ${fileArg}: No such file or directory`,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      const rawContent = fs.readFileSync(resolved.fullPath, "utf8");
      if (bin === "head" || bin === "tail") {
        segOut = applyPipeFilter(
          rawContent,
          `${bin} ${args.filter((a) => a !== fileArg).join(" ")}`
        );
      } else if (numbered) {
        segOut = rawContent
          .split("\n")
          .map((l, i) => `${String(i + 1).padStart(4, " ")}  ${l}`)
          .join("\n");
      } else {
        segOut = rawContent;
      }

      // Attach inline code block when inspecting diff, faulty source, or service configs
      const faultyRel = getFaultySourcePath(meta.scenarioId);
      if (
        resolved.relPath === "deploy-hotfix.diff" ||
        resolved.relPath.endsWith(".diff") ||
        resolved.relPath.endsWith(".patch")
      ) {
        attachedCodeBlock = getFaultyCodeBlock(meta, "diff", faultyRel);
      } else if (
        resolved.relPath === faultyRel ||
        resolved.relPath === "src/services/idempotency.ts" ||
        resolved.relPath === "deployment.yaml" ||
        resolved.relPath === "nginx.conf" ||
        resolved.relPath === "config/redis.conf" ||
        resolved.relPath.endsWith(".ts") ||
        resolved.relPath.endsWith(".yaml") ||
        resolved.relPath.endsWith(".json") ||
        resolved.relPath.endsWith(".sql")
      ) {
        attachedCodeBlock = getFaultyCodeBlock(meta, "file", resolved.relPath);
      }
    }

    // --- 12. `grep` ---
    else if (bin === "grep" || bin === "egrep") {
      const positionals = args.filter((a) => !a.startsWith("-"));
      const pattern = positionals[0] ?? "";
      const targetArg = positionals[1];
      if (!targetArg) {
        return {
          handled: false,
          valid: true,
          stdout: "",
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      if (targetArg === "/var/log/syslog" || targetArg === "/var/log/nginx/error.log") {
        return {
          handled: false,
          valid: true,
          stdout: "",
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      const resolved = resolveJailedPath(meta.root, meta.cwd, targetArg);
      if (!resolved.ok) {
        return {
          handled: true,
          valid: false,
          errorType: "security",
          stdout: resolved.error,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      if (!fs.existsSync(resolved.fullPath)) {
        return {
          handled: true,
          valid: false,
          errorType: "file",
          stdout: `grep: ${targetArg}: No such file or directory`,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      const content = fs.readFileSync(resolved.fullPath, "utf8");
      const flags = args.filter((a) => a.startsWith("-")).join(" ");
      segOut = applyPipeFilter(content, `grep ${flags} "${pattern}"`);
    }

    // --- 13. `sed` (supports real in-place `-i` editing like `sed -i 's/old/new/g' file`) ---
    else if (bin === "sed") {
      const inPlace = args.some((a) => a === "-i" || a.startsWith("-i"));
      const exprArg = args.find((a) => !a.startsWith("-"));
      const fileArg = args.filter((a) => !a.startsWith("-"))[1];
      if (!exprArg || !fileArg) {
        return {
          handled: true,
          valid: false,
          errorType: "flag",
          stdout: "sed: usage: sed [-i] 's/pattern/replacement/[g]' <file>",
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      const sedMatch = exprArg.match(/^s(.)(.*?)\1(.*?)\1([gi]*)$/);
      if (!sedMatch) {
        return {
          handled: true,
          valid: false,
          errorType: "flag",
          stdout: `sed: -e expression #1: invalid substitution '${exprArg}'`,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      const resolved = resolveJailedPath(meta.root, meta.cwd, fileArg);
      if (!resolved.ok) {
        return {
          handled: true,
          valid: false,
          errorType: "security",
          stdout: resolved.error,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      if (!fs.existsSync(resolved.fullPath)) {
        return {
          handled: true,
          valid: false,
          errorType: "file",
          stdout: `sed: can't read ${fileArg}: No such file or directory`,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      const orig = fs.readFileSync(resolved.fullPath, "utf8");
      const flags = sedMatch[4] || "";
      const re = new RegExp(sedMatch[2], flags);
      const updated = orig
        .split("\n")
        .map((line) => line.replace(re, sedMatch[3]))
        .join("\n");

      if (inPlace) {
        const writeRes = writeSandboxFile(sessionId, scenarioId, resolved.relPath, updated);
        if (writeRes.ok) {
          attachedCodeBlock = writeRes.codeBlock;
        }
        segOut = `[sed] Updated ${resolved.relPath} in place. Run 'npm test' or 'verify-fix' to benchmark.`;
      } else {
        segOut = updated;
      }
    }

    // --- 14. `git` / `diff` / `kubectl diff` ---
    else if (
      bin === "git" ||
      bin === "diff" ||
      ((bin === "kubectl" || bin === "k") && args[0]?.toLowerCase() === "diff")
    ) {
      const faultyRel = getFaultySourcePath(meta.scenarioId);
      if (bin === "git" && args[0] === "status") {
        const block = getFaultyCodeBlock(meta, "diff", faultyRel);
        segOut = [
          "On branch main",
          block.isPatched
            ? `Changes not staged for commit:\n  modified:   ${faultyRel} (patched locally)`
            : `Your branch is ahead of 'origin/main' by 1 commit (hotfix v2.18.4).\n  faulty file: ${faultyRel}`,
        ].join("\n");
      } else if (bin === "git" && args[0] === "log" && !args.includes("-p")) {
        segOut = [
          "commit 8a4f21c9e0b1 (HEAD -> main) — 14 minutes ago",
          "Author: release-bot <ci@offgrid.dev>",
          `    Hotfix touching ${faultyRel}`,
          "",
          "commit 9f2c1041a8d2 — 2 days ago",
          "Author: platform-sre <sre@offgrid.dev>",
          "    Stable baseline release",
        ].join("\n");
      } else {
        const block = getFaultyCodeBlock(meta, "diff", faultyRel);
        attachedCodeBlock = block;
        segOut = (block.diffLines ?? []).join("\n");
      }
    }

    // --- 15. `node` (restricted vm execution inside sandbox) ---
    else if (bin === "node") {
      const logs: string[] = [];
      let codeToRun = "";
      const evalIdx = args.findIndex((a) => a === "-e" || a === "--eval");
      if (evalIdx !== -1 && args[evalIdx + 1]) {
        codeToRun = args[evalIdx + 1];
      } else if (args[0]) {
        const resolved = resolveJailedPath(meta.root, meta.cwd, args[0]);
        if (!resolved.ok) {
          return {
            handled: true,
            valid: false,
            errorType: "security",
            stdout: resolved.error,
            cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
          };
        }
        if (!fs.existsSync(resolved.fullPath)) {
          return {
            handled: true,
            valid: false,
            errorType: "file",
            stdout: `node: Error: Cannot find module '${args[0]}'`,
            cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
          };
        }
        const raw = fs.readFileSync(resolved.fullPath, "utf8");
        codeToRun = resolved.fullPath.endsWith(".ts")
          ? ts.transpileModule(raw, {
              compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
            }).outputText
          : raw;
      } else {
        segOut = `Node.js ${process.version} (restricted sandbox VM)`;
      }

      if (codeToRun) {
        try {
          const ctx = vm.createContext({
            console: {
              log: (...vals: unknown[]) => logs.push(vals.map(String).join(" ")),
              error: (...vals: unknown[]) => logs.push(vals.map(String).join(" ")),
            },
            exports: {},
            module: { exports: {} },
          });
          const res = vm.runInContext(codeToRun, ctx, { timeout: 500 });
          if (logs.length === 0 && res !== undefined) {
            logs.push(String(res));
          }
          segOut = logs.join("\n");
        } catch (err) {
          return {
            handled: true,
            valid: false,
            errorType: "runtime",
            stdout: `node: ${err instanceof Error ? err.message : String(err)}`,
            cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
          };
        }
      }
    }

    // Apply downstream pipes (`| grep`, `| head`, `| tail`, `| nl`, `| wc -l`)
    for (let p = 1; p < pipes.length; p++) {
      segOut = applyPipeFilter(segOut, pipes[p]);
    }

    // Apply output redirection (`>` / `>>`) if present
    if (redirectMode && redirectTarget) {
      const resolved = resolveJailedPath(meta.root, meta.cwd, redirectTarget);
      if (!resolved.ok) {
        return {
          handled: true,
          valid: false,
          errorType: "security",
          stdout: resolved.error,
          cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
        };
      }
      fs.mkdirSync(path.dirname(resolved.fullPath), { recursive: true });
      if (redirectMode === "append") {
        fs.appendFileSync(resolved.fullPath, `${segOut}\n`, "utf8");
      } else {
        fs.writeFileSync(resolved.fullPath, `${segOut}\n`, "utf8");
      }
      segOut = "";
    }

    if (segOut) {
      outputs.push(segOut);
    }
  }

  return {
    handled: anyHandled,
    valid: true,
    stdout: outputs.join("\n"),
    cwdDisplay: formatCwdDisplay(meta.root, meta.cwd),
    codeBlock: attachedCodeBlock,
    benchmark: benchmarkOutcome,
  };
}
