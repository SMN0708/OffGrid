"use client";

import type {
  NodeHealthStatus,
  PredictionEngineState,
  TopologyNodeKey,
} from "@/lib/predictionEngine";

const NODES: { key: TopologyNodeKey; label: string }[] = [
  { key: "users", label: "Users" },
  { key: "edge", label: "Edge" },
  { key: "pods", label: "Pods" },
  { key: "cache", label: "Cache" },
  { key: "db", label: "DB" },
];

const STATUS_STYLE: Record<NodeHealthStatus, string> = {
  healthy: "bg-[#1F6E58]/12 text-[#1F6E58] border-[#1F6E58]/25",
  degraded: "bg-amber-100 text-amber-800 border-amber-300/60",
  critical: "bg-[#FF5A36]/15 text-[#C2381B] border-[#FF5A36]/35",
};

const DOT_STYLE: Record<NodeHealthStatus, string> = {
  healthy: "bg-[#1F6E58]",
  degraded: "bg-amber-500",
  critical: "bg-[#FF5A36] animate-pulse",
};

interface TelemetryCurveProps {
  state: PredictionEngineState;
  lastSummary: string | null;
  lastPlainSummary?: string | null;
  plainEnglish?: boolean;
  className?: string;
}

export default function TelemetryCurve({
  state,
  lastSummary,
  lastPlainSummary,
  plainEnglish = false,
  className = "",
}: TelemetryCurveProps) {
  const history = state.telemetryHistory;
  const width = 320;
  const height = 104;
  const padX = 14;
  const padY = 12;

  const maxLatency = Math.max(
    1200,
    ...history.flatMap((pt) => [pt.actualLatencyMs, pt.predictedLatencyMs])
  );

  const toX = (idx: number) => {
    if (history.length <= 1) return padX;
    return padX + (idx / (history.length - 1)) * (width - padX * 2);
  };

  const toY = (ms: number) => {
    const ratio = Math.min(1, Math.max(0, ms / maxLatency));
    return height - padY - ratio * (height - padY * 2);
  };

  const actualPath = history
    .map(
      (pt, i) =>
        `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(pt.actualLatencyMs).toFixed(1)}`
    )
    .join(" ");

  const predictedPath = history
    .map(
      (pt, i) =>
        `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(pt.predictedLatencyMs).toFixed(1)}`
    )
    .join(" ");

  const latest = history[history.length - 1];

  return (
    <div
      className={`rounded-3xl bg-white shadow-[0_6px_24px_-12px_rgba(36,17,43,0.18)] p-4 flex flex-col gap-2.5 overflow-hidden ${className}`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap shrink-0">
        <h2 className="text-sm font-extrabold">Live Topology &amp; Telemetry Curve</h2>
        <span className="rounded-full bg-[#F3EEFF] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#24112B]">
          Calibration: {state.calibrationPoints} pts
          {state.calibrationAttempts > 0 && (
            <span className="text-[#1F6E58] ml-1">
              ({state.calibrationHits}/{state.calibrationAttempts})
            </span>
          )}
        </span>
      </div>

      {/* 5-node topology strip */}
      <div className="flex items-center gap-1 flex-wrap shrink-0">
        {NODES.map((node, idx) => {
          const st = state.nodeHealth[node.key];
          const isBottleneck = state.bottleneckNode === node.key && st !== "healthy";
          return (
            <div key={node.key} className="flex items-center gap-1">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_STYLE[st]} ${
                  isBottleneck ? "ring-1 ring-[#FF5A36]/50" : ""
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${DOT_STYLE[st]}`} />
                {node.label}
              </span>
              {idx < NODES.length - 1 && (
                <span className="text-[10px] text-[#24112B]/30">→</span>
              )}
            </div>
          );
        })}
      </div>

      {/* Multi-point Predicted vs Actual SVG curve */}
      <div className="flex-1 min-h-0 flex flex-col justify-between rounded-2xl bg-[#F6F5F9] p-2.5">
        <div className="flex items-center justify-between text-[10px] font-mono text-[#24112B]/65 mb-1">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-0.5 w-3 bg-[#24112B]" /> Actual p95 ({state.p95Latency}ms)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-0.5 w-3 border-t-2 border-dashed border-[#3898EC]" /> Predicted
            </span>
          </div>
          <span>
            {history.length} ticks · {state.errorRate.toFixed(1)}% err
          </span>
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full flex-1 min-h-[84px] overflow-visible"
          role="img"
          aria-label="Predicted vs actual p95 latency curve"
        >
          <line
            x1={padX}
            y1={height - padY}
            x2={width - padX}
            y2={height - padY}
            stroke="#24112B"
            strokeOpacity="0.08"
          />
          <line
            x1={padX}
            y1={height / 2}
            x2={width - padX}
            y2={height / 2}
            stroke="#24112B"
            strokeOpacity="0.06"
            strokeDasharray="3 3"
          />

          {history.length > 1 && (
            <>
              <path
                d={predictedPath}
                fill="none"
                stroke="#3898EC"
                strokeWidth="2"
                strokeDasharray="4 3"
              />
              <path
                d={actualPath}
                fill="none"
                stroke={state.errorRate > 15 ? "#FF5A36" : "#1F6E58"}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {history.map((pt, i) => (
            <g key={`${pt.step}-${i}`}>
              <circle
                cx={toX(i)}
                cy={toY(pt.predictedLatencyMs)}
                r="2.5"
                fill="#3898EC"
              />
              <circle
                cx={toX(i)}
                cy={toY(pt.actualLatencyMs)}
                r="3.2"
                fill={pt.actualErrorRate > 15 ? "#FF5A36" : "#1F6E58"}
              />
            </g>
          ))}
        </svg>

        {lastSummary && latest && latest.step > 0 ? (
          <p
            className={`mt-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] leading-4 font-medium ${
              latest.matched
                ? "bg-[#1F6E58]/10 text-[#1F6E58] border-[#1F6E58]/25"
                : "bg-[#FF5A36]/10 text-[#9A2C16] border-[#FF5A36]/30"
            }`}
          >
            {latest.matched ? (
              <>
                <strong className="font-mono font-bold">+15 Calibration pts</strong>
                {" — "}
                {plainEnglish && lastPlainSummary ? lastPlainSummary : lastSummary}
              </>
            ) : (
              <>
                <strong className="font-mono font-bold">+0 Calibration pts</strong>
                {" — Missed prediction: you expected "}
                <strong>
                  &ldquo;
                  {plainEnglish
                    ? latest.predictedPlainLabel || latest.predictedLabel || "your guess"
                    : latest.predictedLabel || "your guess"}
                  &rdquo;
                </strong>
                {", actual was "}
                <strong>
                  &ldquo;
                  {plainEnglish
                    ? latest.actualOutcomePlainLabel ||
                      latest.actualOutcomeLabel ||
                      lastPlainSummary ||
                      lastSummary
                    : latest.actualOutcomeLabel || lastSummary}
                  &rdquo;
                </strong>
                .
              </>
            )}
          </p>
        ) : lastSummary ? (
          <p className="mt-1.5 rounded-xl bg-[#F3EEFF] px-2.5 py-1.5 text-[11px] leading-4 font-medium text-[#24112B]/80">
            {plainEnglish && lastPlainSummary ? lastPlainSummary : lastSummary}
          </p>
        ) : (
          <p className="mt-1 text-[11px] leading-4 text-[#24112B]/55">
            Run a terminal command or apply a patch to plot your Predicted vs. Actual curve.
          </p>
        )}
      </div>
    </div>
  );
}
