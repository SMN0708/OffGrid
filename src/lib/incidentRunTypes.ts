import type { ReplayPayload } from "@/lib/replay";
import type { TrajectoryNode } from "@/lib/trajectory";
import { computeRunScore } from "@/lib/scoring";

export interface AuthUserSummary {
  id: string;
  email: string | null;
  fullName: string | null;
  handle: string;
}

export interface IncidentRunRow {
  id: string;
  created_at: string;
  user_id: string | null;
  user_email: string | null;
  handle: string;
  scenario_id: string;
  scenario_title: string;
  calibration_score: number;
  final_p95_ms: number;
  final_error_pct: number;
  steps_taken: number;
  trajectory:
    | {
        nodes?: TrajectoryNode[];
        replay?: ReplayPayload;
        calibration_points?: number;
      }
    | TrajectoryNode[]
    | null;
}

export interface SaveIncidentRunResult {
  id: string;
  savedToSupabase: boolean;
  error?: string;
  handleUsed: string;
}

export function resolveDisplayHandle(
  candidateName: string | undefined,
  user: { email?: string | null; user_metadata?: Record<string, unknown> } | null
): string {
  const cleanedCandidate = (candidateName || "").trim();
  if (
    cleanedCandidate &&
    cleanedCandidate.toLowerCase() !== "guest sre" &&
    cleanedCandidate.toLowerCase() !== "anonymous sre"
  ) {
    return cleanedCandidate;
  }

  const metaName =
    (typeof user?.user_metadata?.full_name === "string" &&
      user.user_metadata.full_name.trim()) ||
    (typeof user?.user_metadata?.name === "string" &&
      user.user_metadata.name.trim()) ||
    (typeof user?.user_metadata?.handle === "string" &&
      user.user_metadata.handle.trim());
  if (metaName) return metaName;

  if (user?.email) {
    const prefix = user.email.split("@")[0]?.trim();
    if (prefix) return prefix;
  }

  return "Anonymous SRE";
}

export function toAuthUserSummary(
  user: {
    id: string;
    email?: string | null;
    user_metadata?: Record<string, unknown>;
  } | null
): AuthUserSummary | null {
  if (!user) return null;
  const fullName =
    (typeof user.user_metadata?.full_name === "string" &&
      user.user_metadata.full_name.trim()) ||
    (typeof user.user_metadata?.name === "string" &&
      user.user_metadata.name.trim()) ||
    null;

  return {
    id: user.id,
    email: user.email ?? null,
    fullName,
    handle: resolveDisplayHandle(undefined, user),
  };
}

export function incidentRunRowToReplayPayload(row: IncidentRunRow): ReplayPayload {
  const traj = row.trajectory;
  if (traj && !Array.isArray(traj) && traj.replay && traj.replay.scenarioId) {
    return {
      ...traj.replay,
      id: row.id,
      createdAt: row.created_at || traj.replay.createdAt,
      candidateName: row.handle || traj.replay.candidateName || "Anonymous SRE",
      trajectoryHistory:
        traj.replay.trajectoryHistory ??
        (Array.isArray(traj.nodes) ? traj.nodes : undefined),
    };
  }

  const nodes: TrajectoryNode[] = Array.isArray(traj)
    ? traj
    : traj && Array.isArray(traj.nodes)
    ? traj.nodes
    : [];

  const finalStatus: "RESOLVED" | "DEGRADED" | "CATASTROPHIC" =
    row.final_error_pct < 3 && row.final_p95_ms < 500
      ? "RESOLVED"
      : row.final_error_pct > 50
      ? "CATASTROPHIC"
      : "DEGRADED";

  const wrongCount = nodes.filter((n) => n.accuracyPct < 75).length;
  const destructiveCount = nodes.filter((n) => n.stateDeltaType === "cascade").length;
  const peakErr = Math.max(
    row.final_error_pct,
    ...nodes.map((n) => n.errorRatePct),
    0
  );
  const peakP95 = Math.max(
    row.final_p95_ms,
    ...nodes.map((n) => n.p95Ms),
    0
  );
  const elapsedSec = Math.max(
    1,
    nodes[nodes.length - 1]?.elapsedSec ?? row.steps_taken * 25
  );

  const telemetry = {
    elapsedSeconds: elapsedSec,
    targetSlaSeconds: 180,
    wrongPredictionsCount: wrongCount,
    diagnosticWrongPredictions: wrongCount,
    mitigationWrongPredictions: 0,
    destructiveActionsCount: destructiveCount,
    invalidCommandsCount: 0,
    usedBeginnerMcq: false,
    usedHintsCount: 0,
    mentalModelAttempts: 1,
    peakErrorRate: peakErr,
    peakLatencyMs: peakP95,
    finalStatus,
  };

  const computed = computeRunScore(telemetry);
  const overall = Number.isFinite(row.calibration_score)
    ? row.calibration_score
    : computed.overall;

  return {
    id: row.id,
    createdAt: row.created_at,
    scenarioId: row.scenario_id,
    scenarioCode: row.scenario_id.toUpperCase(),
    scenarioTitle: row.scenario_title,
    mode: "crisis",
    language: "en",
    candidateName: row.handle || "Anonymous SRE",
    finalStatus,
    elapsedSec,
    commandsCount: row.steps_taken,
    cluesDiscovered: [],
    finalMetrics: {
      errorRate: row.final_error_pct,
      p99LatencyMs: Math.round(row.final_p95_ms * 1.12),
      uptimeScore: Math.max(0, Number((100 - row.final_error_pct).toFixed(1))),
      revenueAtRiskUsd: row.final_error_pct < 3 ? 0 : Math.round(row.final_error_pct * 120),
      activeConnections: 1200,
    },
    decisions: [],
    scores: {
      overall,
      diagnostics: computed.diagnostics,
      mitigation: computed.mitigation,
      composure: computed.composure,
      communication: computed.communication,
      grade: computed.grade,
      archetype: computed.archetype,
      tags: computed.tags,
    },
    telemetry,
    breakdowns: computed.breakdowns,
    trajectoryHistory: nodes,
    timeline: nodes.map((n, i) => ({
      step: n.stepNumber || i + 1,
      elapsedSec: n.elapsedSec ?? (i + 1) * 20,
      timestamp: `T+${n.elapsedSec ?? (i + 1) * 20}s`,
      command: n.command,
      actionKind:
        n.stateDeltaType === "recovery"
          ? "remediation"
          : n.stateDeltaType === "cascade"
          ? "destructive"
          : "diagnostic",
      hypothesis: n.hypothesis,
      actualOutcome: n.evaluationReason || n.stateDeltaType,
      predictionMatched: n.accuracyPct >= 75,
      errorRateAfter: n.errorRatePct,
      p95LatencyAfter: n.p95Ms,
      summary: n.evaluationReason || `p95 ${n.p95Ms}ms · err ${n.errorRatePct}%`,
    })),
    evaluation: {
      overallScore: overall,
      grade: computed.grade,
      archetype: computed.archetype,
      executiveSummary: `${row.handle || "Anonymous SRE"} completed ${row.scenario_title} across ${row.steps_taken} steps, finishing at ${row.final_p95_ms}ms p95 and ${row.final_error_pct}% error rate (Score ${overall}/100).`,
      strengths: [
        `Completed incident run with final p95 latency of ${row.final_p95_ms}ms and ${row.final_error_pct}% errors.`,
      ],
      blindSpots:
        wrongCount > 0
          ? [`${wrongCount} step(s) had missed pre-execution predictions.`]
          : ["Keep verifying adjacent tiers in postmortems."],
      decisionReviews: [],
      hiringSignal: {
        recommendation:
          overall >= 82 && finalStatus === "RESOLVED"
            ? "Strong Fast-Track"
            : overall >= 65
            ? "Interview Ready"
            : "Needs Deepening",
        recommendedLevel:
          overall >= 90 ? "Senior / Staff SRE" : overall >= 75 ? "SDE-3 / Platform" : "SDE-2",
        recruiterNote: "Persisted live OffGrid incident run from Supabase.",
      },
      source: "deterministic_fallback",
    },
  };
}
