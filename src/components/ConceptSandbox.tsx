"use client";

import { useState } from "react";
import { RotateCcw, Zap } from "lucide-react";
import type { SandboxType } from "@/data/scenarios";

interface ConceptSandboxProps {
  type: SandboxType;
}

export default function ConceptSandbox({ type }: ConceptSandboxProps) {
  // 1. Connection Pool vs Traffic state
  const [poolSize, setPoolSize] = useState(500);
  const [incomingRps, setIncomingRps] = useState(680);

  // 2. Idempotency Key state
  const [idempotencyOn, setIdempotencyOn] = useState(false);
  const [charges, setCharges] = useState<{ id: number; status: "CHARGED" | "DEDUPED" }[]>([]);

  // 3. JWKS CDN TTL state
  const [cdnFresh, setCdnFresh] = useState(false);
  const [authResult, setAuthResult] = useState<null | { ok: boolean; msg: string }>(null);

  // 4. OOM Buffer vs Streaming state
  const [streamingOn, setStreamingOn] = useState(false);
  const [uploadCount, setUploadCount] = useState(4);

  // 5. Retry Backoff + Jitter state
  const [backoffOn, setBackoffOn] = useState(false);
  const [burstFired, setBurstFired] = useState(false);

  if (type === "pool") {
    const active = Math.min(poolSize, incomingRps);
    const waiters = Math.max(0, incomingRps - poolSize);
    const pct = Math.min(100, Math.round((active / poolSize) * 100));
    const saturated = waiters > 0;

    return (
      <div className="rounded-2xl border border-[#24112B]/10 bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wide text-[#24112B]">
            Try it: Connection Pool Saturation
          </span>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
              saturated
                ? "bg-[#FF5A36]/15 text-[#C2381B]"
                : "bg-[#1F6E58]/12 text-[#1F6E58]"
            }`}
          >
            {saturated ? `503 TIMEOUT (${waiters} queued)` : "200 OK"}
          </span>
        </div>

        <div className="space-y-1.5 text-[11px]">
          <label className="flex items-center justify-between gap-2">
            <span className="text-[#24112B]/70">Pool lanes</span>
            <span className="font-mono font-bold">{poolSize}</span>
          </label>
          <input
            type="range"
            min={100}
            max={800}
            step={50}
            value={poolSize}
            onChange={(e) => setPoolSize(Number(e.target.value))}
            className="w-full accent-[#24112B]"
          />

          <label className="flex items-center justify-between gap-2">
            <span className="text-[#24112B]/70">Incoming requests/sec</span>
            <span className="font-mono font-bold">{incomingRps}</span>
          </label>
          <input
            type="range"
            min={100}
            max={1000}
            step={40}
            value={incomingRps}
            onChange={(e) => setIncomingRps(Number(e.target.value))}
            className="w-full accent-[#FF5A36]"
          />
        </div>

        <div className="h-2 w-full rounded-full bg-[#F3EEFF] overflow-hidden">
          <div
            className={`h-full transition-all ${
              saturated ? "bg-[#FF5A36]" : "bg-[#1F6E58]"
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="text-[11px] leading-4 text-[#24112B]/65">
          {saturated
            ? `All ${poolSize} lanes are busy—${waiters} shoppers are stuck waiting until their request times out.`
            : `${active}/${poolSize} lanes busy—plenty of room for incoming payments.`}
        </p>
      </div>
    );
  }

  if (type === "idempotency") {
    const totalCharged = charges.filter((c) => c.status === "CHARGED").length * 499;
    const fireRetryBurst = () => {
      setCharges([
        { id: 1, status: "CHARGED" },
        { id: 2, status: idempotencyOn ? "DEDUPED" : "CHARGED" },
        { id: 3, status: idempotencyOn ? "DEDUPED" : "CHARGED" },
      ]);
    };

    return (
      <div className="rounded-2xl border border-[#24112B]/10 bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wide text-[#24112B]">
            Try it: Idempotency Key
          </span>
          <button
            type="button"
            onClick={() => {
              setIdempotencyOn((v) => !v);
              setCharges([]);
            }}
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition ${
              idempotencyOn
                ? "bg-[#1F6E58] text-white"
                : "bg-[#FF5A36] text-white"
            }`}
          >
            Idempotency: {idempotencyOn ? "ON" : "OFF"}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fireRetryBurst}
            className="inline-flex items-center gap-1 rounded-full bg-[#24112B] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#3a1c45]"
          >
            <Zap className="h-3 w-3" /> Fire 3x Payment Retry (₹499)
          </button>
          {charges.length > 0 && (
            <button
              type="button"
              onClick={() => setCharges([])}
              className="rounded-full bg-[#F3EEFF] p-1 text-[#24112B]/70 hover:text-[#24112B]"
              title="Reset"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
        </div>

        {charges.length > 0 ? (
          <div className="space-y-1">
            <div className="flex gap-1.5 flex-wrap font-mono text-[10px]">
              {charges.map((c) => (
                <span
                  key={c.id}
                  className={`rounded-full px-2 py-0.5 font-bold ${
                    c.status === "DEDUPED"
                      ? "bg-[#1F6E58]/12 text-[#1F6E58]"
                      : c.id > 1
                      ? "bg-[#FF5A36]/15 text-[#C2381B]"
                      : "bg-[#F3EEFF] text-[#24112B]"
                  }`}
                >
                  Req #{c.id}: {c.status === "DEDUPED" ? "Skipped (same key)" : "Debited ₹499"}
                </span>
              ))}
            </div>
            <p className="text-[11px] leading-4 font-semibold text-[#24112B]/80">
              Total charged:{" "}
              <span className={totalCharged > 499 ? "text-[#C2381B]" : "text-[#1F6E58]"}>
                ₹{totalCharged}
              </span>{" "}
              {totalCharged > 499
                ? "(Customer double-charged! Toggle ON and retry.)"
                : "(Safe—duplicates blocked by Redis key.)"}
            </p>
          </div>
        ) : (
          <p className="text-[11px] leading-4 text-[#24112B]/65">
            Toggle Idempotency ON/OFF and click Fire to see what happens when a flaky phone retries a ₹499 payment 3 times.
          </p>
        )}
      </div>
    );
  }

  if (type === "jwks-ttl") {
    return (
      <div className="rounded-2xl border border-[#24112B]/10 bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wide text-[#24112B]">
            Try it: CDN Cache & Key Rotation
          </span>
          <button
            type="button"
            onClick={() => {
              setCdnFresh((v) => !v);
              setAuthResult(null);
            }}
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              cdnFresh ? "bg-[#1F6E58] text-white" : "bg-[#FF5A36] text-white"
            }`}
          >
            CDN: {cdnFresh ? "Fresh (60s)" : "Stale (24h)"}
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            setAuthResult(
              cdnFresh
                ? {
                    ok: true,
                    msg: "200 OK — Edge JWKS has [v1, v2]. Login pass signed with v2 verified!",
                  }
                : {
                    ok: false,
                    msg: "401 Unauthorized — Edge only cached [v1] for 24h, so valid v2 pass was rejected!",
                  }
            )
          }
          className="inline-flex items-center gap-1 rounded-full bg-[#24112B] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#3a1c45]"
        >
          <Zap className="h-3 w-3" /> Send Login Pass (kid=v2)
        </button>

        {authResult ? (
          <p
            className={`rounded-xl px-2.5 py-1.5 font-mono text-[10px] leading-4 font-semibold ${
              authResult.ok
                ? "bg-[#1F6E58]/12 text-[#1F6E58]"
                : "bg-[#FF5A36]/15 text-[#C2381B]"
            }`}
          >
            {authResult.msg}
          </p>
        ) : (
          <p className="text-[11px] leading-4 text-[#24112B]/65">
            Compare what happens when Mumbai&apos;s CDN caches the old key list for 24h vs. purging and using a 60s TTL.
          </p>
        )}
      </div>
    );
  }

  if (type === "oom-buffer") {
    const ramMb = streamingOn ? 64 + uploadCount * 8 : 64 + uploadCount * 145;
    const oom = ramMb > 512;
    const pct = Math.min(100, Math.round((ramMb / 512) * 100));

    return (
      <div className="rounded-2xl border border-[#24112B]/10 bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wide text-[#24112B]">
            Try it: Buffer vs. Stream RAM
          </span>
          <button
            type="button"
            onClick={() => setStreamingOn((v) => !v)}
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              streamingOn ? "bg-[#1F6E58] text-white" : "bg-[#FF5A36] text-white"
            }`}
          >
            Mode: {streamingOn ? "Streaming" : "Full RAM Buffer"}
          </button>
        </div>

        <div className="text-[11px]">
          <div className="flex justify-between">
            <span className="text-[#24112B]/70">Simultaneous 25MB uploads</span>
            <span className="font-mono font-bold">{uploadCount} users</span>
          </div>
          <input
            type="range"
            min={1}
            max={6}
            value={uploadCount}
            onChange={(e) => setUploadCount(Number(e.target.value))}
            className="w-full accent-[#24112B]"
          />
        </div>

        <div className="h-2 w-full rounded-full bg-[#F3EEFF] overflow-hidden">
          <div
            className={`h-full transition-all ${oom ? "bg-[#FF5A36]" : "bg-[#1F6E58]"}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="font-mono text-[10px] leading-4">
          RAM:{" "}
          <span className={oom ? "font-bold text-[#C2381B]" : "font-bold text-[#1F6E58]"}>
            {ramMb}Mi / 512Mi — {oom ? "OOMKilled (Exit 137)!" : "Pod Running"}
          </span>
        </p>
      </div>
    );
  }

  // backoff-jitter
  const outRps = backoffOn ? 820 : 18400;
  return (
    <div className="rounded-2xl border border-[#24112B]/10 bg-white p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold uppercase tracking-wide text-[#24112B]">
          Try it: Retry Storm vs. Backoff
        </span>
        <button
          type="button"
          onClick={() => {
            setBackoffOn((v) => !v);
            setBurstFired(true);
          }}
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
            backoffOn ? "bg-[#1F6E58] text-white" : "bg-[#FF5A36] text-white"
          }`}
        >
          Backoff + Jitter: {backoffOn ? "ON" : "OFF (0ms)"}
        </button>
      </div>

      <button
        type="button"
        onClick={() => setBurstFired(true)}
        className="inline-flex items-center gap-1 rounded-full bg-[#24112B] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#3a1c45]"
      >
        <Zap className="h-3 w-3" /> Simulate SMS Gateway Slowdown
      </button>

      {burstFired ? (
        <p
          className={`rounded-xl px-2.5 py-1.5 font-mono text-[10px] leading-4 font-semibold ${
            backoffOn
              ? "bg-[#1F6E58]/12 text-[#1F6E58]"
              : "bg-[#FF5A36]/15 text-[#C2381B]"
          }`}
        >
          {backoffOn
            ? `Outbound: ${outRps} req/s (spread with jitter) — Partner stays 200 OK!`
            : `Outbound: ${outRps.toLocaleString()} req/s — Partner returns 429 Too Many Requests!`}
        </p>
      ) : (
        <p className="text-[11px] leading-4 text-[#24112B]/65">
          Toggle Backoff + Jitter to compare instant 0ms retries against spread-out exponential retries.
        </p>
      )}
    </div>
  );
}
