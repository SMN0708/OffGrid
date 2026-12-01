import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { ROOT_CAUSES } from "@/data/realWorld";
import type {
  IncidentTimelineEvent,
  PostmortemCoaching,
  PostmortemTakeaway,
} from "@/lib/replay";
import type { PillarBreakdowns, RunTelemetry } from "@/lib/scoring";

export const runtime = "nodejs";

interface PostmortemRequestBody {
  scenarioId: string;
  scenarioCode: string;
  scenarioTitle: string;
  mode: "guided" | "crisis";
  candidateName: string;
  finalStatus: "RESOLVED" | "DEGRADED" | "CATASTROPHIC";
  telemetry?: RunTelemetry;
  timeline?: IncidentTimelineEvent[];
  rootCauseAnswer?: string;
  commandsRun?: string[];
  breakdowns?: PillarBreakdowns;
  scores?: {
    overall: number;
    diagnostics: number;
    mitigation: number;
    composure: number;
    communication: number;
    grade: string;
  };
}

const PREVENTIVE_ACTIONS: Record<string, { title: string; detail: string; actionItem: string }> = {
  "INC-PAY-409": {
    title: "Block O(N) Redis scans via ACL & enforce jittered retry budgets",
    detail:
      "Disable `KEYS`, `FLUSHALL`, and `FLUSHDB` for application Redis users using ACL rules, and add a CI static analysis gate verifying O(1) `EXISTS`/`GET` idempotency checks with bounded exponential backoff.",
    actionItem: "Apply Redis ACL `-keys +exists` and CI lint rule on checkout-api",
  },
  "INC-DB-712": {
    title: "Isolate BI analytics to read replicas & cap statement_timeout",
    detail:
      "Route `bi_analytics` queries exclusively to a dedicated read replica via PgBouncer and enforce `ALTER ROLE bi_analytics SET statement_timeout = '5s'` so ad-hoc scans can never hold long table locks on `pg-orders-primary`.",
    actionItem: "Move bi_analytics to read replica & enforce 5s statement_timeout",
  },
  "INC-NET-305": {
    title: "Automate mTLS leaf cert expiry alerts & bound CoreDNS negative TTL",
    detail:
      "Alert via cert-manager when any mesh leaf cert drops below 14 days remaining, verify automated hot-reload in staging, and cap CoreDNS `negative_ttl` at 5–15 seconds to eliminate stale NXDOMAIN blackholes.",
    actionItem: "Add 14-day cert-manager expiry alert & cap CoreDNS negative TTL <= 15s",
  },
  "INC-K8S-819": {
    title: "Enforce bounded LRU caches & heap soak tests in CI",
    detail:
      "Replace unbounded in-memory Maps with size-capped LRU caches (`maxEntries` + TTL) and run a 10-minute heap-growth soak gate in CI before deploying containers with strict 2Gi cgroup memory limits.",
    actionItem: "Add bounded LRU policy & CI heap-growth check to search-worker",
  },
  "INC-AUTH-501": {
    title: "Enforce two-phase JWKS key pre-publishing & 60s edge TTL",
    detail:
      "Lower CDN `Cache-Control: max-age` on `/.well-known/jwks.json` to <= 60s and require a 24-hour pre-publish window so every edge POP caches the new public `kid` before signing flips.",
    actionItem: "Set JWKS CDN max-age=60s and automate two-phase KMS key rotation",
  },
  "INC-AUTH-502": {
    title: "Enforce two-phase JWKS key pre-publishing & 60s edge TTL",
    detail:
      "Lower CDN `Cache-Control: max-age` on `/.well-known/jwks.json` to <= 60s and require a 24-hour pre-publish window so every edge POP caches the new public `kid` before signing flips.",
    actionItem: "Set JWKS CDN max-age=60s and automate two-phase KMS key rotation",
  },
  "INC-DB-504": {
    title: "Require EXPLAIN ANALYZE & CONCURRENTLY migration checks in CI",
    detail:
      "Gate new query filters behind automated `EXPLAIN ANALYZE` plan checks on production-scale row counts and enforce `CREATE INDEX CONCURRENTLY` in migration linters to avoid write locks.",
    actionItem: "Add SQL migration linter requiring CONCURRENTLY and index coverage",
  },
  "INC-K8S-503": {
    title: "Enforce streaming uploads & ingress max-body-size limits",
    detail:
      "Ban full-buffer `req.arrayBuffer()` handlers for media uploads in favor of streaming pipelines, and enforce an ingress `max-body-size` cap aligned with container memory limits.",
    actionItem: "Require streaming upload handlers & ingress body-size cap in CI",
  },
  "INC-DNS-522": {
    title: "Mandate exponential backoff with jitter & DLQ on all workers",
    detail:
      "Disallow `retry_delay_ms: 0` in queue configs via schema validation and enforce exponential backoff with jitter plus a dead-letter queue so slowed external partners never trigger retry storms.",
    actionItem: "Add queue.yaml schema check requiring exponential backoff + jitter + DLQ",
  },
};

function isPlaceholderKey(key: string | undefined): boolean {
  if (!key) return true;
  const trimmed = key.trim();
  return (
    trimmed.length < 10 ||
    trimmed.toLowerCase().includes("your_") ||
    trimmed.toLowerCase().includes("placeholder")
  );
}

function buildDeterministicCoaching(body: PostmortemRequestBody): PostmortemCoaching {
  const telemetry = body.telemetry;
  const timeline = body.timeline ?? [];
  const cmds =
    timeline.length > 0
      ? timeline.map((t) => t.command)
      : body.commandsRun ?? [];
  const accurateCount = timeline.filter((t) => t.predictionMatched).length;
  const diagCmds = timeline.filter((t) => t.actionKind === "diagnostic");
  const destructiveCount = telemetry?.destructiveActionsCount ?? 0;
  const wrongPreds = telemetry?.wrongPredictionsCount ?? 0;
  const invalidCmds = telemetry?.invalidCommandsCount ?? 0;
  const peakErr = telemetry?.peakErrorRate ?? 0;
  const elapsed = telemetry?.elapsedSeconds ?? 0;
  const targetSla = telemetry?.targetSlaSeconds ?? 180;
  const overtime = Math.max(0, elapsed - targetSla);

  // 1. Diagnostic highlight
  const firstDiagCmd = diagCmds[0]?.command || cmds[0] || "cluster inspection probes";
  const rootCauseNote = body.rootCauseAnswer?.trim()
    ? ` Your 1-sentence root-cause summary ("${body.rootCauseAnswer.trim().slice(0, 110)}") accurately framed the incident mechanism before patching.`
    : "";

  const diagnosticTakeaway: PostmortemTakeaway =
    diagCmds.length > 0
      ? {
          category: "diagnostic",
          title:
            accurateCount >= Math.ceil(timeline.length * 0.75)
              ? "Disciplined evidence gathering & strong hypothesis calibration"
              : "Direct CLI telemetry inspection before stabilization",
          detail: `Executed ${cmds.length} command(s) starting with \`${firstDiagCmd}\`, calibrating ${accurateCount}/${Math.max(1, timeline.length)} predictions against live telemetry.${rootCauseNote}`,
        }
      : {
          category: "diagnostic",
          title: "Completed incident workflow under pressure",
          detail: `Navigated ${body.scenarioCode} to ${body.finalStatus} in ${elapsed}s.${rootCauseNote} Running read-only diagnostic commands first in future incidents will surface root-cause evidence faster.`,
        };

  // 2. Blameless risk / mistake reflection
  let mistakeTakeaway: PostmortemTakeaway;
  if (destructiveCount > 0) {
    mistakeTakeaway = {
      category: "mistake",
      title: `Contain blast radius before mutating state (${destructiveCount} cascading action${destructiveCount === 1 ? "" : "s"})`,
      detail: `A high-risk or wrong-target action pushed peak error rate to ${peakErr.toFixed(1)}%. Pause to confirm which layer is actually saturated via read-only probes before restarting pods, flushing caches, or altering live policies.`,
    };
  } else if (wrongPreds > 0 || invalidCmds > 0 || overtime > 0) {
    const reasons: string[] = [];
    if (wrongPreds > 0) reasons.push(`${wrongPreds} missed prediction hypothesis`);
    if (invalidCmds > 0) reasons.push(`${invalidCmds} invalid CLI command${invalidCmds === 1 ? "" : "s"}`);
    if (overtime > 0) reasons.push(`+${overtime}s over the ${targetSla}s MTTR SLA`);
    if (telemetry?.usedBeginnerMcq) reasons.push("Beginner MCQ assist enabled");
    mistakeTakeaway = {
      category: "mistake",
      title: "Tighten triage speed & mental-model calibration",
      detail: `Incident remained free of destructive cascades, with improvement room around ${reasons.join(", ")}. Practicing command-family probes in Engineer Mode will shorten time-to-isolation under peak load.`,
    };
  } else {
    mistakeTakeaway = {
      category: "mistake",
      title: "Zero cascades & within SLA — verify adjacent subsystems for audit completeness",
      detail: `Resolved cleanly in ${elapsed}s (within ${targetSla}s SLA) with zero destructive actions and peak error rate contained at ${peakErr.toFixed(1)}%. In production postmortems, explicitly logging healthy adjacent layers (e.g. DB/DNS/pods) strengthens peer review.`,
    };
  }

  // 3. Concrete preventive engineering action item
  const preventiveSpec = PREVENTIVE_ACTIONS[body.scenarioCode] ?? {
    title: "Add automated regression guardrails & canary SLO abort gates",
    detail: `Codify a pre-merge CI check and automated canary rollback threshold for ${body.scenarioCode} so this failure mode is caught before reaching 100% production traffic.`,
    actionItem: `Add canary SLO rollback & CI check for ${body.scenarioCode}`,
  };

  const preventionTakeaway: PostmortemTakeaway = {
    category: "prevention",
    title: preventiveSpec.title,
    detail: preventiveSpec.detail,
    actionItem: preventiveSpec.actionItem,
  };

  return {
    source: "deterministic_fallback",
    takeaways: [diagnosticTakeaway, mistakeTakeaway, preventionTakeaway],
  };
}

export async function POST(req: NextRequest) {
  let body: PostmortemRequestBody;
  try {
    body = (await req.json()) as PostmortemRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload for /api/postmortem" },
      { status: 400 }
    );
  }

  const fallback = buildDeterministicCoaching(body);
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (isPlaceholderKey(apiKey)) {
    return NextResponse.json(fallback, { status: 200 });
  }

  try {
    const ai = new GoogleGenAI({ apiKey: apiKey! });
    const timelineBrief = (body.timeline ?? []).slice(0, 15).map((ev) => ({
      t: `T+${ev.elapsedSec}s`,
      cmd: ev.command,
      kind: ev.actionKind,
      hypothesis: ev.hypothesis,
      accurate: ev.predictionMatched,
      errAfter: ev.errorRateAfter,
      p95After: ev.p95LatencyAfter,
    }));

    const verifiedRootCause =
      ROOT_CAUSES[body.scenarioCode] ?? "Production bottleneck isolated during simulation.";

    const prompt = `You are a Principal Site Reliability Engineer writing a blameless postmortem coaching critique for an incident simulation run.

INCIDENT CONTEXT:
- Code & Title: ${body.scenarioCode} — ${body.scenarioTitle}
- Mode: ${body.mode} | Final Status: ${body.finalStatus}
- Verified Mechanism: ${verifiedRootCause}
- Candidate's 1-Sentence Root Cause Answer: ${body.rootCauseAnswer ? `"${body.rootCauseAnswer}"` : "(not submitted)"}

RUN TELEMETRY:
- MTTR: ${body.telemetry?.elapsedSeconds ?? "unknown"}s vs Target SLA ${body.telemetry?.targetSlaSeconds ?? 180}s
- Peak Error Rate: ${body.telemetry?.peakErrorRate ?? "unknown"}%
- Peak Latency p95: ${body.telemetry?.peakLatencyMs ?? "unknown"}ms
- Estimated Revenue Impact: $${body.telemetry?.estimatedRevenueImpactUsd ?? 0}
- Wrong Predictions: ${body.telemetry?.wrongPredictionsCount ?? 0}
- Destructive / Cascading Actions: ${body.telemetry?.destructiveActionsCount ?? 0}
- Invalid Commands: ${body.telemetry?.invalidCommandsCount ?? 0}
- Used Beginner MCQ: ${Boolean(body.telemetry?.usedBeginnerMcq)}
- Pillar Scores: ${JSON.stringify(body.scores ?? {})}

CHRONOLOGICAL COMMAND TIMELINE:
${JSON.stringify(timelineBrief, null, 2)}

Generate EXACTLY 3 concise, grounded, blameless SRE postmortem takeaways referencing their actual commands, metrics, and root-cause explanation:
1. category "diagnostic": What they diagnosed well (reference specific commands or root-cause clarity).
2. category "mistake": Blameless reflection on any cascading mistakes, missed hypotheses, typos, or SLA overtime (if spotless, note a nuanced resilience/verification tip).
3. category "prevention": A concrete, actionable engineering prevention item tailored to ${body.scenarioCode} (include a crisp short "actionItem" ticket title).

Return ONLY valid JSON:
{
  "takeaways": [
    { "category": "diagnostic", "title": "string (max 10 words)", "detail": "string (1-2 crisp sentences)" },
    { "category": "mistake", "title": "string (max 10 words)", "detail": "string (1-2 crisp sentences)" },
    { "category": "prevention", "title": "string (max 10 words)", "detail": "string (1-2 crisp sentences)", "actionItem": "string (short ticket title)" }
  ]
}`;

    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 6500)
    );

    const geminiPromise = ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        temperature: 0.25,
      },
    });

    const response = await Promise.race([geminiPromise, timeoutPromise]);
    if (!response) {
      return NextResponse.json(fallback, { status: 200 });
    }

    const rawText = response.text?.trim();
    if (!rawText) {
      return NextResponse.json(fallback, { status: 200 });
    }

    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    const parsed = JSON.parse(cleaned) as { takeaways?: PostmortemTakeaway[] };
    if (
      !Array.isArray(parsed.takeaways) ||
      parsed.takeaways.length < 3 ||
      parsed.takeaways.some((t) => !t.title || !t.detail)
    ) {
      return NextResponse.json(fallback, { status: 200 });
    }

    const normalized: PostmortemTakeaway[] = parsed.takeaways.slice(0, 3).map((t, idx) => ({
      category:
        t.category === "diagnostic" || t.category === "mistake" || t.category === "prevention"
          ? t.category
          : idx === 0
          ? "diagnostic"
          : idx === 1
          ? "mistake"
          : "prevention",
      title: String(t.title).trim(),
      detail: String(t.detail).trim(),
      ...(t.actionItem ? { actionItem: String(t.actionItem).trim() } : {}),
    }));

    const result: PostmortemCoaching = {
      source: "gemini",
      takeaways: normalized,
    };

    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json(fallback, { status: 200 });
  }
}
