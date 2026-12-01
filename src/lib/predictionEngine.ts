import type { LogEntry, ScenarioDefinition, ScenarioNode } from "@/data/scenarios";

export type TopologyNodeKey = "users" | "edge" | "pods" | "cache" | "db";
export type NodeHealthStatus = "healthy" | "degraded" | "critical";
export type PredictionChoice =
  | "latency_drops"
  | "no_change"
  | "cascading_spike";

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
  predictionMatched: boolean;
  pointsAwarded: number;
  summary: string;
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

  // Check scenario-specific availableCommands / aliases / choice equivalents first
  if (
    extraValidCommands.some((cmd) => {
      const base = cmd.trim().toLowerCase();
      return base && (lower === base || lower.startsWith(`${base} `));
    })
  ) {
    return { valid: true };
  }

  // Check recognized Linux, Kubernetes, Redis, Postgres, HTTP, and lab command families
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

  // Kubernetes: kubectl get / describe / top / logs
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

  // Redis: redis-cli info / slowlog / monitor / client / ping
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

  // Postgres: psql / pg_stat_activity / explain analyze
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

  // HTTP: curl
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

  // Linux: top / htop / uptime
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

  // Linux sockets: ss / netstat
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

  // Linux memory/disk/grep/cat/ps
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

  // Unrecognized command: gentle guidance
  const cmdName = trimmed.split(/\s+/)[0];
  return {
    recognized: false,
    unlocksDiagnostic: false,
    output: `bash: ${cmdName}: command not found — try inspecting pods, cache, or db (e.g. kubectl get pods, redis-cli info, pg_stat_activity, curl -I, top, ss -s)`,
  };
}

function projectPredictedMetrics(
  state: PredictionEngineState,
  prediction: PredictionChoice
): { latency: number; errorRate: number } {
  if (prediction === "latency_drops") {
    return {
      latency: Math.max(180, Math.round(state.p95Latency * 0.25)),
      errorRate: clamp(state.errorRate * 0.15, 0.2, 100),
    };
  }
  if (prediction === "cascading_spike") {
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
    isValidConfigPatch?: boolean;
    isInvalidConfigPatch?: boolean;
    label?: string;
  }
): ActionEvaluationResult {
  const actionKind = classifyRawInput(rawInput, options);
  const bottleneck = state.bottleneckNode;
  const predicted = projectPredictedMetrics(state, userPrediction);

  let actualOutcome: PredictionChoice = "no_change";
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
  let terminalFeedback = "";

  if (actionKind === "diagnostic" || actionKind === "neutral") {
    actualOutcome = "no_change";
    // Subtle realistic variance while keeping error/latency elevated during read-only probes
    const jitterMs = ((state.telemetryHistory.length % 3) - 1) * 40;
    nextLatency = Math.round(clamp(state.p95Latency + jitterMs + 25, 140, 11500));
    nextError = clamp(state.errorRate + 0.2, 0, 100);
    nextDiagCount += 1;
    if (state.errorRate > 3) {
      nextNodeHealth[bottleneck] = "critical";
    }

    summary = `Read-only diagnostic executed: latency (${nextLatency}ms) and errors (${nextError}%) stayed steady while inspecting ${bottleneck.toUpperCase()}.`;
    terminalFeedback = `[DIAGNOSTIC] Evidence collected (${nextDiagCount}). Highlighted layer: ${bottleneck.toUpperCase()}.`;
    injectedLogs.push({
      id: `pred-diag-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: nowTs(),
      service: `telemetry-${bottleneck}`,
      level: "INFO",
      message: `diagnostic probe '${rawInput.slice(0, 48)}' snapshot on ${bottleneck} (p95=${nextLatency}ms, err=${nextError}%)`,
      plain: `Read-only check left live traffic unchanged while gathering telemetry on ${bottleneck}.`,
    });
  } else if (actionKind === "remediation") {
    actualOutcome = "latency_drops";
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

    summary = `Remediation took effect: error rate dropped to ${nextError}% and p95 latency fell to ${nextLatency}ms across all nodes.`;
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
    actualOutcome = "cascading_spike";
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

    summary = `Cascading failure triggered! '${rawInput.slice(0, 42)}' spiked errors to ${nextError}% and p95 to ${nextLatency}ms.`;
    terminalFeedback = `[PANIC] Cascading spike! Error rate -> ${nextError}% | p95 -> ${nextLatency}ms. Stabilization required.`;
    injectedLogs.push({
      id: `pred-panic-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: nowTs(),
      service: "cluster-watchdog",
      level: "CRITICAL",
      message: `PANIC cascading_failure after '${rawInput.slice(0, 48)}': err=${nextError}% p95=${nextLatency}ms — downstream circuit breakers tripping`,
      plain: `That action triggered a cascading spike! Errors jumped to ${nextError}% and servers need stabilization.`,
      highlight: true,
    });
  }

  const predictionMatched = userPrediction === actualOutcome;
  const pointsAwarded = predictionMatched ? 15 : 0;
  const stepNum = state.telemetryHistory.length;
  const shortLabel =
    options?.label ||
    rawInput.trim().split(/\s+/).slice(0, 2).join(" ").slice(0, 14) ||
    `T${stepNum}`;

  // Continuous multi-point timeline (preserves full session evolution up to 30 ticks)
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
    predictionMatched,
    pointsAwarded,
    summary,
    injectedLogs,
    terminalFeedback,
  };
}
