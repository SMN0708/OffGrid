import type {
  DecisionRecord,
  DeterministicScoreSummary,
  LanguageCode,
  MetricSnapshot,
  SimulationMode,
} from "@/data/scenarios";
import type { PillarBreakdowns, RunTelemetry } from "@/lib/scoring";
import type { TrajectoryNode } from "@/lib/trajectory";

export type { TrajectoryNode };

export interface GeminiDecisionReview {
  nodeTitle: string;
  choiceLabel: string;
  verdict: "optimal" | "acceptable" | "risky";
  critique: string;
}

export interface EvaluationResult {
  overallScore: number;
  grade: "S" | "A+" | "A" | "B+" | "B" | "C" | "D";
  archetype: string;
  executiveSummary: string;
  strengths: string[];
  blindSpots: string[];
  decisionReviews: GeminiDecisionReview[];
  hiringSignal: {
    recommendation: "Strong Fast-Track" | "Interview Ready" | "Needs Deepening";
    recommendedLevel: string;
    recruiterNote: string;
  };
  source: "gemini" | "deterministic_fallback";
}

export interface IncidentTimelineEvent {
  step: number;
  elapsedSec: number;
  timestamp: string;
  command: string;
  actionKind: "diagnostic" | "remediation" | "destructive" | "neutral";
  hypothesis: string;
  actualOutcome: string;
  predictionMatched: boolean;
  errorRateAfter: number;
  p95LatencyAfter: number;
  summary: string;
}

export interface PostmortemTakeaway {
  category: "diagnostic" | "mistake" | "prevention";
  title: string;
  detail: string;
  actionItem?: string;
}

export interface PostmortemCoaching {
  takeaways: PostmortemTakeaway[];
  source: "gemini" | "deterministic_fallback";
}

export interface ReplayPayload {
  id: string;
  createdAt: string;
  scenarioId: string;
  scenarioCode: string;
  scenarioTitle: string;
  mode: SimulationMode;
  language: LanguageCode;
  candidateName: string;
  finalStatus: "RESOLVED" | "DEGRADED" | "CATASTROPHIC";
  elapsedSec: number;
  commandsCount: number;
  cluesDiscovered: string[];
  finalMetrics: MetricSnapshot;
  decisions: DecisionRecord[];
  scores: DeterministicScoreSummary;
  telemetry?: RunTelemetry;
  breakdowns?: PillarBreakdowns;
  timeline?: IncidentTimelineEvent[];
  trajectoryHistory?: TrajectoryNode[];
  rootCauseAnswer?: string;
  postmortemCoaching?: PostmortemCoaching;
  evaluation: EvaluationResult;
}

export function encodeReplayPayload(payload: ReplayPayload): string {
  const json = JSON.stringify(payload);
  if (typeof window !== "undefined") {
    const bytes = new TextEncoder().encode(json);
    let binary = "";
    bytes.forEach((b) => {
      binary += String.fromCharCode(b);
    });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  return Buffer.from(json, "utf-8").toString("base64url");
}

export function decodeReplayPayload(encoded: string): ReplayPayload | null {
  try {
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    let json = "";
    if (typeof window !== "undefined") {
      const binary = atob(padded);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      json = new TextDecoder().decode(bytes);
    } else {
      json = Buffer.from(padded, "base64").toString("utf-8");
    }
    const parsed = JSON.parse(json) as ReplayPayload;
    if (!parsed || !parsed.scenarioId || !parsed.evaluation) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveReplayLocally(payload: ReplayPayload): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`offgrid_replay_${payload.id}`, JSON.stringify(payload));
    localStorage.setItem("offgrid_latest_replay", JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
}

export function loadReplayLocally(id?: string): ReplayPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const key = id ? `offgrid_replay_${id}` : "offgrid_latest_replay";
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as ReplayPayload) : null;
  } catch {
    return null;
  }
}

export const SAMPLE_REPLAY_PAYLOAD: ReplayPayload = {
  id: "demo-pay409-s1",
  createdAt: "2026-11-25T18:15:00.000Z",
  scenarioId: "pay-409",
  scenarioCode: "INC-PAY-409",
  scenarioTitle: "Peak-Hour UPI Payment Slowdown",
  mode: "crisis",
  language: "en",
  candidateName: "Aarav Menon",
  finalStatus: "RESOLVED",
  elapsedSec: 164,
  commandsCount: 6,
  cluesDiscovered: [
    "Pods Alive — Redis Saturated",
    "O(N) KEYS Command Blocking Redis",
    "Regressing Commit 8a4f21c",
    "Client Retry Amplification",
    "Synthetic UPI SLA Verified",
  ],
  finalMetrics: {
    errorRate: 0.2,
    p99LatencyMs: 195,
    uptimeScore: 99.8,
    revenueAtRiskUsd: 0,
    activeConnections: 1460,
  },
  decisions: [
    {
      nodeId: "stage-1-triage",
      nodeTitle: "Stage 1 — Sudden 503 Checkout Spike",
      choiceId: "c1-rollback-canary",
      choiceLabel: "Roll back checkout-api to v2.18.3 & isolate KEYS caller",
      commandEquivalent: "kubectl rollout undo deployment/checkout-api --to-revision=41",
      riskLevel: "low",
      isOptimal: true,
      elapsedAtDecisionSec: 52,
      cluesBeforeDecision: [
        "Pods Alive — Redis Saturated",
        "O(N) KEYS Command Blocking Redis",
        "Regressing Commit 8a4f21c",
      ],
      outcomeNote: "Rollback eliminated the `KEYS *` storm within 18 seconds, cutting Redis CPU from 99% to 38%.",
      tags: ["root-cause-first", "safe-rollback", "redis-internals"],
      metricsAfter: {
        errorRate: 16.4,
        p99LatencyMs: 1720,
        uptimeScore: 83.6,
        revenueAtRiskUsd: 4800,
        activeConnections: 4880,
      },
    },
    {
      nodeId: "stage-2-stabilize",
      nodeTitle: "Stage 2 — Retry Backlog & Queue Drain",
      choiceId: "c2-adaptive-shed",
      choiceLabel: "Enable Envoy adaptive load-shedding with Retry-After jitter + status update",
      commandEquivalent: "envoyctl apply --retry-budget=15% --retry-after-jitter=2s-8s && statuspage post",
      riskLevel: "low",
      isOptimal: true,
      elapsedAtDecisionSec: 118,
      cluesBeforeDecision: [
        "Pods Alive — Redis Saturated",
        "O(N) KEYS Command Blocking Redis",
        "Regressing Commit 8a4f21c",
        "Client Retry Amplification",
      ],
      outcomeNote: "Adaptive jitter flattened the retry spike in 45 seconds without tripping NPCI bank rate limits.",
      tags: ["load-shedding", "incident-comms", "backpressure"],
      metricsAfter: {
        errorRate: 2.2,
        p99LatencyMs: 240,
        uptimeScore: 97.8,
        revenueAtRiskUsd: 200,
        activeConnections: 1680,
      },
    },
    {
      nodeId: "stage-3-verify",
      nodeTitle: "Stage 3 — Production Verification & Guardrail Lock",
      choiceId: "c3-acl-postmortem",
      choiceLabel: "Disable Redis `KEYS` via ACL, blocklist in CI, & close incident with RCA",
      commandEquivalent: "redis-cli ACL SETUSER app -keys +exists && statuspage resolve --rca",
      riskLevel: "low",
      isOptimal: true,
      elapsedAtDecisionSec: 164,
      cluesBeforeDecision: [
        "Pods Alive — Redis Saturated",
        "O(N) KEYS Command Blocking Redis",
        "Regressing Commit 8a4f21c",
        "Client Retry Amplification",
        "Synthetic UPI SLA Verified",
      ],
      outcomeNote: "Disabled dangerous O(N) `KEYS` at the Redis ACL layer and resolved the P0 with zero data loss.",
      tags: ["systemic-guardrail", "blameless-rca", "verified-recovery"],
      metricsAfter: {
        errorRate: 0.2,
        p99LatencyMs: 195,
        uptimeScore: 99.8,
        revenueAtRiskUsd: 0,
        activeConnections: 1460,
      },
    },
  ],
  scores: {
    overall: 95,
    diagnostics: 96,
    mitigation: 97,
    composure: 94,
    communication: 93,
    grade: "S",
    archetype: "Principal Incident Commander",
    tags: [
      "root-cause-first",
      "safe-rollback",
      "redis-internals",
      "load-shedding",
      "incident-comms",
      "systemic-guardrail",
      "blameless-rca",
    ],
  },
  telemetry: {
    elapsedSeconds: 164,
    targetSlaSeconds: 180,
    wrongPredictionsCount: 0,
    diagnosticWrongPredictions: 0,
    mitigationWrongPredictions: 0,
    destructiveActionsCount: 0,
    invalidCommandsCount: 0,
    usedBeginnerMcq: false,
    usedHintsCount: 0,
    mentalModelAttempts: 1,
    peakErrorRate: 38.4,
    peakLatencyMs: 3980,
    estimatedRevenueImpactUsd: 21840,
    finalStatus: "RESOLVED",
  },
  rootCauseAnswer:
    "Release v2.18.4 replaced O(1) Redis EXISTS checks with an O(N) KEYS scan, blocking Redis's single thread and exhausting the 500-connection checkout pool.",
  timeline: [
    {
      step: 1,
      elapsedSec: 18,
      timestamp: "18:12:18",
      command: "kubectl get pods",
      actionKind: "diagnostic",
      hypothesis: "Cache / Upstream bottleneck (pods healthy)",
      actualOutcome: "Cache / Upstream bottleneck (pods healthy)",
      predictionMatched: true,
      errorRateAfter: 38.4,
      p95LatencyAfter: 3980,
      summary: "Confirmed app pods running with 0 restarts; isolated upstream saturation.",
    },
    {
      step: 2,
      elapsedSec: 34,
      timestamp: "18:12:34",
      command: "redis-cli slowlog get 5",
      actionKind: "diagnostic",
      hypothesis: "Cache / Upstream bottleneck (pods healthy)",
      actualOutcome: "Cache / Upstream bottleneck (pods healthy)",
      predictionMatched: true,
      errorRateAfter: 38.4,
      p95LatencyAfter: 3960,
      summary: "Captured O(N) KEYS idemp:upi:* blocking Redis single thread (~184ms each).",
    },
    {
      step: 3,
      elapsedSec: 52,
      timestamp: "18:12:52",
      command: "kubectl rollout undo deployment/checkout-api --to-revision=41",
      actionKind: "remediation",
      hypothesis: "Immediate queue drain & latency drop",
      actualOutcome: "Immediate queue drain & latency drop",
      predictionMatched: true,
      errorRateAfter: 16.4,
      p95LatencyAfter: 1410,
      summary: "Rollback eliminated KEYS storm; Redis CPU dropped from 99% to 38%.",
    },
    {
      step: 4,
      elapsedSec: 118,
      timestamp: "18:13:58",
      command: "envoyctl apply --retry-budget=15% --retry-after-jitter=2s-8s",
      actionKind: "remediation",
      hypothesis: "Immediate queue drain & latency drop",
      actualOutcome: "Immediate queue drain & latency drop",
      predictionMatched: true,
      errorRateAfter: 2.2,
      p95LatencyAfter: 240,
      summary: "Adaptive jitter flattened client retry amplification without bank 429s.",
    },
    {
      step: 5,
      elapsedSec: 164,
      timestamp: "18:14:44",
      command: "redis-cli ACL SETUSER app -keys +exists && statuspage resolve --rca",
      actionKind: "remediation",
      hypothesis: "Immediate queue drain & latency drop",
      actualOutcome: "Immediate queue drain & latency drop",
      predictionMatched: true,
      errorRateAfter: 0.2,
      p95LatencyAfter: 195,
      summary: "Locked down O(N) KEYS via Redis ACL and verified healthy SLA baseline.",
    },
  ],
  trajectoryHistory: [
    {
      stepNumber: 1,
      command: "kubectl get pods",
      hypothesis: "Cache / Upstream bottleneck (pods healthy)",
      accuracyPct: 96,
      p95Ms: 3980,
      prevP95Ms: 3980,
      errorRatePct: 38.4,
      prevErrorRatePct: 38.4,
      stateDeltaType: "diagnostic",
      modelConfidence: 0.93,
      evaluationReason: "Confirmed pods healthy with 0 restarts; isolated upstream saturation.",
      inferenceSource: "hf-lora",
      engineSource: "fine-tuned-llm",
      modelId: "kiawebutkiawer/offgrid-terminal-sim",
      elapsedSec: 18,
    },
    {
      stepNumber: 2,
      command: "redis-cli slowlog get 5",
      hypothesis: "Cache / Upstream bottleneck (pods healthy)",
      accuracyPct: 98,
      p95Ms: 3960,
      prevP95Ms: 3980,
      errorRatePct: 38.4,
      prevErrorRatePct: 38.4,
      stateDeltaType: "diagnostic",
      modelConfidence: 0.95,
      evaluationReason: "Captured O(N) KEYS idemp:upi:* blocking single-threaded Redis.",
      inferenceSource: "hf-lora",
      elapsedSec: 34,
    },
    {
      stepNumber: 3,
      command: "kubectl rollout undo deployment/checkout-api --to-revision=41",
      hypothesis: "Immediate queue drain & latency drop",
      accuracyPct: 97,
      p95Ms: 1410,
      prevP95Ms: 3960,
      errorRatePct: 16.4,
      prevErrorRatePct: 38.4,
      stateDeltaType: "recovery",
      modelConfidence: 0.96,
      evaluationReason: "Rollback removed KEYS storm; latency dropped -2,550ms.",
      inferenceSource: "hf-lora",
      elapsedSec: 52,
    },
    {
      stepNumber: 4,
      command: "envoyctl apply --retry-budget=15% --retry-after-jitter=2s-8s",
      hypothesis: "Immediate queue drain & latency drop",
      accuracyPct: 95,
      p95Ms: 240,
      prevP95Ms: 1410,
      errorRatePct: 2.2,
      prevErrorRatePct: 16.4,
      stateDeltaType: "recovery",
      modelConfidence: 0.94,
      evaluationReason: "Retry jitter flattened amplification; p95 dropped -1,170ms.",
      inferenceSource: "hf-lora",
      elapsedSec: 118,
    },
    {
      stepNumber: 5,
      command: "redis-cli ACL SETUSER app -keys +exists && statuspage resolve --rca",
      hypothesis: "Immediate queue drain & latency drop",
      accuracyPct: 99,
      p95Ms: 195,
      prevP95Ms: 240,
      errorRatePct: 0.2,
      prevErrorRatePct: 2.2,
      stateDeltaType: "recovery",
      modelConfidence: 0.97,
      evaluationReason: "Redis ACL guardrail locked in healthy baseline (195ms p95).",
      inferenceSource: "hf-lora",
      engineSource: "fine-tuned-llm",
      modelId: "kiawebutkiawer/offgrid-terminal-sim",
      elapsedSec: 164,
    },
  ],
  postmortemCoaching: {
    source: "deterministic_fallback",
    takeaways: [
      {
        category: "diagnostic",
        title: "Hypothesis-driven triage before state mutation",
        detail:
          "Verified pod liveness with `kubectl get pods` and isolated single-thread blocking via `redis-cli slowlog get 5` before executing any production rollback, achieving 100% prediction calibration.",
      },
      {
        category: "mistake",
        title: "Zero cascades — add secondary DB lock confirmation",
        detail:
          "No destructive actions or SLA breaches occurred (164s vs. 180s target). For complete postmortem rigor, capture a quick `pg_stat_activity` snapshot to rule out secondary ledger locks.",
      },
      {
        category: "prevention",
        title: "Enforce Redis ACL command guardrails in CI & production",
        detail:
          "Block dangerous O(N) commands (`-keys`, `-flushall`, `-flushdb`) at the Redis ACL tier and add a pre-merge lint rule verifying O(1) idempotency lookups with jittered retry budgets.",
        actionItem: "Add Redis ACL `-keys` policy & CI static check to checkout-api",
      },
    ],
  },
  evaluation: {
    overallScore: 95,
    grade: "S",
    archetype: "Principal Incident Commander",
    executiveSummary:
      "Demonstrated textbook Staff-level incident command under Live Crisis pressure: verified pod and Redis telemetry before touching production state, avoided premature restarts, neutralized retry amplification via Envoy backpressure, and closed the systemic gap using Redis ACLs.",
    strengths: [
      "Inspected `redis-cli info clients` and `git diff HEAD~1` before executing any remediation.",
      "Protected financial ledger integrity by never bypassing UPI idempotency.",
      "Paired immediate mitigation with a permanent Redis ACL blocklist against O(N) commands.",
    ],
    blindSpots: [
      "Could also run `pg_stat_activity` in Stage 2 to document explicit zero-lock confirmation for the postmortem appendix.",
    ],
    decisionReviews: [
      {
        nodeTitle: "Stage 1 — Sudden 503 Checkout Spike",
        choiceLabel: "Roll back checkout-api to v2.18.3 & isolate KEYS caller",
        verdict: "optimal",
        critique:
          "Spot-on root-cause isolation. Avoiding blind pod restarts prevented a thundering herd against an already pinned Redis thread.",
      },
      {
        nodeTitle: "Stage 2 — Retry Backlog & Queue Drain",
        choiceLabel: "Enable Envoy adaptive load-shedding with Retry-After jitter + status update",
        verdict: "optimal",
        critique:
          "Strong systems intuition—protected downstream NPCI rate limits while communicating clearly with merchants.",
      },
      {
        nodeTitle: "Stage 3 — Production Verification & Guardrail Lock",
        choiceLabel: "Disable Redis `KEYS` via ACL, blocklist in CI, & close incident with RCA",
        verdict: "optimal",
        critique:
          "Closed the loop at the infrastructure boundary so future deploys cannot reintroduce the same outage class.",
      },
    ],
    hiringSignal: {
      recommendation: "Strong Fast-Track",
      recommendedLevel: "Staff / Senior SRE & Distributed Systems",
      recruiterNote:
        "High-signal proof of production debugging without AI assistance. Recommended to bypass initial coding screen directly to Systems Architecture & Bar Raiser.",
    },
    source: "deterministic_fallback",
  },
};

