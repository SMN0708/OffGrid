import type { LogEntry, ScenarioDefinition, ScenarioNode } from "@/data/scenarios";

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

export interface PredictionChoiceSet {
  prompt: string;
  plainPrompt: string;
  mode: "diagnostic" | "mutation";
  choices: PredictionHypothesis[];
  expectedChoiceId: string;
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
  /^(kubectl|k)\s+(get|describe|top|logs|rollout|scale|delete|set|patch)\b/,
  /^redis-cli(\s+|$)/,
  /^redis\s+(info|slowlog|monitor|ping|client|flushall|flushdb|acl)\b/,
  /^pg_stat_activity(\s+|$)/,
  /^psql(\s+|$)/,
  /^explain(\s+analyze)?(\s+|$)/,
  /^curl(\s+|$)/,
  /^(top|htop|uptime|ss|netstat|free|df|ps|dmesg|cat|grep|tail|kill)(\s+|$)/,
  /^git\s+(diff|log|status)\b/,
  /^(vault|cdnctl|queue-cli|flags|rds-ctl|kms-policy|statuspage|ingress|ci|ledger|envoyctl|echo)(\s+|$)/,
  /^(help|\?|clear|status|ls)(\s+|$)/,
];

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

  if (
    extraValidCommands.some((cmd) => {
      const base = cmd.trim().toLowerCase();
      return base && (lower === base || lower.startsWith(`${base} `));
    })
  ) {
    return { valid: true };
  }

  if (VALID_COMMAND_PREFIXES.some((re) => re.test(lower))) {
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
    case "auth-502":
      return "edge";
    case "db-504":
      return "db";
    case "k8s-503":
      return "pods";
    case "dns-522":
      return "edge";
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
    /--replicas=(15|24|30|60)/,
    /rds-ctl\s+(reboot|failover)/,
    /limits\/memory.*remove/,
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
    /order_history_filter=off/,
    /pg_terminate_backend/,
    /consumer\s+pause/,
    /consumer\s+resume/,
    /upi_idempotency=on/,
    /streaming/,
    /v1\.9\.2/,
    /v2\.18\.3/,
    /circuit-breaker/,
    /max-body-size/,
    /statuspage\s+resolve/,
    /config\s+set/,
    /flags\s+set/,
    /kubectl\s+(scale|set|patch)/,
  ];
  if (remediationPatterns.some((re) => re.test(text))) {
    return "remediation";
  }

  // 3. Read-only diagnostics across Linux, K8s, Redis, Postgres, and HTTP
  const diagnosticPatterns = [
    /redis-cli/,
    /redis\s+(info|slowlog|monitor)/,
    /kubectl\s+(get|describe|top|logs|rollout\s+history)/,
    /\bk\s+(get|describe|top|logs)/,
    /pg_stat_activity/,
    /explain\s+analyze/,
    /\bpsql\b/,
    /\bgrep\b/,
    /\bcat\b/,
    /\btail\b/,
    /\bcurl\b/,
    /\btop\b/,
    /\bhtop\b/,
    /\buptime\b/,
    /\bss\b/,
    /\bnetstat\b/,
    /\bfree\b/,
    /\bdf\b/,
    /\bps\b/,
    /\bdmesg\b/,
    /vault\s+read/,
    /queue-cli\s+(stats|dlq)/,
    /cdnctl\s+status/,
    /git\s+(diff|log|status)/,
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
      /kubectl\s+scale\s+deployment\/(cart-checkout-api|photo-uploader)/.test(lower) ||
      /rollout\s+restart\s+deployment\/auth-origin/.test(lower) ||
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
      choices: rawMutationChoices,
      expectedChoiceId,
    };
  }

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
      choices: deterministicShuffle(
        verifyChoices,
        `${scenarioContext.scenarioId}:verify:${rawCommand}`
      ),
      expectedChoiceId: "diag_recovered_ok",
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

    case "auth-502":
      diagChoices = [
        {
          id: "diag_origin_missing",
          label: "Origin signing mismatch in Vault",
          subtext: "Auth origin failing to publish the newly rotated signing key",
          plainLabel: "Main login server lost the new key",
          plainSubtext: "The central key vault or login server forgot to publish key v2",
          curveEffect: "steady",
        },
        {
          id: "diag_edge_cache_stale",
          label: "Edge CDN serving stale public key list",
          subtext: "Origin publishes both keys while edge caches pin an outdated copy",
          plainLabel: "Local CDN copy of keys is outdated",
          plainSubtext: "The main server has both keys, but Mumbai's local cache is still handing out the old list",
          curveEffect: "steady",
        },
        {
          id: "diag_gateway_cpu",
          label: "Gateway pod CPU or socket exhaustion",
          subtext: "Mumbai edge gateways dropping tokens due to compute saturation",
          plainLabel: "Mumbai front-door servers are overloaded",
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
    choices: deterministicShuffle(
      diagChoices,
      `${scenarioContext.scenarioId}:${rawCommand}`
    ),
    expectedChoiceId,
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

  if (/^(kubectl|k)\s+top\b/.test(lower)) {
    const appCpu = healthy ? "180m" : state.nodeHealth.pods === "critical" ? "498m" : "440m";
    const appMem =
      state.scenarioId === "k8s-503" && !healthy ? "511Mi" : healthy ? "142Mi" : "390Mi";
    const cacheCpu = state.nodeHealth.cache === "critical" ? "995m" : "120m";
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: [
        "NAME                            CPU(cores)   MEMORY(bytes)",
        `app-service-7f9b8d-2x8kl        ${appCpu.padEnd(12)} ${appMem}`,
        `app-service-7f9b8d-3c2am        ${appCpu.padEnd(12)} ${appMem}`,
        `redis-cache-0                   ${cacheCpu.padEnd(12)} ${state.nodeHealth.cache === "critical" ? "1890Mi" : "420Mi"}`,
        `pg-primary-01                   ${state.nodeHealth.db === "critical" ? "1980m" : "240m"}        2410Mi`,
      ].join("\n"),
    };
  }

  if (/^(kubectl|k)\s+get\b/.test(lower)) {
    const podStatus =
      state.scenarioId === "k8s-503" && !healthy ? "CrashLoopBackOff" : "Running";
    const restarts = state.scenarioId === "k8s-503" && !healthy ? "14" : "0";
    const ready = podStatus === "Running" ? "1/1" : "0/1";
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: [
        "NAME                            READY   STATUS             RESTARTS   P95_LATENCY",
        `app-worker-7f9b-2x8kl           ${ready}     ${podStatus.padEnd(18)} ${restarts.padEnd(10)} ${state.p95Latency}ms`,
        `app-worker-7f9b-3c2am           ${ready}     ${podStatus.padEnd(18)} ${restarts.padEnd(10)} ${state.p95Latency}ms`,
        `redis-cache-0                   1/1     Running            0          ${state.nodeHealth.cache === "critical" ? "SATURATED (99%)" : "healthy"}`,
        `pg-primary-01                   1/1     Running            0          ${state.nodeHealth.db === "critical" ? "CPU 99% (LOCKED)" : "healthy"}`,
      ].join("\n"),
    };
  }

  if (/^(kubectl|k)\s+describe\b/.test(lower)) {
    const oom = state.scenarioId === "k8s-503" && !healthy;
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: [
        `Name:         app-pod-${state.scenarioId}`,
        `Status:       ${oom ? "CrashLoopBackOff" : "Running"}`,
        `Last State:   ${oom ? "Terminated (Reason: OOMKilled, Exit Code: 137)" : "Running (0 crashes)"}`,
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

  if (/^(psql|pg_stat_activity|explain\s+analyze)\b/.test(lower)) {
    const dbHot = state.nodeHealth.db === "critical";
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: dbHot
        ? [
            `db_cpu=99.2% | active_conns=${Math.min(500, state.activeConnections)}/500 | p95=${state.p95Latency}ms`,
            "pid=41022 duration=14.8s state=active query='SELECT * FROM orders WHERE customer_id=$1 AND status=$2' (Parallel Seq Scan)",
            "pid=41081 duration=11.2s state=waiting query='INSERT INTO orders ...'",
          ].join("\n")
        : [
            `db_cpu=19.4% | active_conns=142/500 | query_p95=18ms | blocked_locks=0`,
            "STATUS: PostgreSQL primary is healthy.",
          ].join("\n"),
    };
  }

  if (/^curl\b/.test(lower)) {
    const statusLine = healthy
      ? "HTTP/2 200 OK"
      : state.scenarioId === "auth-502"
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
        `x-response-time: ${state.p95Latency}ms`,
        `x-error-rate: ${state.errorRate.toFixed(1)}%`,
        state.scenarioId === "auth-502" && !healthy
          ? "x-cache: HIT | cache-control: public, max-age=86400 (stale JWKS)"
          : `x-bottleneck-hint: ${healthy ? "none" : bn}`,
      ].join("\n"),
    };
  }

  if (/^(top|htop|uptime)\b/.test(lower)) {
    const load = healthy ? "0.84, 0.72, 0.65" : "18.42, 14.90, 9.15";
    const cpu = healthy ? "18.4% us" : "94.6% us";
    return {
      recognized: true,
      unlocksDiagnostic: true,
      output: [
        `load average: ${load} | %Cpu(s): ${cpu} | p95=${state.p95Latency}ms | err=${state.errorRate.toFixed(1)}%`,
        "PID   USER      %CPU  %MEM  COMMAND",
        `1042  app       ${healthy ? "12.0" : "88.4"}  ${state.scenarioId === "k8s-503" && !healthy ? "99.6" : "24.1"}  service-runtime`,
        `1188  redis     ${state.nodeHealth.cache === "critical" ? "99.1" : "8.2 "}  18.4  redis-server *:6379`,
        `1310  postgres  ${state.nodeHealth.db === "critical" ? "98.8" : "9.5 "}  31.2  postgres: primary`,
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

function projectPredictedMetrics(
  state: PredictionEngineState,
  curveEffect: "drop" | "steady" | "spike"
): { latency: number; errorRate: number } {
  if (curveEffect === "drop") {
    return {
      latency: Math.max(180, Math.round(state.p95Latency * 0.25)),
      errorRate: clamp(state.errorRate * 0.15, 0.2, 100),
    };
  }
  if (curveEffect === "spike") {
    return {
      latency: Math.min(11500, Math.round(state.p95Latency * 1.65 + 900)),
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
  const predictionMatched = userPrediction === actualOutcome;
  const pointsAwarded = predictionMatched ? 15 : 0;
  const stepNum = state.telemetryHistory.length;
  const shortLabel =
    options?.label ||
    rawInput.trim().split(/\s+/).slice(0, 2).join(" ").slice(0, 14) ||
    `T${stepNum}`;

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
        predictedLatencyMs: predicted.latency,
        actualErrorRate: nextError,
        predictedErrorRate: predicted.errorRate,
        prediction: userPrediction,
        actualOutcome,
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
