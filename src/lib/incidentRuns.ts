import { getSupabaseClient } from "@/lib/supabase";
import {
  loadReplayLocally,
  saveReplayLocally,
  type ReplayPayload,
} from "@/lib/replay";
import type { TrajectoryNode } from "@/lib/trajectory";
import { computeRunScore } from "@/lib/scoring";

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

/**
 * Inserts a new user-bound row into Supabase `incident_runs` using the current
 * Supabase Auth user (`supabase.auth.getUser()`), returning the persisted row UUID
 * for permanent `/report/[id]` routing.
 */
export async function saveIncidentRun(params: {
  payload: ReplayPayload;
  finalP95Ms: number;
  calibrationPoints?: number;
}): Promise<SaveIncidentRunResult> {
  const { payload, finalP95Ms, calibrationPoints } = params;
  const supabase = getSupabaseClient();

  if (!supabase) {
    saveReplayLocally(payload);
    return {
      id: payload.id,
      savedToSupabase: false,
      handleUsed: resolveDisplayHandle(payload.candidateName, null),
    };
  }

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const handle = resolveDisplayHandle(payload.candidateName, user);
    const enrichedPayload: ReplayPayload = {
      ...payload,
      candidateName: handle,
    };

    const insertRow = {
      user_id: user?.id ?? null,
      user_email: user?.email ?? null,
      handle,
      scenario_id: enrichedPayload.scenarioId,
      scenario_title: enrichedPayload.scenarioTitle,
      calibration_score: Math.round(enrichedPayload.evaluation.overallScore),
      final_p95_ms: Math.max(0, Math.round(finalP95Ms)),
      final_error_pct: Number(
        (enrichedPayload.finalMetrics.errorRate ?? 0).toFixed(1)
      ),
      steps_taken: Math.max(
        enrichedPayload.trajectoryHistory?.length ?? 0,
        enrichedPayload.decisions.length,
        enrichedPayload.commandsCount
      ),
      trajectory: {
        nodes: enrichedPayload.trajectoryHistory ?? [],
        calibration_points: calibrationPoints ?? 0,
        replay: enrichedPayload,
      },
    };

    const { data, error } = await supabase
      .from("incident_runs")
      .insert(insertRow)
      .select("id")
      .single();

    if (error || !data?.id) {
      console.error("[supabase] Failed to insert into incident_runs:", error);
      saveReplayLocally(enrichedPayload);
      return {
        id: enrichedPayload.id,
        savedToSupabase: false,
        error: error?.message ?? "Insert failed",
        handleUsed: handle,
      };
    }

    const rowUuid = String(data.id);
    const syncedPayload: ReplayPayload = {
      ...enrichedPayload,
      id: rowUuid,
    };
    saveReplayLocally(syncedPayload);

    return {
      id: rowUuid,
      savedToSupabase: true,
      handleUsed: handle,
    };
  } catch (err) {
    console.error("[supabase] Exception inserting into incident_runs:", err);
    saveReplayLocally(payload);
    return {
      id: payload.id,
      savedToSupabase: false,
      error: err instanceof Error ? err.message : "Unknown error",
      handleUsed: resolveDisplayHandle(payload.candidateName, null),
    };
  }
}

/**
 * Reconstructs a full ReplayPayload from a Supabase `incident_runs` row.
 */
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

export async function fetchIncidentRunById(
  id: string
): Promise<{ row: IncidentRunRow | null; replay: ReplayPayload | null; error?: string }> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("incident_runs")
        .select("*")
        .eq("id", id)
        .single();

      if (!error && data) {
        const row = data as IncidentRunRow;
        return {
          row,
          replay: incidentRunRowToReplayPayload(row),
        };
      }
      if (error) {
        console.error("[supabase] fetchIncidentRunById error:", error);
      }
    } catch (err) {
      console.error("[supabase] fetchIncidentRunById exception:", err);
    }
  }

  // Fallback to local cache if report was saved locally under this ID
  const local = loadReplayLocally(id);
  if (local) {
    return { row: null, replay: local };
  }
  return { row: null, replay: null, error: "Lab report not found." };
}

export async function fetchGlobalLeaderboard(
  limit = 5
): Promise<{ rows: IncidentRunRow[]; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { rows: [] };

  try {
    const { data, error } = await supabase
      .from("incident_runs")
      .select("*")
      .order("calibration_score", { ascending: false })
      .order("final_p95_ms", { ascending: true })
      .limit(limit);

    if (error) {
      console.error("[supabase] fetchGlobalLeaderboard error:", error);
      return { rows: [], error: error.message };
    }
    return { rows: (data ?? []) as IncidentRunRow[] };
  } catch (err) {
    return {
      rows: [],
      error: err instanceof Error ? err.message : "Failed to load leaderboard",
    };
  }
}

export async function fetchMyLabReports(
  userId: string,
  limit = 25
): Promise<{ rows: IncidentRunRow[]; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase || !userId) return { rows: [] };

  try {
    const { data, error } = await supabase
      .from("incident_runs")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      console.error("[supabase] fetchMyLabReports error:", error);
      return { rows: [], error: error.message };
    }
    return { rows: (data ?? []) as IncidentRunRow[] };
  } catch (err) {
    return {
      rows: [],
      error: err instanceof Error ? err.message : "Failed to load personal reports",
    };
  }
}

/**
 * Bonus fallback: If a user completes a guest run while logged out and then
 * signs in on `/report/[id]`, bind that anonymous row (`user_id IS NULL`) to
 * their Supabase Auth account so the report appears in My Lab Reports.
 */
export async function claimGuestIncidentRun(
  reportId: string
): Promise<{ claimed: boolean; handle?: string; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase || !reportId) return { claimed: false };

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { claimed: false };

    const claimedHandle = resolveDisplayHandle(undefined, user);
    const { data, error } = await supabase
      .from("incident_runs")
      .update({
        user_id: user.id,
        user_email: user.email ?? null,
        handle: claimedHandle,
      })
      .eq("id", reportId)
      .is("user_id", null)
      .select("id, handle")
      .maybeSingle();

    if (error) {
      console.error("[supabase] claimGuestIncidentRun error:", error);
      return { claimed: false, error: error.message };
    }

    return {
      claimed: Boolean(data?.id),
      handle: data?.handle ?? claimedHandle,
    };
  } catch (err) {
    console.error("[supabase] claimGuestIncidentRun exception:", err);
    return {
      claimed: false,
      error: err instanceof Error ? err.message : "Could not claim guest run",
    };
  }
}
