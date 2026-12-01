"use client";

import { useState } from "react";
import { CheckCircle2, Play, RotateCcw, Send, XCircle } from "lucide-react";
import type { ConfigPatchDef } from "@/data/scenarios";

export interface LoadTestMetric {
  label: string;
  value: string;
  ok: boolean;
}

export interface LoadTestResult {
  passed: boolean;
  summary: string;
  metrics: LoadTestMetric[];
}

export interface PatchSubmission {
  filename: string;
  code: string;
  passed: boolean;
  summary: string;
  choiceId: string;
}

export function evaluatePatch(patch: ConfigPatchDef, rawCode: string): LoadTestResult {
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
      const issues: string[] = [];
      if (!lookupFixed) issues.push('Change "redis_lookup_mode" to "EXISTS" (or roll back to "v2.18.3")');
      if (!idemp) issues.push('Keep "idempotency_enabled": true so shoppers aren\'t double-charged');
      if (!jitterOk) issues.push('Set "retry_jitter_ms" to at least 100ms');
      if (!poolOk) issues.push('Keep "pool_max" between 200 and 2000');

      return {
        passed,
        summary: passed
          ? "Config valid! Fast O(1) EXISTS + jitter clears all 1,842 Redis waiters with zero duplicate charges."
          : `Unsafe config: ${issues[0]}.`,
        metrics: [
          { label: "Redis CPU", value: lookupFixed ? "32%" : "99% (blocked)", ok: lookupFixed },
          { label: "Pool Waiters", value: lookupFixed && poolOk ? "0" : "1,842", ok: lookupFixed && poolOk },
          { label: "Double Charges", value: idemp ? "0" : "184 DUPLICATES!", ok: idemp },
          { label: "p95 Latency", value: passed ? "195ms" : "3,980ms", ok: passed },
        ],
      };
    } catch {
      return {
        passed: false,
        summary: "Invalid JSON syntax — check commas and quotes before applying.",
        metrics: [
          { label: "Config Parse", value: "SYNTAX ERR", ok: false },
          { label: "Redis CPU", value: "99%", ok: false },
        ],
      };
    }
  }

  if (patch.validatorId === "auth-jwks-json" || patch.validatorId === "auth-cdn-json") {
    try {
      const parsed = JSON.parse(rawCode) as Record<string, unknown>;
      const purge = parsed.purge_edge_cache === true;
      const ttl = Number(parsed.cache_control_max_age_sec ?? 86400);
      const forceRotate = parsed.force_vault_rotate_v3 === true;

      const ttlOk = Number.isFinite(ttl) && ttl >= 10 && ttl <= 120;
      const passed = purge && ttlOk && !forceRotate;
      const issues: string[] = [];
      if (!purge) issues.push('Set "purge_edge_cache": true to flush the stale v1 key list');
      if (!ttlOk) issues.push('Lower "cache_control_max_age_sec" to <= 120 (e.g. 60)');
      if (forceRotate) issues.push('Keep "force_vault_rotate_v3": false so existing sessions stay valid');

      return {
        passed,
        summary: passed
          ? "CDN policy valid! Global purge + <=120s TTL syncs v1 & v2 across 12/12 POPs with 0% logouts."
          : `Unsafe policy: ${issues[0]}.`,
        metrics: [
          { label: "Edge JWKS", value: purge ? "v1 + v2 synced" : "v1 only (stale)", ok: purge },
          { label: "CDN TTL", value: `${Number.isFinite(ttl) ? ttl : "?"}s`, ok: ttlOk },
          { label: "401 Error Rate", value: passed ? "0.0%" : "41.2%", ok: passed },
        ],
      };
    } catch {
      return {
        passed: false,
        summary: "Invalid JSON syntax — check commas and quotes before applying.",
        metrics: [{ label: "Config Parse", value: "SYNTAX ERR", ok: false }],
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
    if (!hasCreateIndex || !hasOrdersTable) issues.push("Must be a CREATE INDEX statement on `orders`");
    if (!hasConcurrently) issues.push("Add `CONCURRENTLY` right after `CREATE INDEX` to avoid write-locking checkouts!");
    if (!hasCustomer || !hasStatus) issues.push("Include both `customer_id` and `status` in the composite index");

    return {
      passed,
      summary: passed
        ? "Migration valid! Lock-free concurrent composite index cuts filter query from 14.8s to 4ms."
        : `Unsafe migration: ${issues[0]}.`,
      metrics: [
        { label: "Write Lock", value: hasConcurrently ? "0ms (lock-free)" : "185s BLOCKED!", ok: hasConcurrently },
        {
          label: "Query Plan",
          value: hasCustomer && hasStatus && hasOrdersTable ? "Index Scan (4ms)" : "Seq Scan (14.8s)",
          ok: hasCustomer && hasStatus && hasOrdersTable,
        },
        { label: "Checkout p95", value: passed ? "160ms" : "7,400ms", ok: passed },
      ],
    };
  }

  if (patch.validatorId === "k8s-deploy-yaml") {
    const getVal = (key: string): string => {
      const re = new RegExp(`^\\s*${key}\\s*:\\s*([^#\\n]+)`, "mi");
      const m = rawCode.match(re);
      return m ? m[1].trim().replace(/['"]/g, "").toLowerCase() : "";
    };
    const tag = getVal("image_tag");
    const mode = getVal("upload_mode");
    const tagOk = tag === "v1.9.2";
    const modeOk = mode === "streaming" || mode === "stream";
    const passed = tagOk && modeOk;

    const issues: string[] = [];
    if (!tagOk) issues.push('Roll back `image_tag` from `v1.9.3` to `v1.9.2`');
    if (!modeOk) issues.push('Change `upload_mode` to `streaming` so 25MB files don\'t blow past 512Mi RAM');

    return {
      passed,
      summary: passed
        ? "Manifest valid! Streaming v1.9.2 keeps pod memory flat at ~96Mi/512Mi with zero OOMKills."
        : `Unsafe manifest: ${issues[0]}.`,
      metrics: [
        { label: "Pod Memory", value: passed ? "96Mi / 512Mi" : "600Mi -> OOMKilled!", ok: passed },
        { label: "Pod Status", value: passed ? "3/3 Running" : "CrashLoopBackOff", ok: passed },
      ],
    };
  }

  if (patch.validatorId === "dns-queue-yaml") {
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
    if (!dlq) issues.push("Set `dlq_enabled: true` to isolate failing messages");
    if (!retriesOk) issues.push("Cap `max_retries` between 3 and 10");

    return {
      passed,
      summary: passed
        ? "Queue config valid! Outbound rate drops to 820 req/s with 0% partner 429s and DLQ active."
        : `Unsafe queue config: ${issues[0]}.`,
      metrics: [
        { label: "Outbound Rate", value: delayOk && strategyOk ? "820 req/s" : "18,400 req/s", ok: delayOk && strategyOk },
        { label: "Partner 429s", value: delayOk && jitter && strategyOk ? "0.0%" : "68% BLOCKED", ok: delayOk && jitter && strategyOk },
        { label: "DLQ Isolation", value: dlq ? "Enabled" : "Disabled", ok: dlq },
      ],
    };
  }

  if (patch.validatorId === "db-lock-sql") {
    const normalized = rawCode.replace(/\s+/g, " ").trim().toLowerCase();
    const hasTerminate = /pg_terminate_backend\s*\(\s*58412\s*\)/.test(normalized);
    const hasTimeoutRole = /alter\s+role\s+bi_analytics\s+set\s+statement_timeout/.test(normalized);
    const timeoutMatch = normalized.match(/statement_timeout\s*=\s*['"]?(\d+)\s*(ms|s)?['"]?/);
    let timeoutMs = Infinity;
    if (timeoutMatch) {
      const n = Number(timeoutMatch[1]);
      const unit = timeoutMatch[2] || "ms";
      timeoutMs = unit === "s" ? n * 1000 : n;
    }
    const timeoutOk = hasTimeoutRole && timeoutMs > 0 && timeoutMs <= 5000;
    const hasDangerous = /vacuum\s+full|drop\s+table|pg_sleep/.test(normalized);

    const passed = hasTerminate && timeoutOk && !hasDangerous;
    const issues: string[] = [];
    if (!hasTerminate) issues.push("Include `SELECT pg_terminate_backend(58412);` to release the ShareLock");
    if (!timeoutOk) issues.push("Set `statement_timeout` for `bi_analytics` between 1ms and 5000ms (e.g. '5s')");
    if (hasDangerous) issues.push("Remove placeholder `pg_sleep` or destructive DDL statements");

    return {
      passed,
      summary: passed
        ? "SQL patch valid! Terminating PID 58412 immediately drains all 1,200 queued checkout writes with a 5s analytics guardrail."
        : `Unsafe SQL patch: ${issues[0]}.`,
      metrics: [
        { label: "Blocking PID 58412", value: hasTerminate ? "Terminated" : "Holding ShareLock", ok: hasTerminate },
        { label: "Queued Writes", value: hasTerminate ? "0" : "1,200 waiting", ok: hasTerminate },
        { label: "Analytics Timeout", value: timeoutOk ? `${timeoutMs}ms` : "Unbounded (0)", ok: timeoutOk },
        { label: "Checkout p95", value: passed ? "165ms" : "7,800ms", ok: passed },
      ],
    };
  }

  if (patch.validatorId === "net-mtls-yaml") {
    const getVal = (key: string): string => {
      const re = new RegExp(`^\\s*${key}\\s*:\\s*([^#\\n]+)`, "mi");
      const m = rawCode.match(re);
      return m ? m[1].trim().replace(/['"]/g, "").toLowerCase() : "";
    };
    const mtlsMode = getVal("mtls_mode");
    const hotReload = getVal("cert_hot_reload") === "true";
    const flushDns = getVal("flush_coredns_cache") === "true";
    const negTtl = Number(getVal("coredns_negative_ttl_sec"));

    const mtlsOk = mtlsMode === "strict";
    const ttlOk = Number.isFinite(negTtl) && negTtl >= 1 && negTtl <= 15;
    const passed = mtlsOk && hotReload && flushDns && ttlOk;

    const issues: string[] = [];
    if (!hotReload) issues.push("Set `cert_hot_reload: true` to reload the fresh mTLS leaf cert");
    if (!mtlsOk) issues.push("Keep `mtls_mode: strict` so zero-trust encryption stays enforced");
    if (!flushDns) issues.push("Set `flush_coredns_cache: true` to clear poisoned NXDOMAIN entries");
    if (!ttlOk) issues.push("Lower `coredns_negative_ttl_sec` to <= 15 (e.g. 5)");

    return {
      passed,
      summary: passed
        ? "Mesh config valid! Strict mTLS leaf hot-reload + CoreDNS flush eliminates instant 503 handshake failures."
        : `Unsafe mesh config: ${issues[0]}.`,
      metrics: [
        { label: "mTLS Handshake", value: hotReload && mtlsOk ? "Verified (STRICT)" : !mtlsOk ? "INSECURE PLAINTEXT!" : "CERT EXPIRED", ok: hotReload && mtlsOk },
        { label: "CoreDNS Cache", value: flushDns && ttlOk ? `Flushed (${negTtl}s TTL)` : "Poisoned NXDOMAIN", ok: flushDns && ttlOk },
        { label: "503 Error Rate", value: passed ? "0.1%" : "64.8%", ok: passed },
      ],
    };
  }

  // k8s-oom-yaml
  const getVal = (key: string): string => {
    const re = new RegExp(`^\\s*${key}\\s*:\\s*([^#\\n]+)`, "mi");
    const m = rawCode.match(re);
    return m ? m[1].trim().replace(/['"]/g, "").toLowerCase() : "";
  };

  const tag = getVal("image_tag");
  const eviction = getVal("cache_eviction");
  const memLimit = getVal("memory_limit");

  const tagOk = tag === "v4.6.9";
  const evictionOk = eviction === "lru_bounded" || eviction === "lru";
  const memOk = memLimit === "2gi";
  const passed = tagOk && evictionOk && memOk;

  const issues: string[] = [];
  if (!tagOk) issues.push("Roll back `image_tag` from `v4.7.0` to `v4.6.9`");
  if (!evictionOk) issues.push("Change `cache_eviction` from `unbounded_map` to `lru_bounded`");
  if (!memOk) issues.push("Keep `memory_limit: 2Gi` enforced to protect node stability");

  return {
    passed,
    summary: passed
      ? "Manifest valid! Rolling back to v4.6.9 with bounded LRU eviction flattens heap at ~420Mi/2Gi with zero OOMKills."
      : `Unsafe manifest: ${issues[0]}.`,
    metrics: [
      { label: "Worker Heap", value: tagOk && evictionOk ? "420Mi / 2Gi (flat)" : "2048Mi -> OOMKilled!", ok: tagOk && evictionOk },
      { label: "Pod Status", value: passed ? "6/6 Running" : "CrashLoopBackOff (Exit 137)", ok: passed },
      { label: "Cgroup Guard", value: memOk ? "2Gi bounded" : "Limit altered!", ok: memOk },
    ],
  };
}

interface ConfigPatchEditorProps {
  patch: ConfigPatchDef;
  disabled?: boolean;
  onRequestApply: (submission: PatchSubmission) => void;
}

export default function ConfigPatchEditor({
  patch,
  disabled,
  onRequestApply,
}: ConfigPatchEditorProps) {
  const [code, setCode] = useState(patch.initialContent);
  const [result, setResult] = useState<LoadTestResult | null>(null);

  const handleTest = () => {
    setResult(evaluatePatch(patch, code));
  };

  const handleApplyClick = () => {
    const evalRes = evaluatePatch(patch, code);
    setResult(evalRes);
    onRequestApply({
      filename: patch.filename,
      code,
      passed: evalRes.passed,
      summary: evalRes.summary,
      choiceId: evalRes.passed
        ? patch.optimalChoiceId
        : patch.riskyChoiceId ?? patch.optimalChoiceId,
    });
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
          className="inline-flex items-center gap-1.5 rounded-full bg-[#F3EEFF] px-4 py-2 text-xs font-bold text-[#24112B] hover:bg-[#E8DFFF] disabled:opacity-40 transition"
        >
          <Play className="h-3.5 w-3.5" /> Dry-Run Test
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={handleApplyClick}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#24112B] px-4 py-2 text-xs font-bold text-white hover:bg-[#3a1c45] disabled:opacity-40 transition"
        >
          <Send className="h-3.5 w-3.5" /> Apply Patch
        </button>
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
