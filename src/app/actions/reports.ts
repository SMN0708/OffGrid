"use server";

import { revalidatePath } from "next/cache";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabaseServer";
import {
  incidentRunRowToReplayPayload,
  resolveDisplayHandle,
  toAuthUserSummary,
  type AuthUserSummary,
  type IncidentRunRow,
  type SaveIncidentRunResult,
} from "@/lib/incidentRunTypes";
import type { ReplayPayload } from "@/lib/replay";

/**
 * Server Action: inserts a user-bound row into `incident_runs` using the
 * HTTP-only cookie Supabase session and returns the persisted row UUID.
 */
export async function saveIncidentRunAction(params: {
  payload: ReplayPayload;
  finalP95Ms: number;
  calibrationPoints?: number;
}): Promise<SaveIncidentRunResult> {
  const { payload, finalP95Ms, calibrationPoints } = params;
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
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
      console.error("[supabase-server] Failed to insert incident_runs:", error);
      return {
        id: enrichedPayload.id,
        savedToSupabase: false,
        error: error?.message ?? "Insert failed",
        handleUsed: handle,
      };
    }

    const rowUuid = String(data.id);
    revalidatePath(`/report/${rowUuid}`);
    revalidatePath("/replay");

    return {
      id: rowUuid,
      savedToSupabase: true,
      handleUsed: handle,
    };
  } catch (err) {
    console.error("[supabase-server] Exception inserting incident_runs:", err);
    return {
      id: payload.id,
      savedToSupabase: false,
      error: err instanceof Error ? err.message : "Unknown error",
      handleUsed: resolveDisplayHandle(payload.candidateName, null),
    };
  }
}

/**
 * Server Action: binds an unclaimed guest report (`user_id IS NULL`) to the
 * currently signed-in Supabase user on `/report/[id]`.
 */
export async function claimGuestIncidentRunAction(
  reportId: string
): Promise<{ claimed: boolean; handle?: string; error?: string }> {
  const supabase = await createSupabaseServerClient();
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
      console.error("[supabase-server] claimGuestIncidentRunAction error:", error);
      return { claimed: false, error: error.message };
    }

    if (data?.id) {
      try {
        revalidatePath(`/report/${reportId}`);
      } catch {
        // Ignored when invoked during a Server Component render
      }
    }

    return {
      claimed: Boolean(data?.id),
      handle: data?.handle ?? claimedHandle,
    };
  } catch (err) {
    console.error("[supabase-server] claimGuestIncidentRunAction exception:", err);
    return {
      claimed: false,
      error: err instanceof Error ? err.message : "Could not claim guest run",
    };
  }
}

/**
 * Server-side query / Server Action: fetches a specific lab report by UUID.
 */
export async function getIncidentRunByIdAction(
  id: string
): Promise<{ row: IncidentRunRow | null; replay: ReplayPayload | null; error?: string }> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { row: null, replay: null, error: "Supabase is not configured on the server." };
  }

  try {
    const { data, error } = await supabase
      .from("incident_runs")
      .select("*")
      .eq("id", id)
      .single();

    if (error || !data) {
      if (error) {
        console.error("[supabase-server] getIncidentRunByIdAction error:", error);
      }
      return { row: null, replay: null, error: "Lab report not found." };
    }

    const row = data as IncidentRunRow;
    return {
      row,
      replay: incidentRunRowToReplayPayload(row),
    };
  } catch (err) {
    console.error("[supabase-server] getIncidentRunByIdAction exception:", err);
    return {
      row: null,
      replay: null,
      error: err instanceof Error ? err.message : "Lab report lookup failed.",
    };
  }
}

/**
 * Server-side query / Server Action: fetches current auth user, optionally
 * claims an anonymous guest report, and returns both Top 5 Global Leaderboard
 * and personal My Lab Reports.
 */
export async function getLeaderboardAndHistoryAction(
  currentReportId?: string
): Promise<{
  configured: boolean;
  user: AuthUserSummary | null;
  leaderboard: IncidentRunRow[];
  myReports: IncidentRunRow[];
  claimedHandle?: string;
  error?: string;
}> {
  const configured = isServerSupabaseConfigured();
  if (!configured) {
    return {
      configured: false,
      user: null,
      leaderboard: [],
      myReports: [],
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      configured: false,
      user: null,
      leaderboard: [],
      myReports: [],
    };
  }

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const userSummary = toAuthUserSummary(user);

    let claimedHandle: string | undefined;
    if (user && currentReportId) {
      const claimRes = await claimGuestIncidentRunAction(currentReportId);
      if (claimRes.claimed && claimRes.handle) {
        claimedHandle = claimRes.handle;
      }
    }

    const [lbRes, myRes] = await Promise.all([
      supabase
        .from("incident_runs")
        .select("*")
        .order("calibration_score", { ascending: false })
        .order("final_p95_ms", { ascending: true })
        .limit(5),
      user
        ? supabase
            .from("incident_runs")
            .select("*")
            .eq("user_id", user.id)
            .order("created_at", { ascending: false })
            .limit(25)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (lbRes.error) {
      console.error("[supabase-server] leaderboard error:", lbRes.error);
    }
    if (myRes.error) {
      console.error("[supabase-server] myReports error:", myRes.error);
    }

    return {
      configured: true,
      user: userSummary,
      leaderboard: (lbRes.data ?? []) as IncidentRunRow[],
      myReports: (myRes.data ?? []) as IncidentRunRow[],
      claimedHandle,
      error: lbRes.error?.message || myRes.error?.message,
    };
  } catch (err) {
    console.error("[supabase-server] getLeaderboardAndHistoryAction exception:", err);
    return {
      configured: true,
      user: null,
      leaderboard: [],
      myReports: [],
      error: err instanceof Error ? err.message : "Failed to load report history.",
    };
  }
}
