"use client";

import { useState } from "react";
import { CheckCircle2, Play, RotateCcw, XCircle } from "lucide-react";
import type { ConfigPatchDef } from "@/data/scenarios";

interface LoadTestMetric {
  label: string;
  value: string;
  ok: boolean;
}

interface LoadTestResult {
  passed: boolean;
  summary: string;
  metrics: LoadTestMetric[];
}

function evaluatePatch(patch: ConfigPatchDef, rawCode: string): LoadTestResult {
  if (patch.validatorId === "pay-redis-json") {
    try {
      const parsed = JSON.parse(rawCode) as Record<string, unknown>;
      const lookup = String(parsed.redis_lookup_mode ?? "").toUpperCase();
      const version = String(parsed.checkout_version ?? "");
      const poolMax = Number(parsed.pool_max ?? 0);
      const jitterMs = Number(parsed.retry_jitter_ms ?? 0);
      const idemp = parsed.idempotency_enabled !== false;

      const lookupFixed = lookup === "EXISTS" || version === "v2.18.3";
      const poolOk = Number.isFinite(poolMax) && poolMax >= 200 && poolMax <= 2000;
      const jitterOk = Number.isFinite(jitterMs) && jitterMs >= 100;

      const passed = lookupFixed && poolOk && jitterOk && idemp;
      const redisCpu = lookupFixed ? "32%" : "99% (blocked)";
      const waiters = lookupFixed && poolOk ? "0" : "1,842";
      const dupes = idemp ? "0" : "184 DUPLICATES!";
      const p99 = passed ? "218ms" : lookupFixed && !jitterOk ? "1,940ms" : "4,420ms";

      const issues: string[] = [];
      if (!lookupFixed) issues.push('Change "redis_lookup_mode" to "EXISTS" (or roll back to "v2.18.3")');
      if (!idemp) issues.push('Keep "idempotency_enabled": true so shoppers aren\'t double-charged');
      if (!jitterOk) issues.push('Set "retry_jitter_ms" to at least 100ms to prevent a thundering herd');
      if (!poolOk) issues.push('Keep "pool_max" between 200 and 2000');

      return {
        passed,
        summary: passed
          ? "Load test PASSED! Fast O(1) EXISTS + jitter cleared all 1,842 Redis waiters with zero duplicate charges."
          : `Load test FAILED: ${issues[0]}.`,
        metrics: [
          { label: "Redis CPU", value: redisCpu, ok: lookupFixed },
          { label: "Pool Waiters", value: waiters, ok: lookupFixed && poolOk },
          { label: "Double Charges", value: dupes, ok: idemp },
          { label: "p99 Latency", value: p99, ok: passed },
        ],
      };
    } catch {
      return {
        passed: false,
        summary: "Invalid JSON syntax — check commas and quotes before running the load test.",
        metrics: [
          { label: "Config Parse", value: "SYNTAX ERR", ok: false },
          { label: "Redis CPU", value: "99%", ok: false },
        ],
      };
    }
  }

  if (patch.validatorId === "db-index-sql") {
    const normalized = rawCode.replace(/\s+/g, " ").trim().toLowerCase();
    const hasCreateIndex = /create\s+index/.test(normalized);
    const hasConcurrently = /create\s+index\s+concurrently/.test(normalized);
    const hasOrdersTable = /\bon\s+(public\.)?orders\b/.test(normalized);
    const colsMatch = normalized.match(/\(([^)]+)\)/);
    const cols = colsMatch ? colsMatch[1] : "";
    const hasCustomer = cols.includes("customer_id");
    const hasStatus = cols.includes("status");

    const passed = hasCreateIndex && hasConcurrently && hasOrdersTable && hasCustomer && hasStatus;
    const issues: string[] = [];
    if (!hasCreateIndex || !hasOrdersTable) issues.push("Must be a CREATE INDEX statement on the `orders` table");
    if (!hasConcurrently) issues.push("Add `CONCURRENTLY` right after `CREATE INDEX` so live checkouts aren't write-locked!");
    if (!hasCustomer || !hasStatus) issues.push("Include both `customer_id` and `status` in the composite index columns");

    return {
      passed,
      summary: passed
        ? "Migration test PASSED! Lock-free concurrent composite index cuts filter query from 14.8s to 4ms."
        : `Migration test FAILED: ${issues[0]}.`,
      metrics: [
        {
          label: "Write Lock",
          value: hasConcurrently ? "0ms (lock-free)" : "185s BLOCKED!",
          ok: hasConcurrently,
        },
        {
          label: "Query Plan",
          value: hasCustomer && hasStatus && hasOrdersTable ? "Index Scan (4ms)" : "Seq Scan (14.8s)",
          ok: hasCustomer && hasStatus && hasOrdersTable,
        },
        {
          label: "Checkout p99",
          value: passed ? "172ms" : "8,900ms",
          ok: passed,
        },
      ],
    };
  }

  // dns-queue-yaml
  const getVal = (key: string): string => {
    const re = new RegExp(`^\\s*${key}\\s*:\\s*([^#\\n]+)`, "mi");
    const m = rawCode.match(re);
    return m ? m[1].trim().replace(/['"]/g, "").toLowerCase() : "";
  };

  const backoffMs = Number(getVal("retry_backoff_ms"));
  const strategy = getVal("backoff_strategy");
  const jitter = getVal("jitter") === "true";
  const dlq = getVal("dlq_enabled") === "true";
  const maxRetries = Number(getVal("max_retries"));

  const delayOk = Number.isFinite(backoffMs) && backoffMs >= 500;
  const strategyOk = strategy === "exponential" || strategy === "exp";
  const retriesOk = Number.isFinite(maxRetries) && maxRetries >= 1 && maxRetries <= 10;
  const passed = delayOk && strategyOk && jitter && dlq && retriesOk;

  const issues: string[] = [];
  if (!delayOk) issues.push("Set `retry_backoff_ms` to at least 500 (e.g. 1000)");
  if (!strategyOk) issues.push("Change `backoff_strategy` from `none` to `exponential`");
  if (!jitter) issues.push("Set `jitter: true` so workers don't retry in lockstep");
  if (!dlq) issues.push("Set `dlq_enabled: true` so failing jobs move to the Dead-Letter Queue");
  if (!retriesOk) issues.push("Cap `max_retries` between 3 and 10 (50 causes retry storms)");

  return {
    passed,
    summary: passed
      ? "Load test PASSED! Outbound rate dropped to 820 req/s with 0% partner 429s and DLQ active."
      : `Load test FAILED: ${issues[0]}.`,
    metrics: [
      {
        label: "Outbound Rate",
        value: delayOk && strategyOk ? "820 req/s" : "18,400 req/s",
        ok: delayOk && strategyOk,
      },
      {
        label: "Partner 429s",
        value: delayOk && jitter && strategyOk ? "0.0%" : "68% BLOCKED",
        ok: delayOk && jitter && strategyOk,
      },
      {
        label: "DLQ Isolation",
        value: dlq ? "Enabled" : "Disabled",
        ok: dlq,
      },
    ],
  };
}

interface ConfigPatchEditorProps {
  patch: ConfigPatchDef;
  disabled?: boolean;
  onApplyOptimal: (choiceId: string) => void;
  onApplyRisky?: (choiceId: string) => void;
}

export default function ConfigPatchEditor({
  patch,
  disabled,
  onApplyOptimal,
  onApplyRisky,
}: ConfigPatchEditorProps) {
  const [code, setCode] = useState(patch.initialContent);
  const [result, setResult] = useState<LoadTestResult | null>(null);

  const handleTest = () => {
    setResult(evaluatePatch(patch, code));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold">{patch.title}</h3>
          <p className="text-xs text-[#24112B]/65 mt-0.5">{patch.instructions}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCode(patch.initialContent);
            setResult(null);
          }}
          title="Reset file"
          className="shrink-0 rounded-full bg-[#F3EEFF] p-1.5 text-[#24112B]/70 hover:text-[#24112B]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="rounded-2xl bg-[#18181B] overflow-hidden border border-[#24112B]/15">
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/10 font-mono text-[11px] text-zinc-400">
          <span>{patch.filename}</span>
          <span className="uppercase text-[10px] text-zinc-500">{patch.language}</span>
        </div>
        <textarea
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setResult(null);
          }}
          rows={patch.initialContent.split("\n").length + 1}
          spellCheck={false}
          disabled={disabled}
          className="w-full bg-transparent px-3 py-2.5 font-mono text-xs leading-5 text-emerald-200 focus:outline-none resize-y disabled:opacity-50"
        />
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          disabled={disabled}
          onClick={handleTest}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#24112B] px-4 py-2 text-xs font-bold text-white hover:bg-[#3a1c45] disabled:opacity-40 transition"
        >
          <Play className="h-3.5 w-3.5" /> Test Under Load
        </button>

        {result?.passed && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onApplyOptimal(patch.optimalChoiceId)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1F6E58] px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-40 transition"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Deploy Passing Patch
          </button>
        )}

        {result && !result.passed && patch.riskyChoiceId && onApplyRisky && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onApplyRisky(patch.riskyChoiceId!)}
            className="rounded-full bg-[#FF5A36]/12 px-3 py-2 text-[11px] font-bold text-[#C2381B] hover:bg-[#FF5A36]/20 transition"
          >
            Force Deploy Anyway (Risky)
          </button>
        )}
      </div>

      {result && (
        <div
          className={`rounded-2xl p-3 space-y-2 text-xs ${
            result.passed
              ? "bg-[#1F6E58]/10 text-[#1F6E58]"
              : "bg-[#FF5A36]/10 text-[#C2381B]"
          }`}
        >
          <div className="flex items-start gap-2 font-semibold">
            {result.passed ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <span>{result.summary}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
            {result.metrics.map((m) => (
              <div
                key={m.label}
                className="rounded-xl bg-white/80 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[#24112B]"
              >
                <span className="text-[#24112B]/60">{m.label}</span>
                <span className={m.ok ? "font-bold text-[#1F6E58]" : "font-bold text-[#C2381B]"}>
                  {m.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
