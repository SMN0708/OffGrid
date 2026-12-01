"use client";

import { useState } from "react";
import { Check, Code2, FileDiff, Play, Save, X } from "lucide-react";
import type { TerminalLineCodeBlock } from "@/data/scenarios";

interface TerminalCodeBlockViewProps {
  block: TerminalLineCodeBlock;
  disabled?: boolean;
  onSaveCode: (
    filePath: string,
    newContent: string,
    runBenchmarkAfter: boolean
  ) => Promise<void>;
}

export default function TerminalCodeBlockView({
  block,
  disabled,
  onSaveCode,
}: TerminalCodeBlockViewProps) {
  const [viewMode, setViewMode] = useState<"diff" | "file">(block.mode);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(block.content);
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  const buggySet = new Set(block.buggyLineNumbers ?? []);
  const sourceLines = draft.split("\n");
  const diffLines = block.diffLines ?? [];

  const handleSave = async (runTest: boolean) => {
    if (saving || disabled) return;
    setSaving(true);
    try {
      await onSaveCode(block.filePath, draft, runTest);
      setSavedFlag(true);
      setEditing(false);
      setViewMode("file");
      setTimeout(() => setSavedFlag(false), 2200);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="my-2 rounded-2xl border border-white/15 bg-[#121216] overflow-hidden shadow-md"
    >
      {/* Code block header */}
      <div className="flex items-center justify-between gap-2 flex-wrap px-3 py-1.5 bg-[#1E1E24] border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <Code2 className="h-3.5 w-3.5 text-sky-400 shrink-0" />
          <span className="font-mono text-[11px] font-bold text-zinc-100 truncate">
            {block.filePath}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-bold ${
              block.isPatched || savedFlag
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-rose-500/20 text-rose-300"
            }`}
          >
            {block.isPatched || savedFlag ? "Patched" : "Bug Detected"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {!editing && diffLines.length > 0 && (
            <button
              type="button"
              onClick={() => setViewMode((m) => (m === "diff" ? "file" : "diff"))}
              className="inline-flex items-center gap-1 rounded-full bg-white/8 px-2 py-0.5 text-[10px] font-semibold text-zinc-300 hover:bg-white/15 transition"
            >
              <FileDiff className="h-3 w-3" />
              <span>{viewMode === "diff" ? "View File" : "View Diff"}</span>
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (!editing) setDraft(block.content);
              setEditing((v) => !v);
            }}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold transition disabled:opacity-40 ${
              editing
                ? "bg-zinc-700 text-zinc-200 hover:bg-zinc-600"
                : "bg-amber-400/20 text-amber-300 border border-amber-400/35 hover:bg-amber-400/30"
            }`}
          >
            {editing ? (
              <>
                <X className="h-3 w-3" />
                <span>Cancel Edit</span>
              </>
            ) : (
              <>
                <Code2 className="h-3 w-3" />
                <span>Edit Faulty Code</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Inline Editor OR Syntax/Diff-Highlighted Code */}
      {editing ? (
        <div className="p-2.5 space-y-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            spellCheck={false}
            rows={Math.min(16, Math.max(8, sourceLines.length + 1))}
            className="w-full rounded-xl border border-white/15 bg-[#0C0C0F] p-2.5 font-mono text-[11px] leading-5 text-emerald-200 focus:border-emerald-400 focus:outline-none resize-y"
          />
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[10px] text-zinc-400">
              Saves directly into sandbox workspace ({block.filePath})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(false)}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-zinc-100 hover:bg-white/20 disabled:opacity-40 transition"
              >
                {savedFlag ? <Check className="h-3 w-3 text-emerald-400" /> : <Save className="h-3 w-3" />}
                <span>{saving ? "Saving..." : "Save File"}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-3.5 py-1 text-[11px] font-bold text-black hover:bg-emerald-400 disabled:opacity-40 transition"
              >
                <Play className="h-3 w-3" />
                <span>Save &amp; Run npm test</span>
              </button>
            </div>
          </div>
        </div>
      ) : viewMode === "diff" && diffLines.length > 0 ? (
        <div className="overflow-x-auto py-1.5 font-mono text-[11px] leading-5">
          {diffLines.map((line, idx) => {
            const isMinus = line.startsWith("-") && !line.startsWith("---");
            const isPlus = line.startsWith("+") && !line.startsWith("+++");
            const isHunk = line.startsWith("@@");
            const isMeta =
              line.startsWith("diff --git") ||
              line.startsWith("---") ||
              line.startsWith("+++");
            return (
              <div
                key={idx}
                className={`px-3 whitespace-pre ${
                  isMinus
                    ? "bg-rose-500/15 text-rose-300 border-l-2 border-rose-400"
                    : isPlus
                    ? "bg-emerald-500/15 text-emerald-300 border-l-2 border-emerald-400"
                    : isHunk
                    ? "bg-sky-500/10 text-sky-300"
                    : isMeta
                    ? "text-zinc-500"
                    : "text-zinc-300"
                }`}
              >
                {line || " "}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto py-1.5 font-mono text-[11px] leading-5">
          {sourceLines.map((line, idx) => {
            const lineNum = idx + 1;
            const isBuggy = !savedFlag && !block.isPatched && buggySet.has(lineNum);
            return (
              <div
                key={lineNum}
                className={`flex px-2 whitespace-pre ${
                  isBuggy
                    ? "bg-rose-500/15 text-rose-200 border-l-2 border-rose-400"
                    : "text-zinc-200"
                }`}
              >
                <span className="w-8 shrink-0 select-none text-right pr-3 text-zinc-500 tabular-nums">
                  {lineNum}
                </span>
                <span>{line || " "}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
