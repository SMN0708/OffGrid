"use client";

import type {
  NodeHealthStatus,
  PredictionEngineState,
  TopologyNodeKey,
} from "@/lib/predictionEngine";
import {
  getNodeTelemetryCard,
  type BlastImpact,
  type BlastTone,
} from "@/lib/blastRadius";

const NODE_ORDER: TopologyNodeKey[] = ["users", "edge", "pods", "cache", "db"];

interface ArchitectureCanvasProps {
  state: PredictionEngineState;
  highlightedNode?: TopologyNodeKey | null;
  blastPreview?: Partial<Record<TopologyNodeKey, BlastImpact>>;
  onNodeClick?: (node: TopologyNodeKey) => void;
}

const CARD_RING: Record<NodeHealthStatus, string> = {
  healthy: "border-[#1F6E58]/30 bg-white hover:border-[#1F6E58]/70",
  degraded: "border-amber-400/60 bg-amber-50/40 hover:border-amber-500",
  critical: "border-[#FF5A36]/60 bg-[#FF5A36]/6 hover:border-[#FF5A36]",
};

const BAR_FILL: Record<NodeHealthStatus, string> = {
  healthy: "bg-[#1F6E58]",
  degraded: "bg-amber-500",
  critical: "bg-[#FF5A36]",
};

const STATUS_DOT: Record<NodeHealthStatus, string> = {
  healthy: "bg-[#1F6E58]",
  degraded: "bg-amber-500",
  critical: "bg-[#FF5A36] animate-pulse",
};

const BLAST_BADGE_STYLE: Record<BlastTone, string> = {
  positive: "bg-[#1F6E58] text-white shadow-sm",
  danger: "bg-[#E11D48] text-white shadow-sm animate-pulse",
  warn: "bg-amber-500 text-white shadow-sm",
  info: "bg-[#3898EC] text-white shadow-sm",
  neutral: "bg-slate-600 text-white shadow-sm",
};

const BLAST_RING_STYLE: Record<BlastTone, string> = {
  positive: "ring-2 ring-[#1F6E58] border-[#1F6E58]",
  danger: "ring-2 ring-[#E11D48] border-[#E11D48] bg-rose-50/70",
  warn: "ring-2 ring-amber-500 border-amber-500",
  info: "ring-2 ring-[#3898EC] border-[#3898EC]",
  neutral: "ring-2 ring-slate-400 border-slate-500",
};

function AnimatedFlowEdge({
  targetStatus,
  blastTone,
}: {
  targetStatus: NodeHealthStatus;
  blastTone?: BlastTone;
}) {
  const isDanger = blastTone === "danger" || targetStatus === "critical";
  const isPositive = blastTone === "positive";
  const isWarn = !isDanger && !isPositive && targetStatus === "degraded";

  const strokeColor = isPositive
    ? "#1F6E58"
    : isDanger
    ? "#E11D48"
    : isWarn
    ? "#D97706"
    : "#1F6E58";

  const congested = (isDanger || isWarn) && !isPositive;

  return (
    <div className="shrink-0 w-5 sm:w-6 flex items-center justify-center self-center mt-2">
      <svg
        viewBox="0 0 28 22"
        className="w-full h-5 overflow-visible"
        aria-hidden="true"
      >
        {/* Base connector track */}
        <line
          x1="0"
          y1="11"
          x2="22"
          y2="11"
          stroke={strokeColor}
          strokeOpacity={congested ? 0.35 : 0.28}
          strokeWidth={congested ? 2.4 : 1.8}
          strokeLinecap="round"
        />

        {/* Animated dashed flow line */}
        <line
          x1="0"
          y1="11"
          x2="22"
          y2="11"
          stroke={strokeColor}
          strokeWidth={congested ? 2.2 : 1.6}
          strokeDasharray={congested ? "3 3" : "4 4"}
          strokeLinecap="round"
        >
          <animate
            attributeName="stroke-dashoffset"
            from="16"
            to="0"
            dur={congested ? "1.6s" : "0.75s"}
            repeatCount="indefinite"
          />
        </line>

        {/* Arrowhead */}
        <path d="M20 7.5L26.5 11L20 14.5V7.5Z" fill={strokeColor} />

        {/* Packet dots: smooth flowing when healthy, queued/banking up when congested */}
        {congested ? (
          <>
            <circle cx="15" cy="11" r="2.2" fill={strokeColor}>
              <animate
                attributeName="cx"
                values="12;16;12"
                dur="0.9s"
                repeatCount="indefinite"
              />
            </circle>
            <circle cx="9.5" cy="11" r="1.9" fill={strokeColor} fillOpacity="0.8">
              <animate
                attributeName="cx"
                values="6;10.5;6"
                dur="1.1s"
                repeatCount="indefinite"
              />
            </circle>
            <circle cx="4.5" cy="11" r="1.6" fill={strokeColor} fillOpacity="0.55">
              <animate
                attributeName="cx"
                values="2;5.5;2"
                dur="1.3s"
                repeatCount="indefinite"
              />
            </circle>
          </>
        ) : (
          <>
            <circle cx="0" cy="11" r="2" fill={strokeColor}>
              <animate
                attributeName="cx"
                from="1"
                to="20"
                dur="1.05s"
                repeatCount="indefinite"
              />
              <animate
                attributeName="opacity"
                values="0;1;1;0"
                dur="1.05s"
                repeatCount="indefinite"
              />
            </circle>
            <circle cx="0" cy="11" r="1.7" fill={strokeColor}>
              <animate
                attributeName="cx"
                from="1"
                to="20"
                begin="0.52s"
                dur="1.05s"
                repeatCount="indefinite"
              />
              <animate
                attributeName="opacity"
                values="0;1;1;0"
                begin="0.52s"
                dur="1.05s"
                repeatCount="indefinite"
              />
            </circle>
          </>
        )}
      </svg>
    </div>
  );
}

export default function ArchitectureCanvas({
  state,
  highlightedNode,
  blastPreview,
  onNodeClick,
}: ArchitectureCanvasProps) {
  const hasPreview = Boolean(
    blastPreview && Object.keys(blastPreview).length > 0
  );

  return (
    <div className="shrink-0">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#24112B]/55">
          {hasPreview ? "Blast-Radius Preview" : "Click a node to inspect code"}
        </span>
        {highlightedNode && (
          <span className="rounded-full bg-[#3898EC]/15 px-2 py-0.5 font-mono text-[9px] font-bold text-[#1E6DB3]">
            Log focus: {highlightedNode.toUpperCase()}
          </span>
        )}
      </div>

      {/* Horizontal 5-node request flow canvas */}
      <div className="flex items-stretch overflow-x-auto pt-4 pb-1">
        {NODE_ORDER.map((key, idx) => {
          const status = state.nodeHealth[key];
          const info = getNodeTelemetryCard(key, state);
          const impact = blastPreview?.[key];
          const isLogFocused = highlightedNode === key;
          const isBottleneck = state.bottleneckNode === key && status !== "healthy";

          const ringClass = impact
            ? BLAST_RING_STYLE[impact.tone]
            : isLogFocused
            ? "ring-2 ring-[#3898EC] border-[#3898EC] bg-[#3898EC]/8 shadow-[0_0_0_3px_rgba(56,152,236,0.2)]"
            : CARD_RING[status];

          return (
            <div key={key} className="flex items-center flex-1 min-w-0">
              <div className="relative flex-1 min-w-[66px]">
                {/* Floating Command Blast-Radius Preview Badge */}
                {impact && (
                  <span
                    className={`pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 z-10 whitespace-nowrap rounded-full px-1.5 py-0.5 font-mono text-[8.5px] font-extrabold leading-none ${BLAST_BADGE_STYLE[impact.tone]}`}
                  >
                    {impact.label}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => onNodeClick?.(key)}
                  title={`Click to inspect ${info.fileHint} in terminal`}
                  className={`w-full text-left rounded-xl border px-1.5 py-1.5 transition-all cursor-pointer flex flex-col gap-1 ${ringClass}`}
                >
                  {/* Node header + status dot */}
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-extrabold text-[#24112B] truncate">
                      {info.title}
                    </span>
                    <span
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${STATUS_DOT[status]}`}
                    />
                  </div>

                  {/* Mini load/pool progress bar */}
                  <div className="h-1 w-full rounded-full bg-[#24112B]/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        impact?.tone === "positive"
                          ? "bg-[#1F6E58]"
                          : impact?.tone === "danger"
                          ? "bg-[#E11D48]"
                          : BAR_FILL[status]
                      }`}
                      style={{ width: `${Math.min(100, Math.max(8, info.loadPct))}%` }}
                    />
                  </div>

                  {/* Live primary + secondary telemetry */}
                  <div className="font-mono leading-tight">
                    <div
                      className={`text-[9.5px] font-extrabold truncate ${
                        isBottleneck ? "text-[#C2381B]" : "text-[#24112B]"
                      }`}
                    >
                      {info.metric}
                    </div>
                    <div className="text-[8.5px] text-[#24112B]/55 truncate">
                      {info.subMetric}
                    </div>
                  </div>
                </button>
              </div>

              {idx < NODE_ORDER.length - 1 && (
                <AnimatedFlowEdge
                  targetStatus={state.nodeHealth[NODE_ORDER[idx + 1]]}
                  blastTone={blastPreview?.[NODE_ORDER[idx + 1]]?.tone}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
