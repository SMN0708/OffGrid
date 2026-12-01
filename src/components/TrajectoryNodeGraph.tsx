"use client";

import { useEffect, useRef } from "react";
import type { StateDeltaType, TrajectoryNode } from "@/lib/trajectory";

interface TrajectoryNodeGraphProps {
  nodes: TrajectoryNode[];
  variant?: "terminal" | "postmortem";
  className?: string;
}

function formatP95Delta(node: TrajectoryNode): string {
  const delta = Math.round(node.p95Ms - node.prevP95Ms);
  if (Math.abs(delta) < 15) return `±${Math.abs(delta)}ms`;
  return delta < 0 ? `${delta.toLocaleString()}ms` : `+${delta.toLocaleString()}ms`;
}

function getEdgeColor(type: StateDeltaType, isDark: boolean): string {
  if (type === "recovery") return isDark ? "#34D399" : "#059669"; // emerald
  if (type === "cascade") return isDark ? "#FB7185" : "#E11D48"; // rose
  return isDark ? "#94A3B8" : "#64748B"; // slate
}

function DirectionalArrow({
  deltaType,
  isDark,
}: {
  deltaType: StateDeltaType;
  isDark: boolean;
}) {
  const color = getEdgeColor(deltaType, isDark);
  return (
    <div
      className="shrink-0 flex items-center justify-center px-0.5"
      aria-hidden="true"
    >
      <svg
        width="28"
        height="16"
        viewBox="0 0 28 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="block"
      >
        <line
          x1="1"
          y1="8"
          x2="20"
          y2="8"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={deltaType === "diagnostic" ? "3 2.5" : undefined}
        />
        <path
          d="M18.5 3.5L26 8L18.5 12.5V3.5Z"
          fill={color}
        />
      </svg>
    </div>
  );
}

export default function TrajectoryNodeGraph({
  nodes,
  variant = "terminal",
  className = "",
}: TrajectoryNodeGraphProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const isDark = variant === "terminal";

  useEffect(() => {
    if (isDark && scrollRef.current) {
      scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
    }
  }, [nodes.length, isDark]);

  const latestNode = nodes[nodes.length - 1];
  const isLiveLlm =
    latestNode?.engineSource === "fine-tuned-llm" ||
    (!latestNode?.engineSource &&
      (latestNode?.inferenceSource === "hf-lora" ||
        latestNode?.inferenceSource === "hf-router"));
  const activeModelLabel = latestNode?.modelId || "kiawebutkiawer/offgrid-terminal-sim";

  if (nodes.length === 0) {
    return null;
  }

  return (
    <div
      className={`${
        isDark
          ? "border-b border-white/10 bg-[#1F1F25] px-3.5 py-2"
          : "rounded-2xl border border-[#24112B]/10 bg-[#F6F5F9] p-4"
      } ${className}`}
    >
      {/* Header & Legend */}
      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`font-mono text-[10px] font-bold uppercase tracking-wider ${
              isDark ? "text-zinc-300" : "text-[#24112B]/80"
            }`}
          >
            Causal Trajectory ({nodes.length} {nodes.length === 1 ? "step" : "steps"})
          </span>
          <span
            title={
              isLiveLlm
                ? `Live LLM inference served by ${activeModelLabel}`
                : "Running local deterministic telemetry fallback (check server logs for HF status)"
            }
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-[9px] font-bold ${
              isLiveLlm
                ? isDark
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30"
                  : "bg-[#1F6E58]/12 text-[#1F6E58] border border-[#1F6E58]/25"
                : isDark
                ? "bg-amber-500/15 text-amber-300 border border-amber-400/25"
                : "bg-amber-100 text-amber-800 border border-amber-300/60"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isLiveLlm ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
              }`}
            />
            {isLiveLlm ? "LLM Physics" : "Deterministic Fallback"}
          </span>
        </div>

        <div className="flex items-center gap-2.5 text-[10px] font-mono">
          <span
            className={`inline-flex items-center gap-1 ${
              isDark ? "text-emerald-300" : "text-emerald-700"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Recovery
          </span>
          <span
            className={`inline-flex items-center gap-1 ${
              isDark ? "text-rose-300" : "text-rose-700"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
            Cascade
          </span>
          <span
            className={`inline-flex items-center gap-1 ${
              isDark ? "text-slate-400" : "text-slate-600"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
            Diagnostic
          </span>
        </div>
      </div>

      {/* Horizontal Node-Link Flexbox Strip */}
      <div
        ref={scrollRef}
        className={`flex items-center overflow-x-auto pb-1 ${
          isDark ? "terminal-scroll" : ""
        }`}
      >
        {nodes.map((node, idx) => {
          const p95Delta = formatP95Delta(node);
          const isRecovery = node.stateDeltaType === "recovery";
          const isCascade = node.stateDeltaType === "cascade";

          const nodeBorder = isRecovery
            ? isDark
              ? "border-emerald-500/40 bg-emerald-500/10"
              : "border-emerald-500/35 bg-emerald-50/80"
            : isCascade
            ? isDark
              ? "border-rose-500/45 bg-rose-500/10"
              : "border-rose-500/40 bg-rose-50/85"
            : isDark
            ? "border-slate-500/35 bg-slate-500/10"
            : "border-slate-300 bg-white";

          const deltaTextColor = isRecovery
            ? isDark
              ? "text-emerald-300"
              : "text-emerald-700"
            : isCascade
            ? isDark
              ? "text-rose-300"
              : "text-rose-700"
            : isDark
            ? "text-slate-300"
            : "text-slate-600";

          const accBadge =
            node.accuracyPct >= 75
              ? isDark
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-emerald-600/12 text-emerald-800"
              : node.accuracyPct >= 50
              ? isDark
                ? "bg-amber-500/20 text-amber-300"
                : "bg-amber-100 text-amber-800"
              : isDark
              ? "bg-rose-500/20 text-rose-300"
              : "bg-rose-100 text-rose-700";

          return (
            <div
              key={`traj-${node.stepNumber}-${idx}`}
              className="flex items-center shrink-0"
            >
              {idx > 0 && (
                <DirectionalArrow
                  deltaType={node.stateDeltaType}
                  isDark={isDark}
                />
              )}

              <div
                title={`Step ${node.stepNumber}: $ ${node.command}\nHypothesis: ${node.hypothesis}\nReason: ${node.evaluationReason ?? ""}\np95: ${node.prevP95Ms}ms -> ${node.p95Ms}ms | Err: ${node.prevErrorRatePct}% -> ${node.errorRatePct}%`}
                className={`w-[162px] rounded-xl border px-2.5 py-1.5 transition ${nodeBorder}`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={`font-mono text-[10px] font-extrabold ${
                      isDark ? "text-zinc-200" : "text-[#24112B]"
                    }`}
                  >
                    Step {node.stepNumber}
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold ${accBadge}`}
                  >
                    {node.accuracyPct}% acc
                  </span>
                </div>

                <div
                  className={`mt-1 font-mono text-[10px] truncate ${
                    isDark ? "text-zinc-100" : "text-[#24112B]/90"
                  }`}
                >
                  $ {node.command}
                </div>

                <div className="mt-1 flex items-center justify-between gap-1 font-mono text-[9px]">
                  <span className={`font-bold ${deltaTextColor}`}>
                    p95 {p95Delta}
                  </span>
                  <span className={isDark ? "text-zinc-400" : "text-[#24112B]/55"}>
                    {node.errorRatePct.toFixed(1)}% err
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
