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

function classifyRawInput(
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

  // 3. Read-only diagnostics
  const diagnosticPatterns = [
    /redis-cli/,
    /redis\s+info/,
    /kubectl\s+get/,
    /k\s+get/,
    /kubectl\s+describe/,
    /kubectl\s+rollout\s+history/,
    /pg_stat_activity/,
    /explain\s+analyze/,
    /psql\s+-c\s+["']?\\d/,
    /\bgrep\b/,
    /\bcat\b/,
    /\bcurl\b/,
    /vault\s+read/,
    /queue-cli\s+(stats|dlq)/,
    /cdnctl\s+status/,
    /git\s+(diff|log)/,
    /^\s*(help|\?|status|ls)\b/,
  ];
  if (diagnosticPatterns.some((re) => re.test(text))) {
    return "diagnostic";
  }

  return "neutral";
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
  // no_change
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
    // Read-only commands keep latency & errors elevated while surfacing bottleneck telemetry
    nextLatency = Math.round(clamp(state.p95Latency + 45, 140, 11500));
    nextError = clamp(state.errorRate + 0.3, 0, 100);
    nextDiagCount += 1;
    nextNodeHealth[bottleneck] = "critical";

    summary = `Read-only diagnostic executed: latency and errors stayed elevated while exposing the ${bottleneck.toUpperCase()} bottleneck.`;
    terminalFeedback = `[DIAGNOSTIC] Evidence collected (${nextDiagCount}). Bottleneck highlighted: ${bottleneck.toUpperCase()}.`;
    injectedLogs.push({
      id: `pred-diag-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: nowTs(),
      service: `telemetry-${bottleneck}`,
      level: "INFO",
      message: `diagnostic probe '${rawInput.slice(0, 48)}' captured snapshot on ${bottleneck} (p95=${nextLatency}ms, err=${nextError}%)`,
      plain: `Your read-only check did not change traffic, and confirmed the bottleneck is on the ${bottleneck} layer.`,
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

    summary = `Remediation verified: error rate dropped to ${nextError}% and p95 latency fell to ${nextLatency}ms across all nodes.`;
    terminalFeedback = `[STABILIZED] Error rate -> ${nextError}% | p95 Latency -> ${nextLatency}ms | All nodes healthy.`;
    injectedLogs.push({
      id: `pred-fix-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: nowTs(),
      service: `mitigation-${bottleneck}`,
      level: "INFO",
      message: `patch verified: err=${nextError}% p95=${nextLatency}ms — ${bottleneck} recovered to healthy baseline`,
      plain: `Your fix worked! Errors dropped to ${nextError}% and response time recovered to ${nextLatency}ms.`,
      highlight: true,
    });
  } else {
    // destructive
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

    summary = `Cascading failure triggered! '${rawInput.slice(0, 42)}' spiked errors to ${nextError}% and p95 to ${nextLatency}ms. Stabilization required.`;
    terminalFeedback = `[PANIC] Cascading failure spike! Error rate -> ${nextError}% | p95 -> ${nextLatency}ms. Apply a safe rollback or patch to stabilize.`;
    injectedLogs.push({
      id: `pred-panic-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: nowTs(),
      service: "cluster-watchdog",
      level: "CRITICAL",
      message: `PANIC cascading_failure after '${rawInput.slice(0, 48)}': err=${nextError}% p95=${nextLatency}ms — downstream circuit breakers tripping`,
      plain: `That risky action caused a cascading spike! Errors jumped to ${nextError}% and servers need stabilization.`,
      highlight: true,
    });
  }

  const predictionMatched = userPrediction === actualOutcome;
  const pointsAwarded = predictionMatched ? 15 : 0;
  const stepNum = state.telemetryHistory.length;
  const shortLabel =
    options?.label ||
    rawInput.trim().split(/\s+/).slice(0, 2).join(" ").slice(0, 14) ||
    `Act ${stepNum}`;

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
      ...state.telemetryHistory.slice(-7),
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
