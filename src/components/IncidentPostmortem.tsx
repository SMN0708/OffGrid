"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  DollarSign,
  Download,
  FileText,
  Gauge,
  Loader2,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wrench,
  XCircle,
} from "lucide-react";
import type { PostmortemCoaching, ReplayPayload } from "@/lib/replay";
import {
  buildPostmortemMarkdown,
  deriveBreakdowns,
  deriveImpactSummary,
  deriveTimeline,
  deriveTrajectoryNodes,
  formatDuration,
} from "@/lib/postmortem";
import TrajectoryNodeGraph from "@/components/TrajectoryNodeGraph";
import { ROOT_CAUSES } from "@/data/realWorld";

interface IncidentPostmortemProps {
  replay: ReplayPayload;
}

export default function IncidentPostmortem({ replay }: IncidentPostmortemProps) {
  const [coaching, setCoaching] = useState<PostmortemCoaching | null>(
    replay.postmortemCoaching ?? null
  );
  const [loadingCoaching, setLoadingCoaching] = useState(false);
  const [copiedToast, setCopiedToast] = useState(false);
  const [downloadedToast, setDownloadedToast] = useState(false);

  const impact = useMemo(() => deriveImpactSummary(replay), [replay]);
  const timeline = useMemo(() => deriveTimeline(replay), [replay]);
  const trajectoryNodes = useMemo(() => deriveTrajectoryNodes(replay), [replay]);
  const breakdowns = useMemo(() => deriveBreakdowns(replay), [replay]);

  const verifiedRootCause =
    ROOT_CAUSES[replay.scenarioCode] ?? replay.evaluation.executiveSummary;

  const fetchCoaching = async () => {
    setLoadingCoaching(true);
    try {
      const res = await fetch("/api/postmortem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenarioId: replay.scenarioId,
          scenarioCode: replay.scenarioCode,
          scenarioTitle: replay.scenarioTitle,
          mode: replay.mode,
          candidateName: replay.candidateName,
          finalStatus: replay.finalStatus,
          telemetry: replay.telemetry ?? {
            elapsedSeconds: impact.mttrSeconds,
            targetSlaSeconds: impact.targetSlaSeconds,
            wrongPredictionsCount: impact.totalPredictions - impact.accurateCount,
            diagnosticWrongPredictions: 0,
            mitigationWrongPredictions: 0,
            destructiveActionsCount: 0,
            invalidCommandsCount: 0,
            usedBeginnerMcq: false,
            usedHintsCount: 0,
            mentalModelAttempts: 1,
            peakErrorRate: impact.peakErrorRate,
            peakLatencyMs: impact.peakLatencyMs,
            estimatedRevenueImpactUsd: impact.estimatedRevenueImpactUsd,
            finalStatus: replay.finalStatus,
          },
          timeline,
          rootCauseAnswer: replay.rootCauseAnswer,
          breakdowns,
          scores: {
            overall: replay.evaluation.overallScore,
            diagnostics: replay.scores.diagnostics,
            mitigation: replay.scores.mitigation,
            composure: replay.scores.composure,
            communication: replay.scores.communication,
            grade: replay.evaluation.grade,
          },
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as PostmortemCoaching;
        setCoaching(data);
      }
    } catch {
      // keep existing or fallback
    } finally {
      setLoadingCoaching(false);
    }
  };

  useEffect(() => {
    if (replay.postmortemCoaching) {
      setCoaching(replay.postmortemCoaching);
      return;
    }
    void fetchCoaching();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay.id]);

  const markdownContent = useMemo(
    () => buildPostmortemMarkdown(replay, coaching),
    [replay, coaching]
  );

  const handleDownloadMd = () => {
    try {
      const blob = new Blob([markdownContent], {
        type: "text/markdown;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${replay.scenarioId}-postmortem.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setDownloadedToast(true);
      setTimeout(() => setDownloadedToast(false), 2400);
    } catch {
      // ignore download errors
    }
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(markdownContent);
      setCopiedToast(true);
      setTimeout(() => setCopiedToast(false), 2400);
    } catch {
      // ignore clipboard errors
    }
  };

  const handlePrintPdf = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  const pillarRows = [
    {
      name: "Diagnostics",
      weight: "25%",
      score: replay.scores.diagnostics,
      basis: breakdowns.diagnostics,
      barColor: "bg-[#3898EC]",
    },
    {
      name: "Mitigation",
      weight: "30%",
      score: replay.scores.mitigation,
      basis: breakdowns.mitigation,
      barColor: "bg-[#1F6E58]",
    },
    {
      name: "Composure & MTTR",
      weight: "25%",
      score: replay.scores.composure,
      basis: breakdowns.composure,
      barColor: "bg-[#FF5A36]",
    },
    {
      name: "Communication",
      weight: "20%",
      score: replay.scores.communication,
      basis: breakdowns.communication,
      barColor: "bg-[#24112B]",
    },
  ];

  const slaDeltaText =
    impact.slaDeltaSeconds > 0
      ? `+${impact.slaDeltaSeconds}s over ${impact.targetSlaSeconds}s SLA`
      : `${Math.abs(impact.slaDeltaSeconds)}s under ${impact.targetSlaSeconds}s SLA`;

  return (
    <section
      id="incident-postmortem"
      className="postmortem-sheet rounded-3xl bg-white shadow-[0_6px_24px_-12px_rgba(36,17,43,0.18)] p-6 sm:p-8 space-y-7 relative"
    >
      {/* Floating Copied / Downloaded Toast */}
      {(copiedToast || downloadedToast) && (
        <div
          role="status"
          className="print:hidden fixed bottom-6 right-6 z-50 inline-flex items-center gap-2 rounded-full bg-[#24112B] text-white px-4 py-2.5 text-xs font-bold shadow-lg"
        >
          <Check className="h-4 w-4 text-emerald-400" />
          <span>
            {copiedToast
              ? "Copied! Postmortem Markdown ready to paste."
              : `Downloaded ${replay.scenarioId}-postmortem.md`}
          </span>
        </div>
      )}

      {/* Header + 3 Clean Client-Side Export Actions */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-[#24112B]/10 pb-5">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#24112B] text-white px-3 py-0.5 font-mono text-[11px] font-bold">
              <FileText className="h-3 w-3" />
              SRE POSTMORTEM
            </span>
            <span className="rounded-full bg-[#F3EEFF] px-2.5 py-0.5 font-mono text-xs font-bold text-[#1E6DB3]">
              {replay.scenarioCode}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase ${
                replay.finalStatus === "RESOLVED"
                  ? "bg-[#1F6E58]/12 text-[#1F6E58]"
                  : replay.finalStatus === "DEGRADED"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-[#FF5A36]/15 text-[#C2381B]"
              }`}
            >
              {replay.finalStatus}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-[#24112B] mt-2">
            {replay.scenarioTitle}
          </h2>
          <p className="text-xs text-[#24112B]/65 mt-1">
            Incident Commander: <strong className="text-[#24112B]">{replay.candidateName}</strong> ·{" "}
            {replay.mode === "crisis" ? "Live Crisis" : "Guided Practice"} ·{" "}
            Score: <strong className="text-[#24112B]">{replay.evaluation.overallScore}/100 (Grade {replay.evaluation.grade})</strong> ·{" "}
            Date: {(replay.createdAt || new Date().toISOString()).slice(0, 10)}
          </p>
        </div>

        <div className="print:hidden flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadMd}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#24112B] px-4 py-2 text-xs font-bold text-white hover:bg-[#3a1c45] transition"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download .md</span>
          </button>

          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#F3EEFF] border border-[#24112B]/15 px-4 py-2 text-xs font-bold text-[#24112B] hover:bg-[#E8DFFF] transition"
          >
            {copiedToast ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#1F6E58]" />
                <span className="text-[#1F6E58]">Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Markdown</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#24112B]/20 px-4 py-2 text-xs font-bold text-[#24112B] hover:bg-[#F6F5F9] transition"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>

      {/* 1. Executive Impact Summary */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#24112B]/80">
            1. Executive Impact Summary
          </h3>
          <span className="font-mono text-[11px] text-[#24112B]/60">
            Prediction Accuracy: {impact.accurateCount}/{impact.totalPredictions} ({impact.accuracyPct}%)
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-[#24112B]/10 bg-[#F6F5F9] p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-[#24112B]/60">
              <Gauge className="h-3.5 w-3.5 text-[#1E6DB3]" />
              Peak Latency (p95)
            </div>
            <div className="mt-1.5 font-mono text-2xl font-extrabold text-[#24112B]">
              {impact.peakLatencyMs.toLocaleString()}
              <span className="text-xs font-semibold text-[#24112B]/60 ml-1">ms</span>
            </div>
            <p className="text-[11px] text-[#24112B]/55 mt-1">
              Final p99: {replay.finalMetrics.p99LatencyMs}ms
            </p>
          </div>

          <div className="rounded-2xl border border-[#24112B]/10 bg-[#F6F5F9] p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-[#24112B]/60">
              <Activity className="h-3.5 w-3.5 text-[#FF5A36]" />
              Peak Error Rate
            </div>
            <div
              className={`mt-1.5 font-mono text-2xl font-extrabold ${
                impact.peakErrorRate > 50
                  ? "text-[#C2381B]"
                  : impact.peakErrorRate > 15
                  ? "text-amber-700"
                  : "text-[#1F6E58]"
              }`}
            >
              {impact.peakErrorRate.toFixed(1)}%
            </div>
            <p className="text-[11px] text-[#24112B]/55 mt-1">
              Final error rate: {replay.finalMetrics.errorRate}%
            </p>
          </div>

          <div className="rounded-2xl border border-[#24112B]/10 bg-[#F6F5F9] p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-[#24112B]/60">
              <DollarSign className="h-3.5 w-3.5 text-amber-600" />
              Est. Revenue Impact
            </div>
            <div className="mt-1.5 font-mono text-2xl font-extrabold text-[#24112B]">
              ${impact.estimatedRevenueImpactUsd.toLocaleString()}
            </div>
            <p className="text-[11px] text-[#24112B]/55 mt-1">
              Accumulated during active outage
            </p>
          </div>

          <div className="rounded-2xl border border-[#24112B]/10 bg-[#F6F5F9] p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-[#24112B]/60">
              <Clock className="h-3.5 w-3.5 text-[#1F6E58]" />
              MTTR vs. Target SLA
            </div>
            <div className="mt-1.5 font-mono text-2xl font-extrabold text-[#24112B]">
              {formatDuration(impact.mttrSeconds)}
            </div>
            <p
              className={`text-[11px] font-mono font-bold mt-1 ${
                impact.withinSla ? "text-[#1F6E58]" : "text-[#C2381B]"
              }`}
            >
              {slaDeltaText}
            </p>
          </div>
        </div>
      </div>

      {/* 2. Root-Cause Analysis */}
      <div className="rounded-2xl border border-[#24112B]/10 bg-[#F3EEFF]/50 p-4 sm:p-5 space-y-2.5">
        <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#24112B]/80">
          2. Root-Cause Summary
        </h3>
        {replay.rootCauseAnswer && (
          <div className="rounded-xl bg-white border border-[#24112B]/10 px-4 py-3 text-xs text-[#24112B]/85">
            <span className="font-mono text-[10px] font-bold uppercase text-[#1E6DB3] block mb-1">
              Your 1-Sentence Mental Model
            </span>
            <p className="italic">&ldquo;{replay.rootCauseAnswer}&rdquo;</p>
          </div>
        )}
        <p className="text-xs sm:text-sm leading-relaxed text-[#24112B]/85">
          <strong className="text-[#24112B]">Verified Mechanism: </strong>
          {verifiedRootCause}
        </p>
      </div>

      {/* 3. Chronological Incident Timeline & Multi-Step Causal Trajectory Graph */}
      <div className="space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#24112B]/80">
            3. Chronological Incident Timeline &amp; Causal Trajectory
          </h3>
          <span className="font-mono text-[11px] text-[#24112B]/60">
            {timeline.length} executed command{timeline.length === 1 ? "" : "s"} / action{timeline.length === 1 ? "" : "s"}
          </span>
        </div>

        <TrajectoryNodeGraph nodes={trajectoryNodes} variant="postmortem" />

        <div className="overflow-x-auto rounded-2xl border border-[#24112B]/10">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F6F5F9] border-b border-[#24112B]/10 font-mono text-[10px] uppercase text-[#24112B]/65">
                <th className="py-2.5 px-3 whitespace-nowrap">Time</th>
                <th className="py-2.5 px-3">CLI Command / Action</th>
                <th className="py-2.5 px-3">Pre-Execution Hypothesis</th>
                <th className="py-2.5 px-3">Telemetry Reaction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#24112B]/8">
              {timeline.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-4 px-3 text-center text-[#24112B]/55">
                    No CLI commands recorded in this session.
                  </td>
                </tr>
              ) : (
                timeline.map((ev) => (
                  <tr
                    key={`${ev.step}-${ev.elapsedSec}-${ev.command.slice(0, 12)}`}
                    className="align-top hover:bg-[#F3EEFF]/35 transition-colors"
                  >
                    <td className="py-3 px-3 font-mono text-[11px] font-semibold text-[#24112B]/70 whitespace-nowrap">
                      T+{ev.elapsedSec}s
                    </td>
                    <td className="py-3 px-3">
                      <code className="inline-block rounded-lg bg-[#18181B] text-emerald-300 px-2.5 py-1 font-mono text-[11px] break-all">
                        $ {ev.command}
                      </code>
                    </td>
                    <td className="py-3 px-3 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {ev.predictionMatched ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#1F6E58]/12 text-[#1F6E58] px-2 py-0.5 font-mono text-[10px] font-bold">
                            <CheckCircle2 className="h-3 w-3" />
                            Accurate
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FF5A36]/15 text-[#C2381B] px-2 py-0.5 font-mono text-[10px] font-bold">
                            <XCircle className="h-3 w-3" />
                            Missed
                          </span>
                        )}
                        <span className="text-[#24112B]/85 font-medium">
                          {ev.hypothesis}
                        </span>
                      </div>
                      {!ev.predictionMatched && ev.actualOutcome && (
                        <div className="text-[11px] text-[#24112B]/60">
                          Actual: {ev.actualOutcome}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 space-y-1">
                      <div className="flex items-center gap-2 font-mono text-[11px] font-bold">
                        <span
                          className={
                            ev.errorRateAfter > 20
                              ? "text-[#C2381B]"
                              : ev.errorRateAfter > 3
                              ? "text-amber-700"
                              : "text-[#1F6E58]"
                          }
                        >
                          Err {ev.errorRateAfter.toFixed(1)}%
                        </span>
                        <span className="text-[#24112B]/30">·</span>
                        <span className="text-[#24112B]/80">
                          p95 {ev.p95LatencyAfter}ms
                        </span>
                      </div>
                      <p className="text-[11px] text-[#24112B]/65 leading-snug">
                        {ev.summary}
                      </p>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. 4-Pillar Score & Deduction Breakdown */}
      <div className="space-y-3">
        <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#24112B]/80">
          4. 4-Pillar Score & Deduction Breakdown
        </h3>
        <div className="grid sm:grid-cols-2 gap-3">
          {pillarRows.map((p) => (
            <div
              key={p.name}
              className="rounded-2xl border border-[#24112B]/10 bg-[#F6F5F9] p-4 space-y-2"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#24112B]">
                  {p.name}{" "}
                  <span className="font-normal text-[#24112B]/55">({p.weight})</span>
                </span>
                <span className="font-mono font-extrabold text-[#24112B]">
                  {p.score}/100
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white overflow-hidden">
                <div
                  className={`h-full rounded-full ${p.barColor}`}
                  style={{ width: `${p.score}%` }}
                />
              </div>
              <p className="text-[11px] text-[#24112B]/70 leading-snug">
                {p.basis}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* 5. AI Blameless Postmortem Takeaways (/api/postmortem) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#1E6DB3]" />
            <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#24112B]/80">
              5. Blameless Postmortem Coaching Takeaways
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {coaching && (
              <span className="font-mono text-[10px] uppercase rounded-full bg-[#F3EEFF] px-2.5 py-0.5 text-[#1E6DB3] font-bold">
                {coaching.source === "gemini" ? "Gemini SRE Coach" : "Telemetry SRE Coach"}
              </span>
            )}
            <button
              type="button"
              onClick={fetchCoaching}
              disabled={loadingCoaching}
              className="print:hidden inline-flex items-center gap-1 rounded-full border border-[#24112B]/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#24112B]/75 hover:text-[#24112B] transition disabled:opacity-50"
            >
              {loadingCoaching ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {loadingCoaching && !coaching ? (
          <div className="rounded-2xl border border-[#24112B]/10 bg-[#F6F5F9] p-5 flex items-center gap-3 text-xs text-[#24112B]/70">
            <Loader2 className="h-4 w-4 animate-spin text-[#1E6DB3]" />
            <span>Synthesizing blameless SRE takeaways from your telemetry & CLI trace...</span>
          </div>
        ) : (
          <div className="grid md:grid-cols-3 gap-3.5">
            {(coaching?.takeaways ?? []).map((item, idx) => {
              const isDiag = item.category === "diagnostic";
              const isMistake = item.category === "mistake";
              const cardBg = isDiag
                ? "bg-[#1F6E58]/8 border-[#1F6E58]/20"
                : isMistake
                ? "bg-amber-50 border-amber-300/60"
                : "bg-[#F3EEFF]/70 border-[#24112B]/15";
              const badgeColor = isDiag
                ? "text-[#1F6E58]"
                : isMistake
                ? "text-amber-800"
                : "text-[#1E6DB3]";
              const badgeLabel = isDiag
                ? "What Went Well"
                : isMistake
                ? "Blameless Risk Reflection"
                : "Preventive Action Item";
              const Icon = isDiag
                ? ShieldCheck
                : isMistake
                ? AlertTriangle
                : Wrench;

              return (
                <div
                  key={`${item.category}-${idx}`}
                  className={`rounded-2xl border p-4 flex flex-col gap-2 ${cardBg}`}
                >
                  <div
                    className={`inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase ${badgeColor}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{badgeLabel}</span>
                  </div>
                  <h4 className="text-sm font-extrabold text-[#24112B] leading-snug">
                    {item.title}
                  </h4>
                  <p className="text-xs leading-relaxed text-[#24112B]/80">
                    {item.detail}
                  </p>
                  {item.actionItem && (
                    <div className="mt-auto pt-2 border-t border-[#24112B]/10">
                      <span className="font-mono text-[10px] font-bold uppercase text-[#24112B]/55 block">
                        Follow-up Ticket
                      </span>
                      <span className="text-xs font-bold text-[#24112B]">
                        {item.actionItem}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
