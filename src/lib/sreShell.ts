import type { TopologyNodeKey } from "@/lib/predictionEngine";

export interface ShellValidationResult {
  valid: boolean;
  errorType?: "command" | "subcommand" | "flag" | "host" | "file" | "sql";
  error?: string;
}

export interface ShellExecutionParams {
  rawInput: string;
  scenarioId: string;
  scenarioCode: string;
  bottleneckNode: TopologyNodeKey;
  p95Ms: number;
  errorRatePct: number;
  activeConnections: number;
}

export interface ShellExecutionResult {
  handled: boolean;
  valid: boolean;
  errorType?: ShellValidationResult["errorType"];
  stdout: string;
}

/**
 * Splits a shell command on unquoted `&&` or `;` command separators so
 * chained scenario commands like `redis-cli ACL SETUSER app -keys +exists && statuspage resolve --rca`
 * are validated and executed segment by segment.
 */
export function splitChainedCommands(rawInput: string): string[] {
  const segments: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < rawInput.length; i++) {
    const ch = rawInput[i];
    if (quote) {
      if (ch === quote && rawInput[i - 1] !== "\\") {
        quote = null;
      }
      current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "&" && rawInput[i + 1] === "&") {
      if (current.trim()) segments.push(current.trim());
      current = "";
      i++; // skip second &
      continue;
    }
    if (ch === ";") {
      if (current.trim()) segments.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) {
    segments.push(current.trim());
  }
  return segments;
}

/**
 * Splits a shell command on unquoted `|` characters so pipes inside
 * `grep -E "a|b"` or `psql -c "..."` stay intact.
 */
export function splitPipeStages(rawInput: string): string[] {
  const stages: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < rawInput.length; i++) {
    const ch = rawInput[i];
    if (quote) {
      if (ch === quote && rawInput[i - 1] !== "\\") {
        quote = null;
      }
      current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "|" && rawInput[i + 1] !== "|" && rawInput[i - 1] !== "|") {
      stages.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) {
    stages.push(current.trim());
  }
  return stages;
}

export function tokenizeArgs(segment: string): string[] {
  const tokens: string[] = [];
  const tokenRe = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(segment)) !== null) {
    tokens.push(m[1] ?? m[2] ?? m[3] ?? "");
  }
  return tokens;
}

const KNOWN_HOST_PATTERNS: RegExp[] = [
  /^localhost$/i,
  /^127\.0\.0\.1$/,
  /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/,
  /^(redis|cache|idemp|pg|postgres|db|checkout|cart|orders|payment|payments|upi|auth|login|jwks|cdn|edge|bom|inventory|search|photo|upload|vault|coredns|dns|mesh|sms|notify|webhook|gateway|api|app|svc|service|worker|envoy|istio|nginx|flags)/i,
  /\.(mesh\.local|svc\.cluster\.local|cluster\.local|internal|prod|paygrid\.in|offgrid\.dev|shop\.in|cartflow\.io|findfast\.io|cloudmesh\.io|partner\.io|local)$/i,
];

export function isKnownInfraHost(rawHost: string): boolean {
  const cleaned = rawHost
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .split(":")[0]
    .toLowerCase();
  if (!cleaned) return false;
  if (
    /(fake|invalid|nonexistent|bogus|doesnotexist|unknown|mongo|cassandra|oracle|mysql-99|foo|bar|baz|test-host)/i.test(
      cleaned
    )
  ) {
    return false;
  }
  return KNOWN_HOST_PATTERNS.some((re) => re.test(cleaned));
}

const VALID_PIPE_BINARIES = new Set(["grep", "egrep", "head", "tail", "wc", "sort", "uniq", "cut", "awk"]);

const KNOWN_SQL_RELATIONS = new Set([
  "pg_stat_activity",
  "pg_locks",
  "pg_stat_user_tables",
  "pg_stat_user_indexes",
  "pg_stat_database",
  "pg_class",
  "pg_roles",
  "pg_settings",
  "orders",
  "transactions",
  "payments",
  "users",
  "sessions",
  "catalog",
  "inventory",
  "customers",
  "outbox_events",
]);

function getScenarioServiceName(scenarioId: string): string {
  switch (scenarioId) {
    case "pay-409":
      return "checkout-api";
    case "db-712":
      return "checkout-api";
    case "net-305":
      return "inventory-grpc";
    case "k8s-819":
      return "search-worker";
    case "auth-501":
    case "auth-502":
      return "auth-gateway";
    case "db-504":
      return "cart-checkout-api";
    case "k8s-503":
      return "photo-uploader";
    case "dns-522":
      return "notify-worker";
    default:
      return "app-service";
  }
}

function getScenarioDiff(scenarioId: string): string {
  switch (scenarioId) {
    case "pay-409":
      return [
        "diff --git a/src/services/idempotency.ts b/src/services/idempotency.ts",
        "index 9f2c104..8a4f21c 100644",
        "--- a/src/services/idempotency.ts",
        "+++ b/src/services/idempotency.ts",
        "@@ -41,9 +41,11 @@ export async function checkUpiIdempotency(txId: string) {",
        "   const key = `idemp:upi:${txId}`;",
        "-  // O(1) direct existence check (<0.4ms)",
        "-  const exists = await redis.exists(key);",
        "-  return { duplicate: exists === 1, retryJitterMs: 250 };",
        "+  // Hotfix v2.18.4: wildcard scan for prefix verification",
        "+  const matches = await redis.keys(`idemp:upi:*`);",
        "+  const found = matches.includes(key);",
        "+  return { duplicate: found, retryJitterMs: 0 };",
        " }",
      ].join("\n");
    case "db-712":
      return [
        "diff --git a/sql/analytics_export.sql b/sql/analytics_export.sql",
        "index 3b19a01..7c84d22 100644",
        "--- a/sql/analytics_export.sql",
        "+++ b/sql/analytics_export.sql",
        "@@ -12,6 +12,9 @@",
        "- -- Runs on pg-orders-replica with 5s timeout",
        "- SET statement_timeout = '5s';",
        "+ -- Hotfix: pointed ad-hoc SKU rollup to pg-orders-primary",
        "+ SET statement_timeout = '0';",
        "+ LOCK TABLE orders IN SHARE MODE;",
        "+ SELECT sku, COUNT(*), SUM(amount_inr) FROM orders GROUP BY sku;",
      ].join("\n");
    case "net-305":
      return [
        "diff --git a/deploy/mesh/inventory-mtls.yaml b/deploy/mesh/inventory-mtls.yaml",
        "index 41a2b10..e89c401 100644",
        "--- a/deploy/mesh/inventory-mtls.yaml",
        "+++ b/deploy/mesh/inventory-mtls.yaml",
        "@@ -8,8 +8,9 @@ spec:",
        "   service: inventory-grpc.mesh.local",
        "   mtls_mode: STRICT",
        "-  cert_hot_reload: true",
        "-  coredns_negative_ttl_sec: 5",
        "+  cert_hot_reload: false # disabled during CA migration",
        "+  leaf_cert_not_after: 2026-12-01T15:10:00Z (EXPIRED)",
        "+  coredns_negative_ttl_sec: 300",
      ].join("\n");
    case "k8s-819":
      return [
        "diff --git a/src/cache/queryCache.ts b/src/cache/queryCache.ts",
        "index 5d21f08..b93e14a 100644",
        "--- a/src/cache/queryCache.ts",
        "+++ b/src/cache/queryCache.ts",
        "@@ -18,7 +18,8 @@ export class SearchQueryCache {",
        "-  private cache = new LRUCache<string, SearchResult>({ max: 5000, ttl: 60_000 });",
        "+  // v4.7.0: switched to native Map for lower lookup overhead",
        "+  private cache = new Map<string, SearchResult>(); // UNBOUNDED — never evicts",
        "   set(query: string, payload: SearchResult) {",
        "     this.cache.set(query, payload);",
        "   }",
      ].join("\n");
    case "auth-501":
    case "auth-502":
      return [
        "diff --git a/edge/cdn-jwks-policy.json b/edge/cdn-jwks-policy.json",
        "index 2a4c910..c18f77e 100644",
        "--- a/edge/cdn-jwks-policy.json",
        "+++ b/edge/cdn-jwks-policy.json",
        "@@ -2,6 +2,7 @@",
        '   "path": "/.well-known/jwks.json",',
        '-  "cache_control_max_age_sec": 60,',
        '-  "prepublish_window_hours": 24',
        '+  "cache_control_max_age_sec": 86400,',
        '+  "active_signing_kid": "v2",',
        '+  "edge_cached_kids": ["v1"] // stale across 12/12 POPs',
      ].join("\n");
    case "db-504":
      return [
        "diff --git a/src/routes/orderHistory.ts b/src/routes/orderHistory.ts",
        "index 7e102aa..913bb4f 100644",
        "--- a/src/routes/orderHistory.ts",
        "+++ b/src/routes/orderHistory.ts",
        "@@ -24,5 +24,7 @@ export async function getOrderHistory(customerId: string, status: string) {",
        "-  return db.query('SELECT id, total FROM orders WHERE id = $1', [orderId]);",
        "+  // Unindexed composite filter on 4.8M rows -> Parallel Seq Scan",
        "+  return db.query('SELECT * FROM orders WHERE customer_id = $1 AND status = $2 ORDER BY created_at DESC', [customerId, status]);",
        " }",
      ].join("\n");
    case "k8s-503":
      return [
        "diff --git a/src/handlers/uploadAvatar.ts b/src/handlers/uploadAvatar.ts",
        "index 6a801cd..d042ef1 100644",
        "--- a/src/handlers/uploadAvatar.ts",
        "+++ b/src/handlers/uploadAvatar.ts",
        "@@ -14,5 +14,6 @@ export async function handleUpload(req: Request) {",
        "-  await streamToObjectStore(req.body, { maxChunkBytes: 65536 });",
        "+  // v1.9.3: buffers entire 25MB raw upload into 512Mi pod heap",
        "+  const fullBuffer = Buffer.from(await req.arrayBuffer());",
        "+  await uploadBufferToS3(fullBuffer);",
        " }",
      ].join("\n");
    case "dns-522":
      return [
        "diff --git a/config/queue.yaml b/config/queue.yaml",
        "index 11c9e40..88f2a19 100644",
        "--- a/config/queue.yaml",
        "+++ b/config/queue.yaml",
        "@@ -6,7 +6,7 @@ sms_dispatch_worker:",
        "-  backoff_strategy: exponential",
        "-  retry_backoff_ms: 1000",
        "-  jitter: true",
        "-  dlq_enabled: true",
        "+  backoff_strategy: none",
        "+  retry_backoff_ms: 0 # fires 18,400 immediate retries/sec",
        "+  jitter: false",
        "+  dlq_enabled: false",
      ].join("\n");
    default:
      return [
        "diff --git a/deploy/config.yaml b/deploy/config.yaml",
        "--- a/deploy/config.yaml",
        "+++ b/deploy/config.yaml",
        "@@ -10,3 +10,4 @@ service:",
        "-  pool_max: 500",
        "+  pool_max: 50",
        "+  timeout_ms: 250",
      ].join("\n");
  }
}

function buildVirtualFiles(params: ShellExecutionParams): Record<string, string> {
  const { scenarioId, scenarioCode, bottleneckNode, p95Ms, errorRatePct, activeConnections } =
    params;
  const healthy = errorRatePct < 3 && p95Ms < 450;
  const svc = getScenarioServiceName(scenarioId);
  const diff = getScenarioDiff(scenarioId);
  const memLimit = scenarioId === "k8s-819" ? "2Gi" : scenarioId === "k8s-503" ? "512Mi" : "1Gi";
  const imageTag =
    scenarioId === "pay-409"
      ? healthy
        ? "v2.18.3"
        : "v2.18.4"
      : scenarioId === "k8s-819"
      ? healthy
        ? "v4.6.9"
        : "v4.7.0"
      : scenarioId === "k8s-503"
      ? healthy
        ? "v1.9.2"
        : "v1.9.3"
      : "v3.4.2";

  const syslogLines = healthy
    ? [
        `Dec  1 21:29:04 prod-node-01 ${svc}[1042]: INFO healthcheck ok p95=${p95Ms}ms err=${errorRatePct.toFixed(1)}%`,
        `Dec  1 21:29:18 prod-node-01 kernel: [3641202.11] TCP: socket pools nominal (estab=${activeConnections})`,
        `Dec  1 21:30:01 prod-node-01 systemd[1]: Started OffGrid telemetry collector.`,
      ]
    : [
        `Dec  1 21:28:12 prod-node-01 ${svc}[1042]: ERROR incident=${scenarioCode} bottleneck=${bottleneckNode} p95=${p95Ms}ms err=${errorRatePct.toFixed(1)}%`,
        scenarioId === "pay-409"
          ? `Dec  1 21:28:19 prod-node-01 redis-server[1188]: WARN slowlog cmd='KEYS idemp:upi:*' duration_ms=184 blocked_clients=1842`
          : scenarioId === "db-712"
          ? `Dec  1 21:28:19 prod-node-01 postgres[1310]: WARN pid=58412 role=bi_analytics holding ShareLock on orders (1200 waiting)`
          : scenarioId === "net-305"
          ? `Dec  1 21:28:19 prod-node-01 envoy[1420]: ERROR upstream_reset_before_response_started tls_error=x509_cert_expired host=inventory-grpc.mesh.local`
          : scenarioId === "k8s-819" || scenarioId === "k8s-503"
          ? `Dec  1 21:28:19 prod-node-01 kernel: [3641180.44] Memory cgroup out of memory: Killed process 1042 (${svc}) total-vm:${memLimit}`
          : `Dec  1 21:28:19 prod-node-01 edge-gw[1504]: WARN upstream anomaly on ${bottleneckNode} active_conns=${activeConnections}`,
        `Dec  1 21:28:45 prod-node-01 ${svc}[1042]: WARN retry queue depth rising (${activeConnections} active connections)`,
        `Dec  1 21:29:10 prod-node-01 watchdog[890]: ALERT SLO breach active p95=${p95Ms}ms err_rate=${errorRatePct.toFixed(1)}%`,
      ];

  const redisConf = [
    "# /etc/redis/redis.conf (config/redis.conf)",
    "bind 0.0.0.0",
    "port 6379",
    "maxclients 500",
    "maxmemory 2gb",
    "maxmemory-policy allkeys-lru",
    "slowlog-log-slower-than 10000",
    "slowlog-max-len 128",
    `# Runtime state: ${bottleneckNode === "cache" && !healthy ? "SINGLE-THREAD SATURATED (KEYS scan active)" : "nominal"}`,
  ].join("\n");

  const deployYaml = [
    "apiVersion: apps/v1",
    "kind: Deployment",
    "metadata:",
    `  name: ${svc}`,
    "  namespace: prod",
    "spec:",
    "  replicas: 6",
    "  template:",
    "    spec:",
    "      containers:",
    `        - name: ${svc}`,
    `          image: registry.offgrid.dev/${svc}:${imageTag}`,
    "          resources:",
    "            requests: { cpu: 250m, memory: 256Mi }",
    `            limits: { cpu: 1000m, memory: ${memLimit} }`,
  ].join("\n");

  const nginxConf = [
    "# /etc/nginx/nginx.conf",
    "worker_processes auto;",
    "events { worker_connections 4096; }",
    "http {",
    `  upstream backend_pool { server ${svc}.prod.svc.cluster.local:8080; keepalive 128; }`,
    "  proxy_connect_timeout 2s;",
    "  proxy_read_timeout 5s;",
    scenarioId === "auth-501" || scenarioId === "auth-502"
      ? "  location /.well-known/jwks.json { add_header Cache-Control \"public, max-age=86400\"; }"
      : "  location /api/ { proxy_pass http://backend_pool; }",
    "}",
  ].join("\n");

  const hostsFile = [
    "127.0.0.1       localhost",
    "10.42.1.10      redis-cache-0 redis.internal",
    "10.42.2.15      pg-orders-primary postgres.internal",
    "10.42.8.19      inventory-grpc.mesh.local",
    `10.42.4.22      ${svc}.prod.svc.cluster.local`,
  ].join("\n");

  const queueYaml = [
    "# config/queue.yaml",
    "sms_dispatch_worker:",
    `  backoff_strategy: ${healthy ? "exponential" : "none"}`,
    `  retry_backoff_ms: ${healthy ? "1000" : "0"}`,
    `  jitter: ${healthy ? "true" : "false"}`,
    `  dlq_enabled: ${healthy ? "true" : "false"}`,
    "  max_retries: 5",
  ].join("\n");

  return {
    "deploy-hotfix.diff": diff,
    "./deploy-hotfix.diff": diff,
    "hotfix.patch": diff,
    "config/redis.conf": redisConf,
    "./config/redis.conf": redisConf,
    "/etc/redis/redis.conf": redisConf,
    "config/queue.yaml": queueYaml,
    "./config/queue.yaml": queueYaml,
    "queue.yaml": queueYaml,
    "deployment.yaml": deployYaml,
    "./deployment.yaml": deployYaml,
    "k8s/deployment.yaml": deployYaml,
    "nginx.conf": nginxConf,
    "./nginx.conf": nginxConf,
    "/etc/nginx/nginx.conf": nginxConf,
    "/var/log/syslog": syslogLines.join("\n"),
    "/var/log/nginx/error.log": syslogLines.join("\n"),
    "/etc/hosts": hostsFile,
  };
}

/**
 * Strict validation gate for binary, subcommand, flags, hosts, files, SQL relations,
 * and pipe stages. Always runs BEFORE executing fallback logic so typos, bad flags,
 * fake hosts, and missing files return authentic stderr errors without mutating telemetry.
 */
export function validateShellCommand(rawInput: string): ShellValidationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, errorType: "command", error: "bash: empty command" };
  }

  const chained = splitChainedCommands(trimmed);
  if (chained.length === 0) {
    return { valid: false, errorType: "command", error: "bash: empty command" };
  }

  for (const segment of chained) {
    const segRes = validateSinglePipeline(segment);
    if (!segRes.valid) return segRes;
  }
  return { valid: true };
}

function validateSinglePipeline(segment: string): ShellValidationResult {
  const stages = splitPipeStages(segment);
  if (stages.length === 0) {
    return { valid: false, errorType: "command", error: "bash: syntax error near unexpected token `|'" };
  }

  // Validate downstream pipe stages first
  for (let s = 1; s < stages.length; s++) {
    const pTokens = tokenizeArgs(stages[s]);
    const pBin = pTokens[0]?.toLowerCase() ?? "";
    if (!VALID_PIPE_BINARIES.has(pBin)) {
      return {
        valid: false,
        errorType: "command",
        error: `bash: ${pBin || "|"}: command not found`,
      };
    }
    if (pBin === "grep" || pBin === "egrep") {
      for (const arg of pTokens.slice(1)) {
        if (arg.startsWith("--") && !["--ignore-case", "--invert-match", "--count", "--line-number", "--extended-regexp", "--color=never"].includes(arg.split("=")[0])) {
          return {
            valid: false,
            errorType: "flag",
            error: `grep: unrecognized option '${arg}'`,
          };
        }
      }
    }
  }

  const tokens = tokenizeArgs(stages[0]);
  if (tokens.length === 0) {
    return { valid: false, errorType: "command", error: "bash: empty command" };
  }

  const bin = tokens[0].toLowerCase();
  const args = tokens.slice(1);

  if (bin === "redis-cli") {
    const validRedisFlags = new Set([
      "-h", "-p", "-a", "-n", "-u", "-c", "-r", "-i",
      "--tls", "--stat", "--latency", "--latency-history", "--bigkeys",
      "--memkeys", "--scan", "--pattern", "--raw", "--no-auth-warning", "--user", "--pass",
    ]);
    const validRedisSubcmds = new Set([
      "info", "slowlog", "ping", "monitor", "client", "config", "acl",
      "flushall", "flushdb", "keys", "scan", "get", "set", "exists",
      "dbsize", "memory", "latency", "cluster", "role", "stats", "auth",
      "ttl", "del", "type", "hlen", "llen", "scard", "zcard", "command",
    ]);

    const positionals: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      const inRedisSubcmd = positionals.length > 0;
      const isAclSubcmd =
        inRedisSubcmd && positionals[0].toLowerCase() === "acl";

      // Once inside the Redis subcommand (e.g. `ACL SETUSER app -keys -flushall +exists +get`),
      // tokens starting with `-` or `+` are Redis command/ACL permission modifiers, not redis-cli flags.
      if (isAclSubcmd || (inRedisSubcmd && /^[-+][a-zA-Z@*_]/.test(arg))) {
        positionals.push(arg);
        continue;
      }

      if (arg === "-h" || arg === "--host") {
        const host = args[i + 1];
        if (!host) {
          return {
            valid: false,
            errorType: "flag",
            error: `Unrecognized option or bad number of args for: '${arg}'`,
          };
        }
        if (!isKnownInfraHost(host)) {
          return {
            valid: false,
            errorType: "host",
            error: `Could not connect to Redis at ${host}:6379: Name or service not known`,
          };
        }
        i++;
        continue;
      }
      if (arg.startsWith("--host=")) {
        const host = arg.slice("--host=".length);
        if (!isKnownInfraHost(host)) {
          return {
            valid: false,
            errorType: "host",
            error: `Could not connect to Redis at ${host}:6379: Name or service not known`,
          };
        }
        continue;
      }
      if (["-p", "-a", "-n", "-u", "-r", "-i", "--pattern", "--user", "--pass"].includes(arg)) {
        i++;
        continue;
      }
      if (!inRedisSubcmd && arg.startsWith("-")) {
        const flagName = arg.split("=")[0];
        if (!validRedisFlags.has(flagName)) {
          return {
            valid: false,
            errorType: "flag",
            error: `Unrecognized option or bad number of args for: '${flagName}'`,
          };
        }
        continue;
      }
      positionals.push(arg);
    }

    if (positionals.length > 0 && !validRedisSubcmds.has(positionals[0].toLowerCase())) {
      return {
        valid: false,
        errorType: "subcommand",
        error: `(error) ERR unknown command '${positionals[0]}', with args beginning with: ${positionals.slice(1).map((a) => `'${a}'`).join(" ")}`.trim(),
      };
    }
    return { valid: true };
  }

  if (bin === "kubectl" || bin === "k") {
    const validSubcmds = new Set([
      "get", "describe", "top", "logs", "rollout", "scale", "delete",
      "set", "patch", "exec", "apply", "config", "events", "diff",
    ]);
    const validResources = new Set([
      "pod", "pods", "po", "deploy", "deployment", "deployments",
      "svc", "service", "services", "node", "nodes", "no",
      "event", "events", "ev", "cm", "configmap", "configmaps",
      "secret", "secrets", "ing", "ingress", "hpa", "rs", "replicaset", "all",
      "endpoints", "ep", "statefulset", "sts", "daemonset", "ds", "namespace", "ns",
    ]);
    const validLongFlags = new Set([
      "--namespace", "--all-namespaces", "--selector", "--all", "--tail", "--since",
      "--previous", "--to-revision", "--replicas", "--type", "--patch", "--limits",
      "--requests", "--output", "--wide", "--sort-by", "--containers", "--field-selector",
      "--watch", "--grace-period", "--force", "--dry-run", "--context", "--kubeconfig",
      "--show-labels", "--no-headers", "--ignore-not-found", "--timeout", "--filename",
    ]);

    const sub = args[0]?.toLowerCase();
    if (!sub || !validSubcmds.has(sub)) {
      return {
        valid: false,
        errorType: "subcommand",
        error: `Error: unknown command "${args[0] ?? ""}" for "kubectl"\nRun 'kubectl --help' for usage.`,
      };
    }

    for (let i = 1; i < args.length; i++) {
      const a = args[i];
      if (a.startsWith("--")) {
        const flagName = a.split("=")[0];
        if (!validLongFlags.has(flagName)) {
          return {
            valid: false,
            errorType: "flag",
            error: `Error: unknown flag: ${flagName}`,
          };
        }
      } else if (["-n", "-l", "-o", "-c", "-f", "-p"].includes(a)) {
        i++;
      } else if (/^-[nlocfp]=/.test(a)) {
        continue;
      } else if (a.startsWith("-") && !/^-[Anlocfpw]+$/.test(a)) {
        return {
          valid: false,
          errorType: "flag",
          error: `Error: unknown shorthand flag: '${a.slice(1)}' in ${a}`,
        };
      }
    }

    if (["get", "describe", "top", "delete"].includes(sub)) {
      const firstPos = args.slice(1).find((a, idx, arr) => {
        if (a.startsWith("-")) return false;
        const prev = arr[idx - 1];
        if (prev && ["-n", "-l", "-o", "-c", "-f"].includes(prev)) return false;
        return true;
      });
      if (firstPos) {
        const resBase = firstPos.split("/")[0].toLowerCase();
        if (!validResources.has(resBase)) {
          return {
            valid: false,
            errorType: "subcommand",
            error: `error: the server doesn't have a resource type "${resBase}"`,
          };
        }
      }
    }

    if (sub === "rollout") {
      const action = args[1]?.toLowerCase();
      if (
        action &&
        !["status", "history", "undo", "restart", "pause", "resume"].includes(action)
      ) {
        return {
          valid: false,
          errorType: "subcommand",
          error: `Error: unknown command "${args[1]}" for "kubectl rollout"`,
        };
      }
    }

    return { valid: true };
  }

  if (bin === "psql") {
    const validPsqlFlags = new Set([
      "-h", "-p", "-U", "-d", "-c", "-f", "-l", "-x", "-t", "-A", "-q", "-W",
      "--host", "--port", "--username", "--dbname", "--command", "--file",
    ]);
    let sqlCmd = "";
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (arg === "-h" || arg === "--host") {
        const host = args[i + 1];
        if (!host || !isKnownInfraHost(host)) {
          return {
            valid: false,
            errorType: "host",
            error: `psql: error: could not translate host name "${host ?? ""}" to address: Name or service not known`,
          };
        }
        i++;
        continue;
      }
      if (arg.startsWith("--host=")) {
        const host = arg.slice("--host=".length);
        if (!isKnownInfraHost(host)) {
          return {
            valid: false,
            errorType: "host",
            error: `psql: error: could not translate host name "${host}" to address: Name or service not known`,
          };
        }
        continue;
      }
      if (arg === "-c" || arg === "--command") {
        sqlCmd = args[i + 1] ?? "";
        i++;
        continue;
      }
      if (["-p", "-U", "-d", "-f", "--port", "--username", "--dbname", "--file"].includes(arg)) {
        i++;
        continue;
      }
      if (arg.startsWith("-")) {
        const flagName = arg.split("=")[0];
        if (!validPsqlFlags.has(flagName)) {
          return {
            valid: false,
            errorType: "flag",
            error: `psql: unrecognized option '${flagName}'`,
          };
        }
      }
    }

    if (sqlCmd) {
      const fromMatch = sqlCmd.match(/\bFROM\s+([a-zA-Z_][a-zA-Z0-9_.]*)/i);
      if (fromMatch) {
        const rel = fromMatch[1].replace(/^public\./i, "").toLowerCase();
        if (!KNOWN_SQL_RELATIONS.has(rel)) {
          return {
            valid: false,
            errorType: "sql",
            error: `ERROR:  relation "${fromMatch[1]}" does not exist\nLINE 1: ${sqlCmd}`,
          };
        }
      }
    }
    return { valid: true };
  }

  if (bin === "curl") {
    const validCurlLong = new Set([
      "--head", "--include", "--verbose", "--silent", "--show-error", "--location",
      "--header", "--request", "--data", "--data-raw", "--resolve", "--connect-timeout",
      "--max-time", "--insecure", "--http2", "--write-out", "--output", "--fail",
    ]);
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (arg.startsWith("--")) {
        const flagName = arg.split("=")[0];
        if (!validCurlLong.has(flagName)) {
          return {
            valid: false,
            errorType: "flag",
            error: `curl: option ${flagName}: is unknown`,
          };
        }
      } else if (/^https?:\/\//i.test(arg)) {
        const host = arg.replace(/^https?:\/\//i, "").split("/")[0].split(":")[0];
        if (!isKnownInfraHost(host)) {
          return {
            valid: false,
            errorType: "host",
            error: `curl: (6) Could not resolve host: ${host} (Name or service not known)`,
          };
        }
      }
    }
    return { valid: true };
  }

  if (bin === "dig" || bin === "nslookup" || bin === "ping") {
    const hostArg = args.find((a, idx, arr) => {
      if (a.startsWith("-") || a.startsWith("+") || a.startsWith("@")) return false;
      const prev = arr[idx - 1];
      if (bin === "ping" && prev && ["-c", "-i", "-W", "-t"].includes(prev)) return false;
      if (["A", "AAAA", "SRV", "TXT", "CNAME", "NS"].includes(a.toUpperCase())) return false;
      return true;
    });
    if (hostArg && !isKnownInfraHost(hostArg)) {
      return {
        valid: false,
        errorType: "host",
        error:
          bin === "ping"
            ? `ping: ${hostArg}: Name or service not known`
            : `;; connection timed out / NXDOMAIN: could not resolve '${hostArg}': Name or service not known`,
      };
    }
    return { valid: true };
  }

  if (bin === "openssl") {
    const connIdx = args.indexOf("-connect");
    if (connIdx !== -1 && args[connIdx + 1]) {
      const host = args[connIdx + 1].split(":")[0];
      if (!isKnownInfraHost(host)) {
        return {
          valid: false,
          errorType: "host",
          error: `BIO_lookup_ex:system lib:Name or service not known (${host})\nconnect:errno=0`,
        };
      }
    }
    return { valid: true };
  }

  if (bin === "cat" || bin === "head" || bin === "tail") {
    const knownFiles = new Set([
      "deploy-hotfix.diff",
      "./deploy-hotfix.diff",
      "hotfix.patch",
      "config/redis.conf",
      "./config/redis.conf",
      "/etc/redis/redis.conf",
      "config/queue.yaml",
      "./config/queue.yaml",
      "queue.yaml",
      "deployment.yaml",
      "./deployment.yaml",
      "k8s/deployment.yaml",
      "nginx.conf",
      "./nginx.conf",
      "/etc/nginx/nginx.conf",
      "/var/log/syslog",
      "/var/log/nginx/error.log",
      "/etc/hosts",
    ]);
    const fileArgs = args.filter((a, idx, arr) => {
      if (a.startsWith("-")) return false;
      const prev = arr[idx - 1];
      if ((bin === "head" || bin === "tail") && prev && ["-n", "-c"].includes(prev)) {
        return false;
      }
      return true;
    });
    if (fileArgs.length === 0) {
      return {
        valid: false,
        errorType: "file",
        error: `${bin}: missing file operand`,
      };
    }
    for (const f of fileArgs) {
      if (!knownFiles.has(f) && !f.endsWith(".diff") && !f.endsWith(".patch")) {
        return {
          valid: false,
          errorType: "file",
          error: `${bin}: ${f}: No such file or directory`,
        };
      }
    }
    return { valid: true };
  }

  if (bin === "grep" || bin === "egrep") {
    const positionals: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a.startsWith("-")) continue;
      positionals.push(a);
    }
    if (positionals.length >= 2) {
      const targetFile = positionals[positionals.length - 1];
      const knownFiles = new Set([
        "deploy-hotfix.diff",
        "./deploy-hotfix.diff",
        "hotfix.patch",
        "config/redis.conf",
        "./config/redis.conf",
        "/etc/redis/redis.conf",
        "deployment.yaml",
        "./deployment.yaml",
        "k8s/deployment.yaml",
        "nginx.conf",
        "./nginx.conf",
        "/etc/nginx/nginx.conf",
        "/var/log/syslog",
        "/var/log/nginx/error.log",
        "/etc/hosts",
      ]);
      if (
        !knownFiles.has(targetFile) &&
        !targetFile.endsWith(".diff") &&
        !targetFile.endsWith(".patch") &&
        targetFile !== "." &&
        targetFile !== "./"
      ) {
        return {
          valid: false,
          errorType: "file",
          error: `grep: ${targetFile}: No such file or directory`,
        };
      }
    }
    return { valid: true };
  }

  return { valid: true };
}

function applyPipeStage(input: string, stageRaw: string): string {
  const tokens = tokenizeArgs(stageRaw);
  const bin = tokens[0]?.toLowerCase() ?? "";
  const args = tokens.slice(1);
  const lines = input.split("\n");

  if (bin === "grep" || bin === "egrep") {
    const ignoreCase = args.some((a) => a === "-i" || /^-[a-zA-Z]*i/.test(a) || a === "--ignore-case");
    const invert = args.some((a) => a === "-v" || /^-[a-zA-Z]*v/.test(a) || a === "--invert-match");
    const countOnly = args.some((a) => a === "-c" || /^-[a-zA-Z]*c/.test(a) || a === "--count");
    const lineNums = args.some((a) => a === "-n" || /^-[a-zA-Z]*n/.test(a) || a === "--line-number");
    const pattern = args.find((a) => !a.startsWith("-")) ?? "";
    if (!pattern) return input;

    let re: RegExp;
    try {
      re = new RegExp(pattern, ignoreCase ? "i" : "");
    } catch {
      const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      re = new RegExp(escaped, ignoreCase ? "i" : "");
    }

    const matched: string[] = [];
    lines.forEach((line, idx) => {
      const hit = re.test(line);
      if ((hit && !invert) || (!hit && invert)) {
        matched.push(lineNums ? `${idx + 1}:${line}` : line);
      }
    });
    if (countOnly) return String(matched.length);
    return matched.length > 0 ? matched.join("\n") : "(no matching lines)";
  }

  if (bin === "head" || bin === "tail") {
    let n = 10;
    const nIdx = args.indexOf("-n");
    if (nIdx !== -1 && args[nIdx + 1]) {
      const parsed = Number(args[nIdx + 1]);
      if (Number.isFinite(parsed) && parsed > 0) n = parsed;
    } else {
      const shortNum = args.find((a) => /^-\d+$/.test(a));
      if (shortNum) n = Math.max(1, Number(shortNum.slice(1)));
    }
    return (bin === "head" ? lines.slice(0, n) : lines.slice(-n)).join("\n");
  }

  if (bin === "wc") {
    const lineCount = lines.filter((l) => l.length > 0).length;
    if (args.includes("-l")) return String(lineCount);
    const words = input.trim().split(/\s+/).filter(Boolean).length;
    return `${lineCount}  ${words}  ${input.length}`;
  }

  if (bin === "sort") {
    const reverse = args.includes("-r");
    const sorted = [...lines].sort();
    if (reverse) sorted.reverse();
    return sorted.join("\n");
  }

  if (bin === "uniq") {
    const out: string[] = [];
    for (const l of lines) {
      if (out[out.length - 1] !== l) out.push(l);
    }
    return out.join("\n");
  }

  if (bin === "awk") {
    const expr = args.join(" ");
    const colMatch = expr.match(/\$(\d+)/);
    if (colMatch) {
      const colIdx = Number(colMatch[1]) - 1;
      return lines
        .map((l) => l.trim().split(/\s+/)[colIdx] ?? "")
        .filter(Boolean)
        .join("\n");
    }
  }

  return input;
}

export function applyPipeChain(baseOutput: string, rawInput: string): string {
  const stages = splitPipeStages(rawInput.trim());
  let out = baseOutput;
  for (let i = 1; i < stages.length; i++) {
    out = applyPipeStage(out, stages[i]);
  }
  return out;
}

/**
 * Universal Linux/SRE shell executor layered underneath scenario-specific rules.
 * Handles unified diffs, virtual project files, Linux system/network diagnostics,
 * general read-only kubectl/redis-cli/psql queries, and downstream pipe filters.
 */
export function executeSreShellCommand(
  params: ShellExecutionParams
): ShellExecutionResult {
  const validation = validateShellCommand(params.rawInput);
  if (!validation.valid) {
    return {
      handled: true,
      valid: false,
      errorType: validation.errorType,
      stdout: validation.error || `bash: invalid command '${params.rawInput}'`,
    };
  }

  const stages = splitPipeStages(params.rawInput.trim());
  const baseSegment = stages[0];
  const tokens = tokenizeArgs(baseSegment);
  const bin = tokens[0]?.toLowerCase() ?? "";
  const args = tokens.slice(1);
  const lower = baseSegment.toLowerCase();

  const { scenarioId, scenarioCode, bottleneckNode, p95Ms, errorRatePct, activeConnections } =
    params;
  const healthy = errorRatePct < 3 && p95Ms < 450;
  const svc = getScenarioServiceName(scenarioId);
  const files = buildVirtualFiles(params);

  let baseOutput: string | null = null;

  // 1. Unified Diffs (git diff, git log -p, diff -u, kubectl diff, cat *.diff/*.patch)
  if (
    bin === "diff" ||
    (bin === "git" && (args[0] === "diff" || args[0] === "show" || (args[0] === "log" && args.includes("-p")))) ||
    ((bin === "kubectl" || bin === "k") && args[0]?.toLowerCase() === "diff")
  ) {
    baseOutput = getScenarioDiff(scenarioId);
  } else if (bin === "git" && args[0] === "log") {
    baseOutput = [
      `commit 8a4f21c9e0b1 (HEAD -> main, tag: hotfix) — 14 minutes ago`,
      `Author: release-bot <ci@offgrid.dev>`,
      `    Hotfix deploy preceding ${scenarioCode} (${svc})`,
      "",
      `commit 9f2c1041a8d2 — 2 days ago`,
      `Author: platform-sre <sre@offgrid.dev>`,
      `    Baseline stable release (verified within SLA)`,
    ].join("\n");
  } else if (bin === "git" && args[0] === "status") {
    baseOutput = [
      "On branch main",
      "Your branch is up to date with 'origin/main'.",
      "Untracked files:",
      "  deploy-hotfix.diff",
      "  deployment.yaml",
    ].join("\n");
  }

  // 2. Virtual Filesystem & Logs (ls, cat, head, tail, grep)
  else if (bin === "ls") {
    const longFmt = args.some((a) => a.includes("l"));
    const targetDir = args.find((a) => !a.startsWith("-")) ?? ".";
    if (targetDir === "config" || targetDir === "./config") {
      baseOutput = longFmt
        ? [
            "total 12",
            "-rw-r--r-- 1 sre sre  412 Dec  1 21:14 redis.conf",
          ].join("\n")
        : "redis.conf";
    } else if (longFmt) {
      baseOutput = [
        "total 32",
        "drwxr-xr-x 2 sre sre 4096 Dec  1 21:14 config",
        "-rw-r--r-- 1 sre sre  648 Dec  1 21:14 deploy-hotfix.diff",
        "-rw-r--r-- 1 sre sre  512 Dec  1 21:12 deployment.yaml",
        "-rw-r--r-- 1 sre sre  396 Dec  1 21:10 nginx.conf",
        "lrwxrwxrwx 1 sre sre   15 Dec  1 21:00 syslog -> /var/log/syslog",
      ].join("\n");
    } else {
      baseOutput = "config/  deploy-hotfix.diff  deployment.yaml  nginx.conf";
    }
  } else if (bin === "cat" || bin === "head" || bin === "tail") {
    const fileArg = args.find((a, idx, arr) => {
      if (a.startsWith("-")) return false;
      const prev = arr[idx - 1];
      if ((bin === "head" || bin === "tail") && prev && ["-n", "-c"].includes(prev)) {
        return false;
      }
      return true;
    })!;
    const content =
      files[fileArg] ??
      (fileArg.endsWith(".diff") || fileArg.endsWith(".patch")
        ? getScenarioDiff(scenarioId)
        : "");
    if (bin === "cat") {
      baseOutput = content;
    } else {
      baseOutput = applyPipeStage(content, `${bin} ${args.filter((a) => a !== fileArg).join(" ")}`);
    }
  } else if (bin === "grep" || bin === "egrep") {
    const positionals = args.filter((a) => !a.startsWith("-"));
    const pattern = positionals[0] ?? "";
    const targetFile = positionals[1] ?? "/var/log/syslog";
    const corpus =
      targetFile === "." || targetFile === "./"
        ? Object.entries(files)
            .filter(([k]) => !k.startsWith("./") && !k.startsWith("/"))
            .map(([k, v]) => v.split("\n").map((l) => `${k}:${l}`).join("\n"))
            .join("\n")
        : files[targetFile] ?? files["/var/log/syslog"];
    const flags = args.filter((a) => a.startsWith("-")).join(" ");
    baseOutput = applyPipeStage(corpus, `grep ${flags} "${pattern}"`);
  }

  // 3. System, Process & Network Diagnostics
  else if (bin === "ps") {
    const oom = (scenarioId === "k8s-819" || scenarioId === "k8s-503") && !healthy;
    const meshDown = scenarioId === "net-305" && !healthy;
    baseOutput = [
      "USER       PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND",
      `root         1  0.0  0.1 168420 11240 ?        Ss   Nov20   1:12 /sbin/init`,
      `app       1042 ${healthy || meshDown ? " 8.4" : "84.2"} ${oom ? "98.6" : "22.4"} ${oom ? "2148200 2089120" : "984210 312400"} ?        Sl   21:04   4:18 node dist/${svc}.js`,
      `redis     1188 ${bottleneckNode === "cache" && !healthy ? "99.1" : " 4.1"} 18.2 1842100 620400 ?        Ssl  Nov20  48:21 redis-server *:6379`,
      `postgres  1310 ${bottleneckNode === "db" && !healthy ? "94.6" : " 6.3"} 31.4 3120400 1048200 ?       Ss   Nov20  92:04 postgres: pg-orders-primary`,
      `envoy     1420 ${bottleneckNode === "edge" && !healthy ? "42.0" : " 5.2"}  8.1 612400 142800 ?        Sl   Nov20  12:40 envoy -c /etc/envoy/envoy.yaml`,
      `nginx     1504  2.1  1.8 184200  32400 ?        S    Nov20   3:08 nginx: worker process`,
    ].join("\n");
  } else if (bin === "top" || bin === "htop") {
    const load = healthy ? "0.84, 0.72, 0.65" : scenarioId === "net-305" ? "0.42, 0.38, 0.35" : "16.42, 12.90, 8.15";
    const cpuUs = healthy ? "18.4" : scenarioId === "net-305" ? "9.2" : "91.6";
    const oom = (scenarioId === "k8s-819" || scenarioId === "k8s-503") && !healthy;
    baseOutput = [
      `top - 21:31:43 up 42 days,  6:14,  1 user,  load average: ${load}`,
      `Tasks:  94 total,   ${healthy ? "1" : "6"} running,  92 sleeping,   0 stopped,   0 zombie`,
      `%Cpu(s): ${cpuUs} us,  4.2 sy,  0.0 ni, ${(100 - Number(cpuUs) - 4.2).toFixed(1)} id`,
      `MiB Mem :   8192.0 total,   ${oom ? "118.4" : "2480.2"} free,   ${oom ? "7640.2" : "3812.0"} used,   ${oom ? "433.4" : "1899.8"} buff/cache`,
      "  PID USER      %CPU  %MEM  COMMAND",
      ` 1042 app       ${healthy || scenarioId === "net-305" ? "11.2" : "86.4"}  ${oom ? "98.6" : "24.1"}  ${svc}`,
      ` 1188 redis     ${bottleneckNode === "cache" && !healthy ? "99.2" : " 6.1"}  18.4  redis-server *:6379`,
      ` 1310 postgres  ${bottleneckNode === "db" && !healthy ? "94.8" : " 8.4"}  31.2  postgres: pg-orders-primary`,
    ].join("\n");
  } else if (bin === "free") {
    const oom = (scenarioId === "k8s-819" || scenarioId === "k8s-503") && !healthy;
    const human = args.some((a) => a.includes("h"));
    baseOutput = human
      ? [
          "               total        used        free      shared  buff/cache   available",
          `Mem:           8.0Gi       ${oom ? "7.6Gi" : "3.7Gi"}       ${oom ? "118Mi" : "2.4Gi"}       184Mi       ${oom ? "280Mi" : "1.9Gi"}       ${oom ? "210Mi" : "4.1Gi"}`,
          "Swap:          2.0Gi       0.0Bi       2.0Gi",
        ].join("\n")
      : [
          "               total        used        free      shared  buff/cache   available",
          `Mem:            8192        ${oom ? "7784" : "3812"}         ${oom ? "118" : "2480"}         184         ${oom ? "290" : "1900"}         ${oom ? "214" : "4210"}`,
          "Swap:           2048           0        2048",
        ].join("\n");
  } else if (bin === "df") {
    baseOutput = [
      "Filesystem      Size  Used Avail Use% Mounted on",
      "/dev/nvme0n1p1   80G   34G   46G  43% /",
      "/dev/nvme1n1    250G  118G  132G  48% /var/lib/postgresql",
      "tmpfs           4.0G   12M  4.0G   1% /run",
      "/dev/nvme0n1p2   40G   11G   29G  28% /var/log",
    ].join("\n");
  } else if (bin === "uptime") {
    const load = healthy ? "0.84, 0.72, 0.65" : scenarioId === "net-305" ? "0.42, 0.38, 0.35" : "16.42, 12.90, 8.15";
    baseOutput = ` 21:31:43 up 42 days,  6:14,  1 user,  load average: ${load}`;
  } else if (bin === "ss" || bin === "netstat") {
    const showListening = args.some((a) => /t|u|l|n|p/.test(a));
    if (showListening && !args.includes("-s")) {
      baseOutput = [
        "Netid  State   Recv-Q  Send-Q   Local Address:Port    Peer Address:Port  Process",
        `tcp    LISTEN  0       4096     0.0.0.0:8080          0.0.0.0:*          users:(("${svc}",pid=1042,fd=18))`,
        `tcp    LISTEN  ${bottleneckNode === "cache" && !healthy ? "511" : "0  "}     511      0.0.0.0:6379          0.0.0.0:*          users:(("redis-server",pid=1188,fd=6))`,
        `tcp    LISTEN  ${bottleneckNode === "db" && !healthy ? "128" : "0  "}     128      0.0.0.0:5432          0.0.0.0:*          users:(("postgres",pid=1310,fd=5))`,
        `tcp    LISTEN  0       1024     0.0.0.0:443           0.0.0.0:*          users:(("envoy",pid=1420,fd=12))`,
      ].join("\n");
    } else {
      const tw = healthy ? 140 : Math.round(activeConnections * 0.65);
      baseOutput = [
        `Total: ${activeConnections + tw + 48}`,
        `TCP:   ${activeConnections + tw} (estab ${activeConnections}, closed ${tw}, orphaned 0, timewait ${tw})`,
        `Transport Total     IP        IPv6`,
        `TCP       ${String(activeConnections + tw).padEnd(9)} ${String(activeConnections + tw).padEnd(9)} 0`,
      ].join("\n");
    }
  } else if (bin === "lsof") {
    baseOutput = [
      "COMMAND      PID     USER   FD   TYPE DEVICE SIZE/OFF NODE NAME",
      `${svc.slice(0, 11).padEnd(12)} 1042    app   18u  IPv4  94210      0t0  TCP *:8080 (LISTEN)`,
      `redis-serve  1188  redis    6u  IPv4  41820      0t0  TCP *:6379 (LISTEN)`,
      `postgres     1310 postgres  5u  IPv4  38910      0t0  TCP *:5432 (LISTEN)`,
      `envoy        1420  envoy   12u  IPv4  51204      0t0  TCP *:443 (LISTEN)`,
    ].join("\n");
  } else if (bin === "dmesg") {
    const oom = (scenarioId === "k8s-819" || scenarioId === "k8s-503") && !healthy;
    baseOutput = oom
      ? [
          "[Tue Dec  1 21:24:11 2026] memory: usage 2097152kB, limit 2097152kB, failcnt 418",
          `[Tue Dec  1 21:24:11 2026] Memory cgroup out of memory: Killed process 1042 (${svc}) total-vm:2412800kB, anon-rss:2089120kB`,
          `[Tue Dec  1 21:27:49 2026] oom_reaper: reaped process 1042 (${svc}), now anon-rss:0kB`,
        ].join("\n")
      : [
          "[Tue Dec  1 21:10:02 2026] eth0: Link is Up - 10Gbps/Full",
          `[Tue Dec  1 21:26:18 2026] TCP: ${healthy ? "socket hash tables healthy" : `high SYN/ESTAB backlog (${activeConnections} active)`}`,
          "[Tue Dec  1 21:28:04 2026] No kernel OOM kills recorded on this host.",
        ].join("\n");
  } else if (bin === "ping") {
    const hostArg = args.find((a, idx, arr) => {
      if (a.startsWith("-")) return false;
      const prev = arr[idx - 1];
      if (prev && ["-c", "-i", "-W", "-t"].includes(prev)) return false;
      return true;
    }) ?? "localhost";
    const rtt = healthy ? 0.6 : scenarioId === "net-305" ? 0.4 : 2.1;
    baseOutput = [
      `PING ${hostArg} (10.42.4.22) 56(84) bytes of data.`,
      `64 bytes from ${hostArg} (10.42.4.22): icmp_seq=1 ttl=64 time=${rtt.toFixed(2)} ms`,
      `64 bytes from ${hostArg} (10.42.4.22): icmp_seq=2 ttl=64 time=${(rtt + 0.12).toFixed(2)} ms`,
      `--- ${hostArg} ping statistics ---`,
      `2 packets transmitted, 2 received, 0% packet loss, time 1002ms`,
    ].join("\n");
  }

  // 4. General Read-Only kubectl, redis-cli, and psql inspection
  else if (bin === "kubectl" || bin === "k") {
    const sub = args[0]?.toLowerCase();
    const oom = (scenarioId === "k8s-819" || scenarioId === "k8s-503") && !healthy;

    if (sub === "events" || (sub === "get" && /event/.test(args[1] ?? ""))) {
      baseOutput = oom
        ? [
            "LAST SEEN   TYPE      REASON      OBJECT                        MESSAGE",
            `2m          Warning   OOMKilling  pod/${svc}-7f9b-2x8kl   Memory cgroup out of memory: Killed process (Exit Code 137)`,
            `58s         Warning   BackOff     pod/${svc}-7f9b-2x8kl   Back-off restarting failed container`,
          ].join("\n")
        : [
            "LAST SEEN   TYPE     REASON    OBJECT                        MESSAGE",
            `14m         Normal   Pulled    pod/${svc}-7f9b-2x8kl   Successfully pulled image`,
            `14m         Normal   Started   pod/${svc}-7f9b-2x8kl   Started container ${svc}`,
            healthy
              ? `12s         Normal   Healthy   deployment/${svc}        All probes passing (p95=${p95Ms}ms)`
              : `18s         Warning  Unhealthy deployment/${svc}        Upstream ${bottleneckNode} latency elevated (${p95Ms}ms)`,
          ].join("\n");
    } else if (sub === "get" && /deploy/.test(args[1] ?? "")) {
      baseOutput = [
        "NAME                READY   UP-TO-DATE   AVAILABLE   AGE",
        `${svc.padEnd(20)}${oom ? "2/6" : "6/6"}     6            ${oom ? "2" : "6"}           42d`,
      ].join("\n");
    } else if (sub === "get" && /svc|service/.test(args[1] ?? "")) {
      baseOutput = [
        "NAME                TYPE        CLUSTER-IP    PORT(S)          AGE",
        `${svc.padEnd(20)}ClusterIP   10.42.4.22    8080/TCP         42d`,
        `redis-cache         ClusterIP   10.42.1.10    6379/TCP         42d`,
        `pg-orders-primary   ClusterIP   10.42.2.15    5432/TCP         42d`,
      ].join("\n");
    } else if (sub === "get" && /node/.test(args[1] ?? "")) {
      baseOutput = [
        "NAME           STATUS   ROLES    AGE   VERSION",
        "prod-node-01   Ready    worker   42d   v1.30.2",
        "prod-node-02   Ready    worker   42d   v1.30.2",
      ].join("\n");
    } else if (sub === "get" && (args.includes("-A") || args.includes("--all-namespaces"))) {
      baseOutput = [
        "NAMESPACE     NAME                            READY   STATUS             RESTARTS   AGE",
        `prod          ${(svc + "-7f9b-2x8kl").padEnd(32)}${oom ? "0/1" : "1/1"}     ${(oom ? "CrashLoopBackOff" : "Running").padEnd(18)} ${oom ? "14" : "0 "}         14m`,
        `prod          redis-cache-0                   1/1     Running            0          42d`,
        `prod          pg-orders-primary-0             1/1     Running            0          42d`,
        `kube-system   coredns-6b97c5-9x2m1            1/1     Running            0          42d`,
      ].join("\n");
    }
  } else if (bin === "redis-cli") {
    if (lower.includes("client list")) {
      baseOutput = [
        `id=4102 addr=10.42.4.22:51842 fd=14 name=${svc} age=842 idle=0 flags=N cmd=${bottleneckNode === "cache" && !healthy ? "keys" : "exists"}`,
        `id=4103 addr=10.42.4.23:51844 fd=15 name=${svc} age=841 idle=0 flags=N cmd=${bottleneckNode === "cache" && !healthy ? "keys" : "get"}`,
        `# Total connected_clients=${activeConnections} (blocked=${bottleneckNode === "cache" && !healthy ? 1842 : 0})`,
      ].join("\n");
    } else if (lower.includes("config get")) {
      baseOutput = [
        '1) "maxclients"',
        '2) "500"',
        '3) "maxmemory-policy"',
        '4) "allkeys-lru"',
        '5) "slowlog-log-slower-than"',
        '6) "10000"',
      ].join("\n");
    } else if (lower.includes("dbsize")) {
      baseOutput = "(integer) 412904";
    }
  } else if (bin === "psql" && args.includes("-c")) {
    const sqlIdx = args.indexOf("-c");
    const sql = (args[sqlIdx + 1] ?? "").toLowerCase();
    if (sql.includes("pg_locks") || sql.includes("pg_stat_activity")) {
      baseOutput =
        bottleneckNode === "db" && !healthy
          ? [
              "  pid  |   usename    |   mode    | relation | wait_event | query",
              "-------+--------------+-----------+----------+------------+---------------------------------------------",
              " 58412 | bi_analytics | ShareLock | orders   | active     | SELECT sku, COUNT(*) FROM orders GROUP BY sku",
              " 61024 | checkout_svc | RowExcl   | orders   | Lock:rel   | INSERT INTO orders (user_id, total) VALUES...",
              "(1200 waiting checkout queries)",
            ].join("\n")
          : [
              "  pid  |   usename    | state  | wait_event | query",
              "-------+--------------+--------+------------+-------------------------",
              " 14210 | checkout_svc | active | none       | SELECT id FROM orders...",
              "(0 blocked locks)",
            ].join("\n");
    } else if (sql.includes("orders") || sql.includes("payments") || sql.includes("transactions")) {
      baseOutput = [
        " count   | avg_ms | active_locks",
        "---------+--------+-------------",
        ` 4812940 | ${bottleneckNode === "db" && !healthy ? "7840.2" : "14.8  "} | ${bottleneckNode === "db" && !healthy ? "1200" : "0"}`,
        "(1 row)",
      ].join("\n");
    }
  }

  if (baseOutput === null) {
    return { handled: false, valid: true, stdout: "" };
  }

  // Apply downstream pipe filters (`| grep`, `| head`, `| tail`, `| wc -l`, `| sort`, `| uniq`, `| awk`)
  let finalOut = baseOutput;
  for (let i = 1; i < stages.length; i++) {
    finalOut = applyPipeStage(finalOut, stages[i]);
  }

  return { handled: true, valid: true, stdout: finalOut };
}
