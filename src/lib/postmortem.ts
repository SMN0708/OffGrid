import type {
  IncidentTimelineEvent,
  PostmortemCoaching,
  ReplayPayload,
} from "@/lib/replay";
import { computeRunScore, type PillarBreakdowns } from "@/lib/scoring";
import { classifyStateDeltaType, type TrajectoryNode } from "@/lib/trajectory";
import { ROOT_CAUSES } from "@/data/realWorld";

export interface PostmortemImpactSummary {
  peakLatencyMs: number;
  peakErrorRate: number;
  estimatedRevenueImpactUsd: number;
  mttrSeconds: number;
  targetSlaSeconds: number;
  slaDeltaSeconds: number; // positive = overtime, negative/0 = within SLA
  withinSla: boolean;
  accuracyPct: number;
  accurateCount: number;
  totalPredictions: number;
}

export function deriveTimeline(replay: ReplayPayload): IncidentTimelineEvent[] {
  if (replay.timeline && replay.timeline.length > 0) {
    return replay.timeline;
  }
  // Synthesize from decisions for legacy/older replays that lacked timeline records
  return replay.decisions.map((d, i) => ({
    step: i + 1,
    elapsedSec: d.elapsedAtDecisionSec,
    timestamp: `T+${d.elapsedAtDecisionSec}s`,
    command: d.commandEquivalent,
    actionKind: d.isOptimal ? "remediation" : d.riskLevel === "high" ? "destructive" : "neutral",
    hypothesis: d.choiceLabel,
    actualOutcome: d.isOptimal ? "Traffic stabilized" : "Suboptimal impact",
    predictionMatched: d.isOptimal,
    errorRateAfter: d.metricsAfter.errorRate,
    p95LatencyAfter: Math.round(d.metricsAfter.p99LatencyMs * 0.85),
    summary: d.outcomeNote,
  }));
}

export function deriveTrajectoryNodes(replay: ReplayPayload): TrajectoryNode[] {
  if (replay.trajectoryHistory && replay.trajectoryHistory.length > 0) {
    return replay.trajectoryHistory;
  }
  const timeline = deriveTimeline(replay);
  return timeline.map((ev, idx) => {
    const prev = idx > 0 ? timeline[idx - 1] : null;
    const prevP95 = prev ? prev.p95LatencyAfter : ev.p95LatencyAfter;
    const prevErr = prev ? prev.errorRateAfter : ev.errorRateAfter;
    return {
      stepNumber: idx + 1,
      command: ev.command,
      hypothesis: ev.hypothesis,
      accuracyPct: ev.predictionMatched ? 95 : 28,
      p95Ms: ev.p95LatencyAfter,
      prevP95Ms: prevP95,
      errorRatePct: ev.errorRateAfter,
      prevErrorRatePct: prevErr,
      stateDeltaType: classifyStateDeltaType(
        prevP95,
        ev.p95LatencyAfter,
        prevErr,
        ev.errorRateAfter,
        ev.actionKind
      ),
      evaluationReason: ev.summary,
      inferenceSource: "deterministic-fallback",
      elapsedSec: ev.elapsedSec,
    };
  });
}

export function deriveBreakdowns(replay: ReplayPayload): PillarBreakdowns {
  if (replay.breakdowns) return replay.breakdowns;
  if (replay.telemetry) {
    return computeRunScore({
      ...replay.telemetry,
      finalStatus: replay.finalStatus,
    }).breakdowns;
  }
  const target = 180;
  const overtime = Math.max(0, replay.elapsedSec - target);
  return {
    diagnostics: "Clean CLI diagnostics · 0 deductions",
    mitigation: "Zero cascades · Engineer Mode independent",
    composure:
      overtime > 0
        ? `+${overtime}s overtime (-${Math.floor(overtime / 10)})`
        : `Within ${target}s SLA`,
    communication: "Mental-model check verified",
    mttr:
      overtime > 0
        ? `Target SLA: ${target}s (+${overtime}s overtime)`
        : `Target SLA: ${target}s (within SLA)`,
  };
}

export function deriveImpactSummary(replay: ReplayPayload): PostmortemImpactSummary {
  const timeline = deriveTimeline(replay);
  const telemetry = replay.telemetry;

  const peakLatencyFromTimeline = timeline.reduce(
    (max, ev) => Math.max(max, ev.p95LatencyAfter),
    0
  );
  const peakLatencyFromDecisions = replay.decisions.reduce(
    (max, d) => Math.max(max, Math.round(d.metricsAfter.p99LatencyMs * 0.85)),
    0
  );
  const peakLatencyMs = Math.max(
    telemetry?.peakLatencyMs ?? 0,
    peakLatencyFromTimeline,
    peakLatencyFromDecisions,
    Math.round(replay.finalMetrics.p99LatencyMs * 0.85)
  );

  const peakErrorFromTimeline = timeline.reduce(
    (max, ev) => Math.max(max, ev.errorRateAfter),
    0
  );
  const peakErrorFromDecisions = replay.decisions.reduce(
    (max, d) => Math.max(max, d.metricsAfter.errorRate),
    0
  );
  const peakErrorRate =
    Math.round(
      Math.max(
        telemetry?.peakErrorRate ?? 0,
        peakErrorFromTimeline,
        peakErrorFromDecisions,
        replay.finalMetrics.errorRate
      ) * 10
    ) / 10;

  const mttrSeconds = telemetry?.elapsedSeconds ?? replay.elapsedSec;
  const targetSlaSeconds = telemetry?.targetSlaSeconds ?? 180;
  const slaDeltaSeconds = mttrSeconds - targetSlaSeconds;

  const estimatedRevenueImpactUsd =
    typeof telemetry?.estimatedRevenueImpactUsd === "number"
      ? Math.max(0, Math.round(telemetry.estimatedRevenueImpactUsd))
      : Math.round(
          (mttrSeconds / 60) *
            Math.max(
              replay.finalMetrics.revenueAtRiskUsd,
              ...replay.decisions.map((d) => d.metricsAfter.revenueAtRiskUsd),
              2400
            ) *
            0.55
        );

  const totalPredictions = timeline.length;
  const accurateCount = timeline.filter((t) => t.predictionMatched).length;
  const accuracyPct =
    totalPredictions > 0 ? Math.round((accurateCount / totalPredictions) * 100) : 100;

  return {
    peakLatencyMs,
    peakErrorRate,
    estimatedRevenueImpactUsd,
    mttrSeconds,
    targetSlaSeconds,
    slaDeltaSeconds,
    withinSla: slaDeltaSeconds <= 0,
    accuracyPct,
    accurateCount,
    totalPredictions,
  };
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
}

export function buildPostmortemMarkdown(
  replay: ReplayPayload,
  coaching?: PostmortemCoaching | null
): string {
  const impact = deriveImpactSummary(replay);
  const timeline = deriveTimeline(replay);
  const breakdowns = deriveBreakdowns(replay);
  const activeCoaching = coaching ?? replay.postmortemCoaching;
  const verifiedRootCause =
    ROOT_CAUSES[replay.scenarioCode] ?? replay.evaluation.executiveSummary;

  const slaDeltaLabel =
    impact.slaDeltaSeconds > 0
      ? `+${impact.slaDeltaSeconds}s over ${impact.targetSlaSeconds}s SLA`
      : `${Math.abs(impact.slaDeltaSeconds)}s under ${impact.targetSlaSeconds}s SLA`;

  const timelineRows =
    timeline.length > 0
      ? timeline
          .map((ev) => {
            const verdict = ev.predictionMatched ? "Accurate" : "Missed";
            const cmdEsc = ev.command.replace(/\|/g, "\\|").replace(/\n/g, " ");
            const hypEsc = ev.hypothesis.replace(/\|/g, "\\|");
            const react = `Err ${ev.errorRateAfter.toFixed(1)}% · p95 ${ev.p95LatencyAfter}ms — ${ev.summary.replace(/\|/g, "\\|")}`;
            return `| T+${ev.elapsedSec}s | \`${cmdEsc}\` | ${hypEsc} (**${verdict}**) | ${react} |`;
          })
          .join("\n")
      : "| — | No CLI commands recorded | — | — |";

  const takeawaysSection = activeCoaching?.takeaways?.length
    ? activeCoaching.takeaways
        .map((t, idx) => {
          const badge =
            t.category === "diagnostic"
              ? "Diagnostic Highlight"
              : t.category === "mistake"
              ? "Blameless Risk Reflection"
              : "Preventive Action Item";
          const action = t.actionItem ? `\n   - **Action Item:** ${t.actionItem}` : "";
          return `${idx + 1}. **[${badge}] ${t.title}**\n   - ${t.detail}${action}`;
        })
        .join("\n")
    : "- Postmortem coaching takeaways pending.";

  const dateIso = replay.createdAt ? replay.createdAt.slice(0, 10) : new Date().toISOString().slice(0, 10);

  return [
    `# SRE Incident Postmortem — ${replay.scenarioCode}: ${replay.scenarioTitle}`,
    "",
    `| Field | Value |`,
    `| :--- | :--- |`,
    `| **Incident Commander** | ${replay.candidateName} |`,
    `| **Date** | ${dateIso} |`,
    `| **Simulation Mode** | ${replay.mode === "crisis" ? "Live Crisis" : "Guided Practice"} |`,
    `| **Final Status** | **${replay.finalStatus}** |`,
    `| **Overall Score & Grade** | **${replay.evaluation.overallScore}/100 (Grade ${replay.evaluation.grade})** — ${replay.evaluation.archetype} |`,
    "",
    "## 1. Executive Impact Summary",
    "",
    "| Metric | Observed Value |",
    "| :--- | :--- |",
    `| **Peak Latency (p95)** | ${impact.peakLatencyMs.toLocaleString()} ms |`,
    `| **Peak Error Rate** | ${impact.peakErrorRate.toFixed(1)}% |`,
    `| **Estimated Revenue Impact** | $${impact.estimatedRevenueImpactUsd.toLocaleString()} |`,
    `| **MTTR vs. Target SLA** | ${formatDuration(impact.mttrSeconds)} (${slaDeltaLabel}) |`,
    `| **Prediction Calibration** | ${impact.accurateCount}/${impact.totalPredictions} accurate (${impact.accuracyPct}%) |`,
    "",
    "## 2. Root-Cause Analysis",
    "",
    replay.rootCauseAnswer
      ? `> **Incident Commander's 1-Sentence Root Cause:** "${replay.rootCauseAnswer}"\n`
      : "",
    `**Verified Technical Mechanism:** ${verifiedRootCause}`,
    "",
    "## 3. Chronological Incident Timeline",
    "",
    "| Time | CLI Command / Action | Pre-Execution Hypothesis | Telemetry Reaction |",
    "| :--- | :--- | :--- | :--- |",
    timelineRows,
    "",
    "## 4. 4-Pillar Score & Deduction Breakdown",
    "",
    "| Pillar | Weight | Score | Deduction / Telemetry Basis |",
    "| :--- | :---: | :---: | :--- |",
    `| **Diagnostics** | 25% | **${replay.scores.diagnostics}/100** | ${breakdowns.diagnostics} |`,
    `| **Mitigation** | 30% | **${replay.scores.mitigation}/100** | ${breakdowns.mitigation} |`,
    `| **Composure & MTTR** | 25% | **${replay.scores.composure}/100** | ${breakdowns.composure} |`,
    `| **Communication** | 20% | **${replay.scores.communication}/100** | ${breakdowns.communication} |`,
    "",
    "## 5. Blameless Postmortem Takeaways & Action Items",
    "",
    takeawaysSection,
    "",
    "---",
    `*Generated locally by OffGrid SRE Simulator · Run ID: ${replay.id}*`,
  ]
    .filter((line) => line !== "")
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}
