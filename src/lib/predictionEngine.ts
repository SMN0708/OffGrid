import type { LogEntry, ScenarioDefinition, ScenarioNode } from "@/data/scenarios";
import { splitChainedCommands, splitPipeStages, validateShellCommand } from "@/lib/sreShell";

export type TopologyNodeKey = "users" | "edge" | "pods" | "cache" | "db";
export type NodeHealthStatus = "healthy" | "degraded" | "critical";
export type PredictionChoice = string;

export interface PredictionHypothesis {
  id: string;
  label: string;
  subtext: string;
  plainLabel: string;
  plainSubtext: string;
  curveEffect: "drop" | "steady" | "spike";
}

export const GENERAL_SHELL_CHOICE_ID = "general_shell_neutral";

export const GENERAL_SHELL_HYPOTHESIS: PredictionHypothesis = {
  id: GENERAL_SHELL_CHOICE_ID,
  label: "General workspace / shell check",
  subtext: "No traffic impact — local file, directory, or host utility",
  plainLabel: "General workspace / shell check (no traffic impact)",
  plainSubtext: "Local folder, file, or network check — won't change live traffic",
  curveEffect: "steady",
};

const GENERAL_UTILITY_BINS = new Set([
  "mkdir",
  "cd",
  "ls",
  "pwd",
  "ipconfig",
  "ifconfig",
  "ip",
  "touch",
  "cat",
  "nl",
  "head",
  "tail",
  "grep",
  "egrep",
  "echo",
  "cp",
  "mv",
  "rm",
  "clear",
  "help",
  "?",
  "node",
]);

/**
 * Returns true for general workspace / OS shell utility commands that should
 * auto-select the 4th neutral Prediction Gate option by default.
 */
export function isGeneralUtilityCommand(rawCommand: string): boolean {
  const firstSeg = splitChainedCommands(rawCommand.trim())[0] ?? rawCommand.trim();
  const firstPipe = splitPipeStages(firstSeg)[0] ?? firstSeg;
  const bin = firstPipe.split(/\s+/)[0]?.toLowerCase() ?? "";
  return GENERAL_UTILITY_BINS.has(bin);
}

export interface PredictionChoiceSet {
  prompt: string;
  plainPrompt: string;
  mode: "diagnostic" | "mutation";
  choices: PredictionHypothesis[];
  expectedChoiceId: string;
  defaultSelectedChoiceId?: string;
}

export interface ScenarioPredictionContext {
  scenarioId: string;
  errorRate: number;
  p95Latency: number;
  bottleneckNode: TopologyNodeKey;
  isConfigPatch?: boolean;
  isValidConfigPatch?: boolean;
  isInvalidConfigPatch?: boolean;
}

export interface TelemetryPoint {
  step: number;
  label: string;
  actualLatencyMs: number;
  predictedLatencyMs: number;
  actualErrorRate: number;
  predictedErrorRate: number;
  prediction?: PredictionChoice;
  actualOutcome?: PredictionChoice;
  predictedLabel?: string;
  predictedPlainLabel?: string;
  actualOutcomeLabel?: string;
  actualOutcomePlainLabel?: string;
  matched?: boolean;
}

export interface PredictionEngineState {
  scenarioId: string;
  errorRate: number;
  p95Latency: number;
  activeConnections: number;
  nodeHealth: Record<TopologyNodeKey, NodeHealthStatus>;
  bottleneckNode: TopologyNodeKey;
  diagnosticEvidenceCount: number;
  calibrationPoints: number;
  calibrationAttempts: number;
  calibrationHits: number;
  needsStabilization: boolean;
  telemetryHistory: TelemetryPoint[];
}

export interface ActionEvaluationResult {
  nextState: PredictionEngineState;
  actionKind: "diagnostic" | "remediation" | "destructive" | "neutral";
  actualOutcome: PredictionChoice;
  actualOutcomeLabel: string;
  actualOutcomePlainLabel: string;
  predictionMatched: boolean;
  pointsAwarded: number;
  summary: string;
  plainSummary: string;
  injectedLogs: LogEntry[];
  terminalFeedback: string;
}

export interface DynamicCliResponse {
  recognized: boolean;
  output: string;
  unlocksDiagnostic: boolean;
}

export interface CliValidationResult {
  valid: boolean;
  error?: string;
}

const VALID_COMMAND_PREFIXES: RegExp[] = [
  /^(kubectl|k)\s+\S+/,
  /^redis-cli(\s+|$)/,
  /^redis\s+(info|slowlog|monitor|ping|client|flushall|flushdb|acl)\b/,
  /^(pg_stat_activity|pg_locks)(\s+|$)/,
  /^(psql|pgbouncer)(\s+|$)/,
  /^explain(\s+analyze)?(\s+|$)/,
  /^(curl|dig|nslookup|openssl|ping|ipconfig|ifconfig|ip)(\s+|$)/,
  /^(top|htop|uptime|ss|netstat|lsof|free|df|ps|dmesg|cat|nl|head|tail|grep|egrep|diff|sed|kill)(\s+|$)/,
  /^(pwd|cd|ls|mkdir|touch|rm|cp|mv|echo|node|npm|verify-fix)(\s+|$)/,
  /^git\s+(diff|log|status|show)\b/,
  /^(vault|cdnctl|queue-cli|flags|rds-ctl|kms-policy|statuspage|ingress|ci|ledger|envoyctl|coredns|istioctl|cert-manager)(\s+|$)/,
  /^(help|\?|clear|status)(\s+|$)/,
];

export interface CommandTargetValidationResult {
  valid: boolean;
  errorType?: "command" | "host" | "flag" | "subcommand" | "file" | "sql";
  error?: string;
}

/**
 * Strict hostname, subcommand, flag, file, SQL, and pipe validator.
 * Delegates to the shared sreShell validator so fallback mode NEVER blindly
 * matches commands against non-existent hosts, bad flags, or missing files.
 */
export function validateCommandTargetAndFlags(
  rawInput: string
): CommandTargetValidationResult {
  return validateShellCommand(rawInput);
}

/**
 * Validates a typed CLI command BEFORE opening the Prediction Gate.
 * Rejects typos (e.g. `pg_state_activity`) so they never trigger predictions,
 * evidence collection, calibration points, or telemetry graph ticks.
 */
export function validateCliCommand(
  rawInput: string,
  extraValidCommands: string[] = []
): CliValidationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, error: "bash: empty command" };
  }

  const lower = trimmed.toLowerCase();
  const firstSegment = splitChainedCommands(trimmed)[0] ?? trimmed;
  const baseLower = (splitPipeStages(firstSegment)[0] ?? firstSegment).toLowerCase();

  if (
    extraValidCommands.some((cmd) => {
      const base = cmd.trim().toLowerCase();
      return base && (lower === base || lower.startsWith(`${base} `) || baseLower === base);
    })
  ) {
    return { valid: true };
  }

  if (VALID_COMMAND_PREFIXES.some((re) => re.test(baseLower))) {
    return { valid: true };
  }

  const cmdName = trimmed.split(/\s+/)[0];
  return {
    valid: false,
    error: `bash: ${cmdName}: command not found — try inspecting pods, cache, or db (e.g. kubectl get pods, redis-cli info, pg_stat_activity, curl -I, top, ss -s)`,
  };
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val * 10) / 10));
}

function nowTs(): string {
  const d = new Date();
  return `${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, "0")}`;
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const copy = [...items];
  let s = stableHash(seedStr) || 1;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const rand = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    const j = Math.floor(rand * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function getScenarioBottleneck(scenarioId: string): TopologyNodeKey {
  switch (scenarioId) {
    case "pay-409":
      return "cache";
    case "db-712":
    case "db-504":
      return "db";
    case "net-305":
    case "auth-501":
    case "auth-502":
    case "dns-522":
      return "edge";
    case "k8s-819":
    case "k8s-503":
      return "pods";
    default:
      return "pods";
  }
}

export function createInitialPredictionState(
  scenario: ScenarioDefinition,
  startNode: ScenarioNode
): PredictionEngineState {
  const bottleneck = getScenarioBottleneck(scenario.id);
  const baseP95 = Math.round(startNode.metrics.p99LatencyMs * 0.82);

  const nodeHealth: Record<TopologyNodeKey, NodeHealthStatus> = {
    users: startNode.metrics.errorRate > 25 ? "degraded" : "healthy",
    edge: bottleneck === "edge" ? "critical" : "degraded",
    pods: bottleneck === "pods" ? "critical" : "degraded",
    cache: bottleneck === "cache" ? "critical" : "healthy",
    db: bottleneck === "db" ? "critical" : "healthy",
  };

  return {
    scenarioId: scenario.id,
    errorRate: startNode.metrics.errorRate,
    p95Latency: baseP95,
    activeConnections: startNode.metrics.activeConnections,
    nodeHealth,
    bottleneckNode: bottleneck,
    diagnosticEvidenceCount: 0,
    calibrationPoints: 0,
    calibrationAttempts: 0,
    calibrationHits: 0,
    needsStabilization: false,
    telemetryHistory: [
      {
        step: 0,
        label: "T0",
        actualLatencyMs: baseP95,
        predictedLatencyMs: baseP95,
        actualErrorRate: startNode.metrics.errorRate,
        predictedErrorRate: startNode.metrics.errorRate,
      },
    ],
  };
}

export function classifyRawInput(
  rawInput: string,
  options?: { isValidConfigPatch?: boolean; isInvalidConfigPatch?: boolean }
): "diagnostic" | "remediation" | "destructive" | "neutral" {
  if (options?.isValidConfigPatch) return "remediation";
  if (options?.isInvalidConfigPatch) return "destructive";

  const text = rawInput.trim().toLowerCase();

  // 1. Destructive / risky commands that trigger cascading failure spikes
  const destructivePatterns = [
    /delete\s+pod.*--all/,
    /kubectl\s+delete\s+pod/,
    /flushall/,
    /flushdb/,
    /kill\s+-9/,
    /vacuum\s+full/,
    /drop\s+table/,
    /upi_idempotency=off/,
    /queue-cli\s+purge/,
    /rollout\s+restart/,
    /transit\/keys\/.*\/rotate/,
    /--unthrottled/,
    /--replicas=(15|20|24|30|60)/,
    /rds-ctl\s+(reboot|failover)/,
    /limits\/memory.*remove/,
    /mtls[=:\s]+permissive/,
    /create\s+index\s+(?!concurrently)/,
  ];
  if (destructivePatterns.some((re) => re.test(text))) {
    return "destructive";
  }

  // 2. Valid remediation commands or safe config patches
  const remediationPatterns = [
    /rollout\s+undo/,
    /create\s+index\s+concurrently/,
    /backoff=exp/,
    /backoff_strategy.*exponential/,
    /retry_backoff_ms/,
    /pool_max/,
    /redis_lookup_mode.*exists/,
    /cdnctl\s+purge/,
    /max-age=60/,
    /kms-policy\s+set/,
    /prepublish-window/,
    /acl\s+setuser.*-keys/,
    /pg_terminate_backend/,
    /statement_timeout/,
    /order_history_filter=off/,
    /consumer\s+(pause|resume)/,
    /streaming/,
    /v1\.9\.2/,
    /pgbouncer\s+(route|set)/,
    /cert-reload/,
    /cert_hot_reload/,
    /coredns\s+flush/,
    /flush_coredns_cache/,
    /cert-manager\s+(renew|alert|set)/,
    /v4\.6\.9/,
    /lru_bounded/,
    /upi_idempotency=on/,
    /v2\.18\.3/,
    /circuit-breaker/,
    /max-body-size/,
    /statuspage\s+resolve/,
    /config\s+set/,
    /flags\s+set/,
    /kubectl\s+(scale|set|patch)/,
    /^npm\s+test\b/,
    /^npm\s+run\s+verify-fix\b/,
    /^verify-fix\b/,
  ];
  if (remediationPatterns.some((re) => re.test(text))) {
    return "remediation";
  }

  // 3. Read-only diagnostics across Linux, K8s, Redis, Postgres, DNS/TLS, and HTTP
  const diagnosticPatterns = [
    /redis-cli/,
    /redis\s+(info|slowlog|monitor)/,
    /kubectl\s+(get|describe|top|logs|events|diff|rollout\s+history)/,
    /\bk\s+(get|describe|top|logs|events|diff)/,
    /pg_stat_activity/,
    /pg_locks/,
    /explain\s+analyze/,
    /\bpsql\b/,
    /\bdig\b/,
    /\bnslookup\b/,
    /\bopenssl\b/,
    /\bping\b/,
    /istioctl\s+(proxy-status|authn|describe|pc)/,
    /coredns\s+(status|cache|stats)/,
    /cert-manager\s+(status|get|describe)/,
    /\bgrep\b/,
    /\begrep\b/,
    /\bcat\b/,
    /\bhead\b/,
    /\btail\b/,
    /\bdiff\b/,
    /\bcurl\b/,
    /\btop\b/,
    /\bhtop\b/,
    /\buptime\b/,
    /\bss\b/,
    /\bnetstat\b/,
    /\blsof\b/,
    /\bfree\b/,
    /\bdf\b/,
    /\bps\b/,
    /\bdmesg\b/,
    /vault\s+read/,
    /queue-cli\s+(stats|dlq)/,
    /cdnctl\s+status/,
    /git\s+(diff|log|status|show)/,
    /^\s*(help|\?|status|ls)\b/,
  ];
  if (diagnosticPatterns.some((re) => re.test(text))) {
    return "diagnostic";
  }

  return "neutral";
}

/**
 * Generates 3 plausible, spoiler-free technical hypotheses tailored to the
 * queued command and scenario architecture—never labeling choices as 'safe' or 'read-only'.
 */
export function getPredictionChoices(
  rawCommand: string,
  scenarioContext: ScenarioPredictionContext
): PredictionChoiceSet {
  const actionKind = classifyRawInput(rawCommand, {
    isValidConfigPatch: scenarioContext.isValidConfigPatch,
    isInvalidConfigPatch: scenarioContext.isInvalidConfigPatch,
  });

  const isMutation =
    Boolean(scenarioContext.isConfigPatch) ||
    actionKind === "remediation" ||
    actionKind === "destructive";

  // 1. State-mutating commands / config patches
  if (isMutation) {
    const rawMutationChoices: PredictionHypothesis[] = [
      {
        id: "mut_drain_drop",
        label: "Immediate queue drain & latency drop",
        subtext: "Saturated path clears and p95 latency trends back to baseline",
        plainLabel: "Traffic clears & wait times drop",
        plainSubtext: "The jam clears up quickly and user requests start finishing fast again",
        curveEffect: "drop",
      },
      {
        id: "mut_cold_spike",
        label: "Brief spike from cold-start / failover",
        subtext: "Reconnect burst, table lock, or cache invalidation elevates errors",
        plainLabel: "Errors jump higher temporarily",
        plainSubtext: "Servers reconnecting at once, table locks, or wiped data make things worse first",
        curveEffect: "spike",
      },
      {
        id: "mut_shift_flat",
        label: "Load shifts with no latency relief",
        subtext: "Traffic relocates across nodes while the bottleneck stays saturated",
        plainLabel: "Traffic moves, but stays slow",
        plainSubtext: "Work shifts around without actually unclogging the jammed part",
        curveEffect: "steady",
      },
    ];

    const lower = rawCommand.trim().toLowerCase();
    const isIneffectiveShift =
      /kubectl\s+scale\s+deployment\/(checkout-api|cart-checkout-api|search-worker|photo-uploader)/.test(lower) ||
      /rollout\s+restart\s+deployment\/(auth-origin|checkout-api|inventory-grpc)/.test(lower) ||
      /statuspage\s+resolve\s+--skip/.test(lower);

    const expectedChoiceId = isIneffectiveShift
      ? "mut_shift_flat"
      : actionKind === "destructive"
      ? "mut_cold_spike"
      : "mut_drain_drop";

    return {
      prompt: "How will production telemetry react?",
      plainPrompt: "What will happen to live traffic after this change?",
      mode: "mutation",
      choices: [...rawMutationChoices, GENERAL_SHELL_HYPOTHESIS],
      expectedChoiceId,
    };
  }

  const isUtility = isGeneralUtilityCommand(rawCommand);

  // 2. Diagnostic / inspection probes
  const isRecovered =
    scenarioContext.errorRate < 3 && scenarioContext.p95Latency < 450;

  if (isRecovered) {
    const verifyChoices: PredictionHypothesis[] = [
      {
        id: "diag_recovered_ok",
        label: "Healthy baseline restored across nodes",
        subtext: "Latency, pool depth, and error ratio hold within target SLA",
        plainLabel: "Everything looks healthy again",
        plainSubtext: "Wait times are low, connections are free, and almost no users see errors",
        curveEffect: "steady",
      },
      {
        id: "diag_residual_queue",
        label: "Residual retry backlog still draining",
        subtext: "Secondary upstream queues remain elevated despite primary recovery",
        plainLabel: "Leftover retries are still clearing",
        plainSubtext: "The main fix worked, but a queue of old retries is still catching up",
        curveEffect: "steady",
      },
      {
        id: "diag_secondary_lag",
        label: "Downstream replication or cache lag",
        subtext: "Secondary nodes trail behind the recovered primary path",
        plainLabel: "Backup servers are still catching up",
        plainSubtext: "Some regional or replica servers haven't synced with the fix yet",
        curveEffect: "steady",
      },
    ];
    return {
      prompt: "What will this probe reveal?",
      plainPrompt: "What do you expect this check to show?",
      mode: "diagnostic",
      choices: [
        ...deterministicShuffle(
          verifyChoices,
          `${scenarioContext.scenarioId}:verify:${rawCommand}`
        ),
        GENERAL_SHELL_HYPOTHESIS,
      ],
      expectedChoiceId: isUtility ? GENERAL_SHELL_CHOICE_ID : "diag_recovered_ok",
      defaultSelectedChoiceId: isUtility ? GENERAL_SHELL_CHOICE_ID : undefined,
    };
  }

  let diagChoices: PredictionHypothesis[];
  let expectedChoiceId: string;

  switch (scenarioContext.scenarioId) {
    case "pay-409":
      diagChoices = [
        {
          id: "diag_compute_pods",
          label: "Compute / Pod saturation",
          subtext: "Checkout pods crashing or OOM-restarting under flash-sale volume",
          plainLabel: "Payment servers are crashing",
          plainSubtext: "The app servers themselves are restarting or running out of CPU/RAM",
          curveEffect: "steady",
        },
        {
          id: "diag_cache_bottleneck",
          label: "Cache / Upstream bottleneck (pods healthy)",
          subtext: "App pods running while Redis pool slots or slowlog commands stall",
          plainLabel: "Cache notepad is jammed (servers fine)",
          plainSubtext: "Payment servers are alive, but Redis lanes are full and stalling requests",
          curveEffect: "steady",
        },
        {
          id: "diag_db_locks",
          label: "Primary DB locks or pool exhaustion",
          subtext: "PostgreSQL query locks or max connections blocking ledger writes",
          plainLabel: "Main database is jammed",
          plainSubtext: "Payments are stuck waiting for the main database to finish locked writes",
          curveEffect: "steady",
        },
      ];
      expectedChoiceId = "diag_cache_bottleneck";
      break;

    case "db-712":
      diagChoices = [
        {
          id: "diag_db_locks",
          label: "Primary DB table lock queuing writes",
          subtext: "Unindexed analytics query holding a ShareLock on orders while pods stay healthy",
          plainLabel: "Database table lock is blocking checkouts",
          plainSubtext: "A slow analytics report locked the orders table, forcing 1,200 checkouts to wait in line",
          curveEffect: "steady",
        },
        {
          id: "diag_compute_pods",
          label: "Checkout API pod crash loop",
          subtext: "Application containers restarting or exhausting CPU under checkout traffic",
          plainLabel: "Checkout app servers are crashing",
          plainSubtext: "The checkout web servers keep restarting or maxing out CPU under load",
          curveEffect: "steady",
        },
        {
          id: "diag_cache_bottleneck",
          label: "Redis cache pool exhaustion",
          subtext: "Redis connection timeouts queuing requests before they ever reach Postgres",
          plainLabel: "Redis cache is out of lanes",
          plainSubtext: "Requests are stuck waiting on Redis before they ever reach the database",
          curveEffect: "steady",
        },
      ];
      expectedChoiceId = "diag_db_locks";
      break;

    case "net-305":
      diagChoices = [
        {
          id: "diag_mesh_mtls_dns",
          label: "Expired mTLS cert & stale CoreDNS cache",
          subtext: "Instant 503 handshake failures at mesh/DNS layer while app CPU & DB stay idle",
          plainLabel: "Expired security pass & stale address book",
          plainSubtext: "Traffic gets rejected in milliseconds at the front door before reaching inventory servers",
          curveEffect: "steady",
        },
        {
          id: "diag_compute_pods",
          label: "Inventory gRPC pod CPU saturation",
          subtext: "Backend inventory containers CPU-throttled or OOM-restarting under load",
          plainLabel: "Inventory servers are overloaded",
          plainSubtext: "The inventory app containers are maxing out CPU/RAM and dropping calls",
          curveEffect: "steady",
        },
        {
          id: "diag_db_locks",
          label: "Inventory DB connection pool exhaustion",
          subtext: "Database locks or full connection slots stalling gRPC stock lookups",
          plainLabel: "Inventory database is jammed",
          plainSubtext: "Inventory lookups are stuck waiting on locked tables in the database",
          curveEffect: "steady",
        },
      ];
      expectedChoiceId = "diag_mesh_mtls_dns";
      break;

    case "k8s-819":
      diagChoices = [
        {
          id: "diag_pod_oom",
          label: "Heap memory leak hitting 2Gi cgroup OOM",
          subtext: "search-worker containers exceeding 2Gi RAM limit with Exit Code 137 (OOMKilled)",
          plainLabel: "Search workers are leaking RAM and crashing",
          plainSubtext: "Memory keeps growing until Kubernetes kills the search pods at their 2GB cap",
          curveEffect: "steady",
        },
        {
          id: "diag_search_upstream",
          label: "Upstream search index shard throttling",
          subtext: "Search index storage rejecting queries while worker containers stay healthy",
          plainLabel: "Search storage index is slowing us down",
          plainSubtext: "Worker pods are fine, but the search index cluster is throttling requests",
          curveEffect: "steady",
        },
        {
          id: "diag_db_locks",
          label: "Primary DB lock contention on catalog",
          subtext: "Database row locks blocking search metadata syncs",
          plainLabel: "Main database is jammed",
          plainSubtext: "Search workers are stuck waiting for locked rows in the main database",
          curveEffect: "steady",
        },
      ];
      expectedChoiceId = "diag_pod_oom";
      break;

    case "auth-501":
    case "auth-502":
      diagChoices = [
        {
          id: "diag_origin_missing",
          label: "Origin signing mismatch in Vault",
          subtext: "Auth origin failing to publish the newly rotated signing key kid",
          plainLabel: "Main login server lost the new key",
          plainSubtext: "The central key vault or login server forgot to publish key v2",
          curveEffect: "steady",
        },
        {
          id: "diag_edge_cache_stale",
          label: "Edge CDN serving stale public key list",
          subtext: "Origin publishes both keys while edge caches pin an outdated v1-only copy",
          plainLabel: "Local CDN copy of keys is outdated",
          plainSubtext: "The main server has both keys, but edge caches are still handing out the old list",
          curveEffect: "steady",
        },
        {
          id: "diag_gateway_cpu",
          label: "Gateway pod CPU or socket exhaustion",
          subtext: "Edge gateways dropping tokens due to compute saturation",
          plainLabel: "Front-door servers are overloaded",
          plainSubtext: "Too many login requests are maxing out gateway CPU and dropping connections",
          curveEffect: "steady",
        },
      ];
      expectedChoiceId = "diag_edge_cache_stale";
      break;

    case "db-504":
      diagChoices = [
        {
          id: "diag_db_seqscan",
          label: "Unindexed table scan saturating DB CPU",
          subtext: "Full sequential scans on orders starving checkout write queries",
          plainLabel: "Slow full-table search is maxing out the database",
          plainSubtext: "A missing index forces the database to read millions of rows, blocking new carts",
          curveEffect: "steady",
        },
        {
          id: "diag_compute_pods",
          label: "Checkout API pod crash loop",
          subtext: "Application containers restarting or leaking memory under cart load",
          plainLabel: "Cart app servers are crashing",
          plainSubtext: "The checkout web servers keep restarting under shopping traffic",
          curveEffect: "steady",
        },
        {
          id: "diag_cache_bottleneck",
          label: "Cache pool exhaustion upstream",
          subtext: "Redis connection timeouts queuing requests before reaching Postgres",
          plainLabel: "Redis cache is out of lanes",
          plainSubtext: "Requests are getting stuck waiting on Redis before they ever reach Postgres",
          curveEffect: "steady",
        },
      ];
      expectedChoiceId = "diag_db_seqscan";
      break;

    case "k8s-503":
      diagChoices = [
        {
          id: "diag_pod_oom",
          label: "Container memory exhaustion (OOMKilled)",
          subtext: "Upload pods exceeding container memory limits and cycling restarts",
          plainLabel: "Upload servers are running out of RAM",
          plainSubtext: "Big photo uploads fill up the 512MB RAM cap, causing Kubernetes to kill and restart pods",
          curveEffect: "steady",
        },
        {
          id: "diag_object_store",
          label: "Object storage upstream throttling",
          subtext: "S3 write rate limits causing upload handlers to time out cleanly",
          plainLabel: "File storage (S3) is slowing us down",
          plainSubtext: "The photo servers are fine, but S3 storage is rejecting uploads too quickly",
          curveEffect: "steady",
        },
        {
          id: "diag_db_locks",
          label: "Profile DB lock contention",
          subtext: "Database row locks blocking avatar metadata updates",
          plainLabel: "Main database is jammed",
          plainSubtext: "Uploads are stuck waiting for locked profile rows in the database",
          curveEffect: "steady",
        },
      ];
      expectedChoiceId = "diag_pod_oom";
      break;

    case "dns-522":
      diagChoices = [
        {
          id: "diag_retry_storm",
          label: "Worker retry storm amplifying partner 429s",
          subtext: "Tight zero-delay retry loops flooding the slowed external gateway",
          plainLabel: "Nonstop instant retries are flooding the SMS partner",
          plainSubtext: "Workers keep retrying with 0ms pause, causing the partner to block us with 429 errors",
          curveEffect: "steady",
        },
        {
          id: "diag_pod_oom",
          label: "Worker pod OOM crash loop",
          subtext: "Notification consumers running out of RAM from large queue payloads",
          plainLabel: "Worker servers are crashing from low RAM",
          plainSubtext: "The background alert senders keep running out of memory and restarting",
          curveEffect: "steady",
        },
        {
          id: "diag_db_locks",
          label: "Primary DB locks stalling alert inserts",
          subtext: "Database write contention backing up outbound message jobs",
          plainLabel: "Main database is jammed",
          plainSubtext: "Messages are stuck waiting for locked writes in the main database",
          curveEffect: "steady",
        },
      ];
      expectedChoiceId = "diag_retry_storm";
      break;

    default:
      diagChoices = [
        {
          id: "diag_compute_pods",
          label: "Compute / Pod saturation",
          subtext: "Application replicas restarting or CPU-throttled under load",
          plainLabel: "App servers are crashing or overloaded",
          plainSubtext: "Containers are restarting or hitting their CPU/memory limits",
          curveEffect: "steady",
        },
        {
          id: "diag_cache_bottleneck",
          label: "Cache / Upstream bottleneck (pods healthy)",
          subtext: "Upstream cache or edge layer stalling while app pods stay alive",
          plainLabel: "Cache or edge layer is jammed (servers fine)",
          plainSubtext: "App servers are running normally, but the cache or edge layer is backed up",
          curveEffect: "steady",
        },
        {
          id: "diag_db_locks",
          label: "Primary DB locks or pool exhaustion",
          subtext: "Database queries or connection limits blocking incoming writes",
          plainLabel: "Main database is jammed",
          plainSubtext: "Requests are stuck waiting for locked writes or full connections in the database",
          curveEffect: "steady",
        },
      ];
      expectedChoiceId =
        scenarioContext.bottleneckNode === "db"
          ? "diag_db_locks"
          : scenarioContext.bottleneckNode === "pods"
          ? "diag_compute_pods"
          : "diag_cache_bottleneck";
      break;
  }

  return {
    prompt: "What will this probe reveal?",
    plainPrompt: "What do you expect this check to show?",
    mode: "diagnostic",
    choices: [
      ...deterministicShuffle(
        diagChoices,
        `${scenarioContext.scenarioId}:${rawCommand}`
      ),
      GENERAL_SHELL_HYPOTHESIS,
    ],
    expectedChoiceId: isUtility ? GENERAL_SHELL_CHOICE_ID : expectedChoiceId,
    defaultSelectedChoiceId: isUtility ? GENERAL_SHELL_CHOICE_ID : undefined,
  };
}

/**
 * State-aware CLI command-family parser.
 * Dynamically formats realistic Linux, K8s, Redis, Postgres, and HTTP terminal output
 * based on live errorRate, p95Latency, activeConnections, and bottleneckNode.
 */
export function formatDynamicCliOutput(
  state: PredictionEngineState,
  rawInput: string
): DynamicCliResponse {
  const trimmed = rawInput.trim();
  const lower = trimmed.toLowerCase();
  const healthy = state.errorRate < 3 && state.p95Latency < 450;
  const bn = state.bottleneckNode;

  // Strict hostname, subcommand, and flag validation so fallback never hallucinates clues
  const strictCheck = validateCommandTargetAndFlags(trimmed);
  if (!strictCheck.valid) {
    return {
      recognized: false,
      unlocksDiagnostic: false,
      output: strictCheck.error || `bash: invalid target or flag in '${trimmed}'`,
    };
  }

  if (/^(kubectl|k)\s+top\b/.test(lower)) {
    const isOom = (state.scenarioId === "k8s-819" || state.scenarioId === "k8s-503") && !healthy;
    const isMesh = state.scenarioId === "net-305" && !healthy;
    const appCpu = healthy || isMesh ? "110m" : state.nodeHealth.pods === "critical" ? "540m" : "220m";
    const appMem =
      state.scenarioId === "k8s-819" && !healthy
        ? "2041Mi / 2Gi"
        : state.scenarioId === "k8s-503" && !healthy
        ? "511Mi / 512Mi"
        : healthy
        ? "420Mi"
        : "390Mi";
    const podName =
      state.scenarioId === "k8s-819"
        ? "search-worker"
        : state.scenarioId === "k8s-503"
        ? "photo-uploader"
        : state.scenarioId === "net-305"
        ? "inventory-grpc"
        : state.scenarioId === "db-712" || state.scenarioId === "db-504"
        ? "checkout-api"
        : "app-service";
    const cacheCpu = state.nodeHealth.cache === "critical" ? "995m" : "120m";
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: [
        "NAME                            CPU(cores)   MEMORY(bytes)",
        `${(podName + "-7f9b8d-2x8kl").padEnd(32)}${appCpu.padEnd(13)}${appMem}`,
        `${(podName + "-7f9b8d-3c2am").padEnd(32)}${appCpu.padEnd(13)}${isOom ? appMem : appMem}`,
        `redis-cache-0                   ${cacheCpu.padEnd(13)}${state.nodeHealth.cache === "critical" ? "1890Mi" : "420Mi"}`,
        `pg-orders-primary               ${state.nodeHealth.db === "critical" ? "840m" : "190m"}        2410Mi`,
      ].join("\n"),
    };
  }

  if (/^(kubectl|k)\s+get\b/.test(lower)) {
    const isOom = (state.scenarioId === "k8s-819" || state.scenarioId === "k8s-503") && !healthy;
    const podStatus = isOom ? "CrashLoopBackOff" : "Running";
    const restarts = isOom ? "14" : "0";
    const ready = podStatus === "Running" ? "1/1" : "0/1";
    const podName =
      state.scenarioId === "k8s-819"
        ? "search-worker"
        : state.scenarioId === "k8s-503"
        ? "photo-uploader"
        : state.scenarioId === "net-305"
        ? "inventory-grpc"
        : state.scenarioId === "db-712" || state.scenarioId === "db-504"
        ? "checkout-api"
        : "app-worker";
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: [
        "NAME                            READY   STATUS             RESTARTS   P95_LATENCY",
        `${(podName + "-7f9b-2x8kl").padEnd(32)}${ready}     ${podStatus.padEnd(18)} ${restarts.padEnd(10)} ${state.p95Latency}ms`,
        `${(podName + "-7f9b-3c2am").padEnd(32)}${ready}     ${podStatus.padEnd(18)} ${restarts.padEnd(10)} ${state.p95Latency}ms`,
        `redis-cache-0                   1/1     Running            0          ${state.nodeHealth.cache === "critical" ? "SATURATED (99%)" : "healthy"}`,
        `pg-orders-primary               1/1     Running            0          ${state.nodeHealth.db === "critical" ? (state.scenarioId === "db-712" ? "LOCKED (1,200 waiting)" : "CPU 99% (SEQ SCAN)") : "healthy"}`,
      ].join("\n"),
    };
  }

  if (/^(kubectl|k)\s+describe\b/.test(lower)) {
    const oom = (state.scenarioId === "k8s-819" || state.scenarioId === "k8s-503") && !healthy;
    const limit = state.scenarioId === "k8s-819" ? "2Gi" : "512Mi";
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: [
        `Name:         ${state.scenarioId === "k8s-819" ? "search-worker-7f9b-2x8kl" : state.scenarioId === "k8s-503" ? "photo-uploader-7f9b-2x8kl" : `app-pod-${state.scenarioId}`}`,
        `Status:       ${oom ? "CrashLoopBackOff" : "Running"}`,
        `Last State:   ${oom ? `Terminated (Reason: OOMKilled, Exit Code: 137, Limit: ${limit})` : "Running (0 crashes)"}`,
        `Live Probe:   err_rate=${state.errorRate.toFixed(1)}% | p95=${state.p95Latency}ms | bottleneck=${bn.toUpperCase()}`,
      ].join("\n"),
    };
  }

  if (/^(kubectl|k)\s+logs\b/.test(lower)) {
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: healthy
        ? `[INFO] Requests succeeding normally (p95=${state.p95Latency}ms, err=${state.errorRate.toFixed(1)}%).`
        : `[ERROR] Upstream pressure on ${bn.toUpperCase()}: err_rate=${state.errorRate.toFixed(1)}%, p95=${state.p95Latency}ms, active_conns=${state.activeConnections}.`,
    };
  }

  if (/^redis-cli\b|^redis\s+(info|slowlog|monitor)/.test(lower)) {
    if (lower.includes("ping")) {
      return {
        recognized: true,
        unlocksDiagnostic: false,
        output: state.nodeHealth.cache === "critical" ? "PONG (delayed 184ms — event loop blocked)" : "PONG (0.4ms)",
      };
    }
    if (lower.includes("slowlog") || lower.includes("monitor")) {
      return {
        recognized: true,
        unlocksDiagnostic: true,
        output:
          state.nodeHealth.cache === "critical"
            ? [
                "1) (integer) 48219  duration_us=184200  cmd='KEYS idemp:upi:*' (scanning 412,900 keys)",
                "2) (integer) 48218  duration_us=179400  cmd='KEYS idemp:upi:*'",
                `# Warning: single-threaded Redis blocked; connected_clients=${state.activeConnections}`,
              ].join("\n")
            : [
                "1) (integer) 9012  duration_us=310  cmd='EXISTS idemp:upi:tx_8821'",
                "# Slowlog clean — no O(N) blocking commands detected.",
              ].join("\n"),
      };
    }
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: [
        "# Redis Telemetry",
        `connected_clients:${state.activeConnections}`,
        `blocked_clients:${state.nodeHealth.cache === "critical" ? 1842 : 0}`,
        `instantaneous_ops_per_sec:${state.nodeHealth.cache === "critical" ? 41200 : 3400}`,
        `cpu_state:${state.nodeHealth.cache === "critical" ? "99% SATURATED (KEYS scan active)" : "18% healthy"}`,
      ].join("\n"),
    };
  }

  if (/^(psql|pg_stat_activity|pg_locks|explain\s+analyze)\b/.test(lower)) {
    const dbHot = state.nodeHealth.db === "critical";
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: dbHot
        ? state.scenarioId === "db-712"
          ? [
              `pg-orders-primary | blocked_writes=1,200 | lock_holder_pid=58412 | p95=${state.p95Latency}ms`,
              "pid=58412 role=bi_analytics mode=ShareLock relation=orders duration=412s state=active query='SELECT ... FROM orders GROUP BY sku' (unindexed)",
              "pid=61024..62223 role=checkout_svc wait_event=Lock:relation query='INSERT INTO orders ...' (1,200 queued)",
            ].join("\n")
          : [
              `db_cpu=99.2% | active_conns=${Math.min(500, state.activeConnections)}/500 | p95=${state.p95Latency}ms`,
              "pid=41022 duration=14.8s state=active query='SELECT * FROM orders ...'",
            ].join("\n")
        : [
            `db_cpu=19.4% | active_conns=142/500 | query_p95=18ms | blocked_locks=0`,
            "STATUS: PostgreSQL primary is healthy.",
          ].join("\n"),
    };
  }

  if (/^(dig|nslookup)\b/.test(lower)) {
    const meshDown = state.scenarioId === "net-305" && !healthy;
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: meshDown
        ? [
            ";; ->>HEADER<<- opcode: QUERY, status: NXDOMAIN, id: 48219",
            ";; QUESTION SECTION: inventory-grpc.mesh.local. IN A",
            ";; AUTHORITY SECTION: mesh.local. 300 IN SOA ns.dns.mesh.local. (stale CoreDNS negative cache TTL=300s)",
          ].join("\n")
        : [
            ";; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: 19402",
            ";; ANSWER SECTION: inventory-grpc.mesh.local. 5 IN A 10.42.8.19",
          ].join("\n"),
    };
  }

  if (/^(openssl|istioctl|cert-manager|coredns)\b/.test(lower)) {
    const meshDown = state.scenarioId === "net-305" && !healthy;
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: meshDown
        ? [
            "subject=CN=inventory-grpc.mesh.local | issuer=CN=mesh-ca-prod",
            "Verify return code: 10 (certificate has expired — notAfter=14m ago)",
            "CoreDNS negative_cache_entries: 1 (inventory-grpc.mesh.local TTL=300s)",
          ].join("\n")
        : [
            "subject=CN=inventory-grpc.mesh.local | mTLS=STRICT",
            "Verify return code: 0 (ok — valid leaf cert, 89d remaining)",
            "CoreDNS negative_cache_entries: 0",
          ].join("\n"),
    };
  }

  if (/^curl\b/.test(lower)) {
    const isAuth = state.scenarioId === "auth-501" || state.scenarioId === "auth-502";
    const statusLine = healthy
      ? "HTTP/2 200 OK"
      : isAuth
      ? "HTTP/2 401 Unauthorized"
      : state.scenarioId === "dns-522"
      ? "HTTP/2 429 Too Many Requests"
      : "HTTP/2 503 Service Unavailable";
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: [
        statusLine,
        `x-edge-pop: bom-01`,
        `x-response-time: ${state.scenarioId === "net-305" && !healthy ? "4ms (instant TLS/DNS reject)" : `${state.p95Latency}ms`}`,
        `x-error-rate: ${state.errorRate.toFixed(1)}%`,
        isAuth && !healthy
          ? "x-cache: HIT | cache-control: public, max-age=86400 (stale JWKS v1-only)"
          : state.scenarioId === "net-305" && !healthy
          ? "x-envoy-upstream-reason: TLS handshake failure — x509: certificate has expired"
          : `x-bottleneck-hint: ${healthy ? "none" : bn}`,
      ].join("\n"),
    };
  }

  if (/^(top|htop|uptime)\b/.test(lower)) {
    const load = healthy ? "0.84, 0.72, 0.65" : state.scenarioId === "net-305" ? "0.42, 0.38, 0.35" : "18.42, 14.90, 9.15";
    const cpu = healthy ? "18.4% us" : state.scenarioId === "net-305" ? "9.2% us (idle)" : "94.6% us";
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: [
        `load average: ${load} | %Cpu(s): ${cpu} | p95=${state.p95Latency}ms | err=${state.errorRate.toFixed(1)}%`,
        "PID   USER      %CPU  %MEM  COMMAND",
        `1042  app       ${healthy || state.scenarioId === "net-305" ? "12.0" : "88.4"}  ${state.scenarioId === "k8s-819" && !healthy ? "99.8" : "24.1"}  ${state.scenarioId === "k8s-819" ? "search-worker" : "service-runtime"}`,
        `1188  redis     ${state.nodeHealth.cache === "critical" ? "99.1" : "8.2 "}  18.4  redis-server *:6379`,
        `1310  postgres  ${state.nodeHealth.db === "critical" ? "76.4" : "9.5 "}  31.2  postgres: pg-orders-primary`,
      ].join("\n"),
    };
  }

  if (/^(ss|netstat)\b/.test(lower)) {
    const tw = healthy ? 140 : Math.round(state.activeConnections * 0.65);
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: [
        `Total: ${state.activeConnections + tw}`,
        `TCP:   estab ${state.activeConnections}, closed ${tw}, orphaned 0, timewait ${tw}`,
        `Alert: ${
          healthy
            ? "Socket queues nominal."
            : `Elevated socket pressure (${state.activeConnections} active) targeting ${bn.toUpperCase()}.`
        }`,
      ].join("\n"),
    };
  }

  if (/^(free|df|ps|dmesg|grep|cat|tail)\b/.test(lower)) {
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: [
        `[${trimmed.split(/\s+/)[0]}] live_state: err=${state.errorRate.toFixed(1)}% p95=${state.p95Latency}ms conns=${state.activeConnections}`,
        `node_health: users=${state.nodeHealth.users} edge=${state.nodeHealth.edge} pods=${state.nodeHealth.pods} cache=${state.nodeHealth.cache} db=${state.nodeHealth.db}`,
        healthy
          ? "No active saturation signatures found."
          : `Primary anomaly concentrated at: ${bn.toUpperCase()} (${state.nodeHealth[bn]}).`,
      ].join("\n"),
    };
  }

  const cmdName = trimmed.split(/\s+/)[0];
  return {
    recognized: false,
    unlocksDiagnostic: false,
    output: `bash: ${cmdName}: command not found — try inspecting pods, cache, or db (e.g. kubectl get pods, redis-cli info, pg_stat_activity, curl -I, top, ss -s)`,
  };
}

/**
 * Maps user hypothesis intent + calibration accuracy to a distinct predicted_p95
 * so the dashed blue Predicted curve visually reflects what the user expected
 * instead of mirroring actual_p95.
 */
export function computePredictedP95(params: {
  prevActualP95: number;
  actualP95: number;
  accuracyPct: number;
  hypothesisId?: string;
  hypothesisLabel: string;
  hypothesisPlainLabel?: string;
  curveEffect?: "drop" | "steady" | "spike";
  isDiagnosticMode?: boolean;
  stepIndex?: number;
}): number {
  const {
    prevActualP95,
    actualP95,
    accuracyPct,
    hypothesisId,
    hypothesisLabel,
    hypothesisPlainLabel,
    curveEffect,
    isDiagnosticMode,
    stepIndex = 1,
  } = params;

  // 0. Neutral general workspace / shell check -> flat predicted curve
  if (hypothesisId === GENERAL_SHELL_CHOICE_ID) {
    return accuracyPct >= 75
      ? Math.max(80, Math.round(actualP95))
      : Math.max(120, Math.round(prevActualP95));
  }

  // Only keep predicted_p95 within ±3% of actual_p95 when the hypothesis accurately matches (>= 75%)
  if (accuracyPct >= 75) {
    const jitter = stepIndex % 2 === 0 ? 1.02 : 0.98;
    return Math.max(80, Math.round(actualP95 * jitter));
  }

  const combinedText = `${hypothesisId ?? ""} ${hypothesisLabel} ${hypothesisPlainLabel ?? ""}`.toLowerCase();

  // 1. User predicted a fix / recovery / healthy outcome -> dashed blue drops visibly toward recovery
  const predictedRecovery =
    curveEffect === "drop" ||
    hypothesisId === "mut_drain_drop" ||
    hypothesisId === "diag_recovered_ok" ||
    /(drop|drain|clear|recover|healthy|fix|normal|baseline restored|finish fast)/i.test(
      combinedText
    );
  if (predictedRecovery) {
    return Math.max(120, Math.round(prevActualP95 * 0.45));
  }

  // 2. User predicted a crash / spike / bottleneck when latency is moderate (< 3000ms), or missed a diagnostic check -> visibly diverges upward
  const predictedSpikeOrBottleneck =
    curveEffect === "spike" ||
    hypothesisId === "mut_cold_spike" ||
    /(crash|spike|jammed|bottleneck|saturation|oom|lock|exhaust|overload|failover|flood|storm|throttl)/i.test(
      combinedText
    );
  if (
    isDiagnosticMode ||
    (predictedSpikeOrBottleneck && prevActualP95 < 3000) ||
    curveEffect === "spike"
  ) {
    return Math.min(12500, Math.max(240, Math.round(prevActualP95 * 1.25)));
  }

  // 3. Missed flat/shift expectation when actual dropped or spiked sharply -> stays near prevActualP95 (diverging from actual)
  if (Math.abs(prevActualP95 - actualP95) >= Math.max(180, actualP95 * 0.2)) {
    return Math.max(120, Math.round(prevActualP95));
  }

  // Guarantee visible divergence on any remaining miss (< 75% accuracy)
  return Math.min(12500, Math.max(240, Math.round(prevActualP95 * 1.25)));
}

function projectPredictedMetrics(
  state: PredictionEngineState,
  curveEffect: "drop" | "steady" | "spike"
): { latency: number; errorRate: number } {
  if (curveEffect === "drop") {
    return {
      latency: Math.max(120, Math.round(state.p95Latency * 0.45)),
      errorRate: clamp(state.errorRate * 0.15, 0.2, 100),
    };
  }
  if (curveEffect === "spike") {
    return {
      latency: Math.min(12500, Math.round(state.p95Latency * 1.25)),
      errorRate: clamp(state.errorRate + 24, 0, 100),
    };
  }
  return {
    latency: state.p95Latency,
    errorRate: state.errorRate,
  };
}

export function evaluateAction(
  state: PredictionEngineState,
  rawInput: string,
  userPrediction: PredictionChoice,
  options?: {
    isConfigPatch?: boolean;
    isValidConfigPatch?: boolean;
    isInvalidConfigPatch?: boolean;
    label?: string;
  }
): ActionEvaluationResult {
  const actionKind = classifyRawInput(rawInput, options);
  const choiceSet = getPredictionChoices(rawInput, {
    scenarioId: state.scenarioId,
    errorRate: state.errorRate,
    p95Latency: state.p95Latency,
    bottleneckNode: state.bottleneckNode,
    isConfigPatch: options?.isConfigPatch,
    isValidConfigPatch: options?.isValidConfigPatch,
    isInvalidConfigPatch: options?.isInvalidConfigPatch,
  });

  const chosenObj = choiceSet.choices.find((c) => c.id === userPrediction);
  const expectedObj = choiceSet.choices.find(
    (c) => c.id === choiceSet.expectedChoiceId
  );
  const predicted = projectPredictedMetrics(
    state,
    chosenObj?.curveEffect ?? "steady"
  );

  const bottleneck = state.bottleneckNode;
  let nextError = state.errorRate;
  let nextLatency = state.p95Latency;
  let nextConns = state.activeConnections;
  let nextNodeHealth: Record<TopologyNodeKey, NodeHealthStatus> = {
    ...state.nodeHealth,
  };
  let nextDiagCount = state.diagnosticEvidenceCount;
  let needsStabilization = state.needsStabilization;
  const injectedLogs: LogEntry[] = [];
  let summary = "";
  let plainSummary = "";
  let terminalFeedback = "";

  if (actionKind === "diagnostic" || actionKind === "neutral") {
    const jitterMs = ((state.telemetryHistory.length % 3) - 1) * 40;
    nextLatency = Math.round(clamp(state.p95Latency + jitterMs + 25, 140, 11500));
    nextError = clamp(state.errorRate + 0.2, 0, 100);
    nextDiagCount += 1;
    if (state.errorRate > 3) {
      nextNodeHealth[bottleneck] = "critical";
    }

    summary = `Probe confirmed: ${expectedObj?.label ?? bottleneck.toUpperCase()} (p95 ${nextLatency}ms, err ${nextError}%).`;
    plainSummary = `This check did not change live traffic (${nextError}% errors, ${nextLatency}ms wait), and showed: ${expectedObj?.plainLabel ?? `the ${bottleneck} layer is the bottleneck`}.`;
    terminalFeedback = `[DIAGNOSTIC] Evidence collected (${nextDiagCount}). Confirmed finding: ${expectedObj?.label ?? bottleneck.toUpperCase()}.`;
    injectedLogs.push({
      id: `pred-diag-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: nowTs(),
      service: `telemetry-${bottleneck}`,
      level: "INFO",
      message: `diagnostic probe '${rawInput.slice(0, 48)}' snapshot on ${bottleneck} (p95=${nextLatency}ms, err=${nextError}%)`,
      plain: `Probe captured live metrics on ${bottleneck}: ${expectedObj?.plainLabel ?? "bottleneck isolated"}.`,
    });
  } else if (actionKind === "remediation") {
    nextError = clamp(Math.min(state.errorRate * 0.12, 1.2), 0.1, 100);
    nextLatency = Math.round(clamp(Math.min(state.p95Latency * 0.18, 240), 140, 12000));
    nextConns = Math.max(400, Math.round(state.activeConnections * 0.32));
    needsStabilization = false;
    nextNodeHealth = {
      users: "healthy",
      edge: "healthy",
      pods: "healthy",
      cache: "healthy",
      db: "healthy",
    };

    summary = `Telemetry reacted: ${expectedObj?.label ?? "latency dropped"} — error rate fell to ${nextError}% and p95 to ${nextLatency}ms.`;
    plainSummary = `Your fix cleared the jam on ${bottleneck}: errors dropped to ${nextError}% and wait times fell to ${nextLatency}ms for users.`;
    terminalFeedback = `[STABILIZED] Error rate -> ${nextError}% | p95 Latency -> ${nextLatency}ms | All nodes healthy.`;
    injectedLogs.push({
      id: `pred-fix-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: nowTs(),
      service: `mitigation-${bottleneck}`,
      level: "INFO",
      message: `patch verified: err=${nextError}% p95=${nextLatency}ms — ${bottleneck} recovered to healthy baseline`,
      plain: `Fix verified! Errors dropped to ${nextError}% and latency recovered to ${nextLatency}ms.`,
      highlight: true,
    });
  } else {
    nextError = clamp(state.errorRate + 26.5, 15, 99.8);
    nextLatency = Math.round(clamp(state.p95Latency * 1.6 + 1100, 1200, 11800));
    nextConns = Math.min(12000, Math.round(state.activeConnections * 1.35 + 600));
    needsStabilization = true;
    nextNodeHealth = {
      users: "critical",
      edge: "critical",
      pods: "critical",
      cache: bottleneck === "cache" ? "critical" : "degraded",
      db: bottleneck === "db" ? "critical" : "degraded",
    };

    summary = `Telemetry reacted: ${expectedObj?.label ?? "Brief spike"} — errors climbed to ${nextError}% and p95 to ${nextLatency}ms.`;
    plainSummary = `That change added extra pressure before fixing the ${bottleneck} jam—errors jumped to ${nextError}% and wait times spiked to ${nextLatency}ms.`;
    terminalFeedback = `[ALERT] Telemetry spike! Error rate -> ${nextError}% | p95 -> ${nextLatency}ms. Stabilization required.`;
    injectedLogs.push({
      id: `pred-panic-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: nowTs(),
      service: "cluster-watchdog",
      level: "CRITICAL",
      message: `ALERT spike after '${rawInput.slice(0, 48)}': err=${nextError}% p95=${nextLatency}ms — downstream pressure elevated`,
      plain: `That change triggered a telemetry spike! Errors jumped to ${nextError}% and the cluster needs stabilization.`,
      highlight: true,
    });
  }

  const actualOutcome = choiceSet.expectedChoiceId;
  const actualOutcomeLabel = expectedObj?.label ?? actualOutcome;
  const actualOutcomePlainLabel = expectedObj?.plainLabel ?? actualOutcomeLabel;
  const predictionMatched =
    userPrediction === GENERAL_SHELL_CHOICE_ID
      ? actionKind === "diagnostic" || actionKind === "neutral"
      : userPrediction === actualOutcome;
  const pointsAwarded = predictionMatched ? 15 : 0;
  const stepNum = state.telemetryHistory.length;
  const shortLabel =
    options?.label ||
    rawInput.trim().split(/\s+/).slice(0, 2).join(" ").slice(0, 14) ||
    `T${stepNum}`;

  const computedPredictedP95 = computePredictedP95({
    prevActualP95: state.p95Latency,
    actualP95: nextLatency,
    accuracyPct: predictionMatched ? 95 : 28,
    hypothesisId: chosenObj?.id,
    hypothesisLabel: chosenObj?.label ?? userPrediction,
    hypothesisPlainLabel: chosenObj?.plainLabel,
    curveEffect: chosenObj?.curveEffect,
    isDiagnosticMode: choiceSet.mode === "diagnostic",
    stepIndex: stepNum,
  });

  const nextState: PredictionEngineState = {
    ...state,
    errorRate: nextError,
    p95Latency: nextLatency,
    activeConnections: nextConns,
    nodeHealth: nextNodeHealth,
    diagnosticEvidenceCount: nextDiagCount,
    calibrationPoints: state.calibrationPoints + pointsAwarded,
    calibrationAttempts: state.calibrationAttempts + 1,
    calibrationHits: state.calibrationHits + (predictionMatched ? 1 : 0),
    needsStabilization,
    telemetryHistory: [
      ...state.telemetryHistory.slice(-29),
      {
        step: stepNum,
        label: shortLabel,
        actualLatencyMs: nextLatency,
        predictedLatencyMs: computedPredictedP95,
        actualErrorRate: nextError,
        predictedErrorRate: predicted.errorRate,
        prediction: userPrediction,
        actualOutcome,
        predictedLabel: chosenObj?.label ?? userPrediction,
        predictedPlainLabel: chosenObj?.plainLabel ?? chosenObj?.label ?? userPrediction,
        actualOutcomeLabel,
        actualOutcomePlainLabel,
        matched: predictionMatched,
      },
    ],
  };

  return {
    nextState,
    actionKind,
    actualOutcome,
    actualOutcomeLabel,
    actualOutcomePlainLabel,
    predictionMatched,
    pointsAwarded,
    summary,
    plainSummary,
    injectedLogs,
    terminalFeedback,
  };
}
