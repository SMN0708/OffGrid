import { NextRequest, NextResponse } from "next/server";
import {
  classifyRawInput,
  formatDynamicCliOutput,
  getPredictionChoices,
  getScenarioBottleneck,
  type PredictionEngineState,
} from "@/lib/predictionEngine";
import {
  applyPipeChain,
  executeSreShellCommand,
  splitPipeStages,
  validateShellCommand,
} from "@/lib/sreShell";
import {
  ensureSessionSandbox,
  executeSandboxCommand,
  formatCwdDisplay,
  isSandboxNativeCommand,
  writeSandboxFile,
} from "@/lib/sandboxFs";
import {
  classifyStateDeltaType,
  type InferenceSource,
  type StateDeltaType,
  type TerminalExecuteRequest,
  type TerminalExecuteResponse,
  type TrajectoryNode,
} from "@/lib/trajectory";

export const runtime = "nodejs";

const FINE_TUNED_LORA_MODEL = "kiawebutkiawer/offgrid-terminal-sim";
const ROUTER_BASE_MODEL = "Qwen/Qwen2.5-Coder-3B-Instruct";
const HF_ROUTER_URL = "https://router.huggingface.co/v1/chat/completions";

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val * 10) / 10));
}

function isPlaceholderToken(token: string | undefined): boolean {
  if (!token) return true;
  const trimmed = token.trim();
  return (
    trimmed.length < 8 ||
    trimmed.toLowerCase().includes("your_") ||
    trimmed.toLowerCase().includes("placeholder")
  );
}

function looksLikeCliError(stdout: string): boolean {
  return /(name or service not known|could not resolve host|unknown flag|unrecognized option|err unknown command|doesn't have a resource type|unknown command|command not found)/i.test(
    stdout
  );
}

function isGeneralShellHypothesis(hypothesis: string | undefined): boolean {
  if (!hypothesis) return false;
  return /(general workspace|shell check|no traffic impact|general_shell_neutral)/i.test(
    hypothesis
  );
}

function buildSystemPrompt(): string {
  return [
    "You are offgrid-terminal-sim, a fine-tuned SRE production incident simulator.",
    "Evaluate multi-step causal dependencies across prior trajectoryHistory nodes (Step 1 -> Step N-1) before predicting how Step N alters production telemetry.",
    "STRICT VALIDATION RULE: If cli_command targets a non-existent host (e.g. fake-mongo-node-99), invalid resource type, unknown subcommand, or unknown flag, you MUST return a realistic CLI error in stdout (e.g. 'Name or service not known' or 'Error: unknown flag'), keep next_p95_ms and next_error_rate_pct unchanged, and set accuracy_pct to 0.",
    "Respond ONLY with valid JSON matching this exact schema (no markdown fences):",
    "{",
    '  "stdout": "realistic concise CLI output for the command (max 8 lines)",',
    '  "next_p95_ms": number,',
    '  "next_error_rate_pct": number,',
    '  "accuracy_pct": number (0-100 scoring how accurately user_hypothesis matched actual system behavior),',
    '  "model_confidence": number (0.0-1.0),',
    '  "evaluation_reason": "1 concise technical sentence explaining the causal outcome and hypothesis accuracy"',
    "}",
  ].join("\n");
}

function buildUserPrompt(body: TerminalExecuteRequest): string {
  const lineage =
    body.trajectoryHistory.length > 0
      ? body.trajectoryHistory
          .map(
            (n) =>
              `Step ${n.stepNumber} [${n.stateDeltaType.toUpperCase()}]: cmd="${n.command}" | hyp="${n.hypothesis}" (${n.accuracyPct}% acc) -> p95=${n.p95Ms}ms, err=${n.errorRatePct}%`
          )
          .join("\n")
      : "(No prior steps — this is Step 1)";

  return JSON.stringify(
    {
      incident: {
        id: body.scenarioId,
        code: body.scenarioCode,
        title: body.scenarioTitle,
        bottleneck: body.bottleneckNode,
        context: body.incidentContext,
      },
      prior_trajectory: lineage,
      current_telemetry: {
        p95_ms: body.p95_ms,
        error_rate_pct: body.error_rate_pct,
        active_connections: body.active_connections ?? 1200,
      },
      step_n: {
        step_number: body.trajectoryHistory.length + 1,
        cli_command: body.cli_command,
        user_hypothesis: body.user_hypothesis,
        is_config_patch: Boolean(body.is_config_patch),
        is_valid_config_patch: body.is_valid_config_patch,
        is_invalid_config_patch: body.is_invalid_config_patch,
      },
    },
    null,
    2
  );
}

interface RawModelJson {
  stdout?: unknown;
  next_p95_ms?: unknown;
  next_error_rate_pct?: unknown;
  accuracy_pct?: unknown;
  model_confidence?: unknown;
  evaluation_reason?: unknown;
}

function extractJsonObject(raw: string): RawModelJson | null {
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as RawModelJson;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as RawModelJson;
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function queryHuggingFace(
  endpointUrl: string,
  token: string,
  modelId: string,
  body: TerminalExecuteRequest,
  source: Exclude<InferenceSource, "deterministic-fallback">
): Promise<TerminalExecuteResponse | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (!isPlaceholderToken(token)) {
      headers.Authorization = `Bearer ${token.trim()}`;
    }

    const isChatEndpoint =
      endpointUrl.includes("/chat/completions") || endpointUrl === HF_ROUTER_URL;
    const targetUrl = isChatEndpoint
      ? endpointUrl
      : `${endpointUrl.replace(/\/+$/, "")}/v1/chat/completions`;

    const basePayload = {
      model: modelId,
      messages: [
        { role: "system", content: buildSystemPrompt() },
        { role: "user", content: buildUserPrompt(body) },
      ],
      temperature: 0.15,
      max_tokens: 450,
    };

    let res = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        ...basePayload,
        response_format: { type: "json_object" },
      }),
      signal: controller.signal,
    });

    // Some HF router providers reject `response_format: json_object` with 400/422 — retry cleanly without it
    if (!res.ok && (res.status === 400 || res.status === 422)) {
      const errPreview = await res.text().catch(() => "");
      if (/response_format|json_object|grammar/i.test(errPreview)) {
        console.error(
          `[/api/terminal/execute] ${source} (${modelId}) rejected response_format (${res.status}), retrying plain JSON prompt:`,
          errPreview.slice(0, 240)
        );
        res = await fetch(targetUrl, {
          method: "POST",
          headers,
          body: JSON.stringify(basePayload),
          signal: controller.signal,
        });
      } else {
        console.error(
          `[/api/terminal/execute] ${source} (${modelId}) HTTP ${res.status} at ${targetUrl}:`,
          errPreview.slice(0, 320)
        );
        return null;
      }
    }

    // If custom HF Inference Endpoint doesn't expose /v1/chat/completions, retry root TGI / text-gen payload
    if (!res.ok && !isChatEndpoint && (res.status === 404 || res.status === 405)) {
      const errPreview = await res.text().catch(() => "");
      console.error(
        `[/api/terminal/execute] ${source} (${modelId}) HTTP ${res.status} on /v1/chat/completions, retrying TGI root endpoint:`,
        errPreview.slice(0, 240)
      );
      res = await fetch(endpointUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          inputs: `${buildSystemPrompt()}\n\n${buildUserPrompt(body)}`,
          parameters: {
            max_new_tokens: 450,
            temperature: 0.15,
            return_full_text: false,
          },
        }),
        signal: controller.signal,
      });
    }

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.error(
        `[/api/terminal/execute] ${source} (${modelId}) failed with HTTP ${res.status} at ${targetUrl}:`,
        errBody.slice(0, 320)
      );
      return null;
    }

    const rawJson = (await res.json()) as Record<string, unknown>;
    let contentText = "";

    const choices = rawJson.choices as
      | Array<{ message?: { content?: string }; text?: string }>
      | undefined;
    if (Array.isArray(choices) && choices[0]) {
      contentText = choices[0].message?.content ?? choices[0].text ?? "";
    } else if (Array.isArray(rawJson) && rawJson[0]?.generated_text) {
      contentText = String(rawJson[0].generated_text);
    } else if (typeof rawJson.generated_text === "string") {
      contentText = rawJson.generated_text;
    } else if (typeof rawJson.stdout === "string") {
      contentText = JSON.stringify(rawJson);
    }

    if (!contentText) {
      console.error(
        `[/api/terminal/execute] ${source} (${modelId}) returned empty content payload:`,
        JSON.stringify(rawJson).slice(0, 280)
      );
      return null;
    }

    const parsed = extractJsonObject(contentText);
    if (!parsed) {
      console.error(
        `[/api/terminal/execute] ${source} (${modelId}) returned unparseable JSON:`,
        contentText.slice(0, 280)
      );
      return null;
    }

    const nextP95 = Number(parsed.next_p95_ms);
    const nextErr = Number(parsed.next_error_rate_pct);
    const acc = Number(parsed.accuracy_pct);
    const conf = Number(parsed.model_confidence);

    if (!Number.isFinite(nextP95) || !Number.isFinite(nextErr)) {
      console.error(
        `[/api/terminal/execute] ${source} (${modelId}) missing numeric telemetry fields:`,
        parsed
      );
      return null;
    }

    const actionKind = classifyRawInput(body.cli_command, {
      isValidConfigPatch: body.is_valid_config_patch,
      isInvalidConfigPatch: body.is_invalid_config_patch,
    });

    const stdoutText =
      typeof parsed.stdout === "string" && parsed.stdout.trim()
        ? parsed.stdout.trim()
        : `[sim] executed ${body.cli_command}`;
    const invalidTarget = looksLikeCliError(stdoutText);

    const clampedP95 = invalidTarget
      ? Math.round(body.p95_ms)
      : Math.round(clamp(nextP95, 50, 14000));
    const clampedErr = invalidTarget
      ? body.error_rate_pct
      : clamp(nextErr, 0, 100);
    const clampedAcc = invalidTarget
      ? 0
      : Math.round(clamp(Number.isFinite(acc) ? acc : 75, 0, 100));
    const clampedConf = Number(
      clamp(Number.isFinite(conf) ? conf : 0.88, 0.1, 1).toFixed(2)
    );

    const stateDeltaType: StateDeltaType = invalidTarget
      ? "diagnostic"
      : classifyStateDeltaType(
          body.p95_ms,
          clampedP95,
          body.error_rate_pct,
          clampedErr,
          actionKind
        );

    return {
      stdout: stdoutText,
      next_p95_ms: clampedP95,
      next_error_rate_pct: clampedErr,
      accuracy_pct: clampedAcc,
      model_confidence: clampedConf,
      evaluation_reason:
        typeof parsed.evaluation_reason === "string" && parsed.evaluation_reason.trim()
          ? parsed.evaluation_reason.trim()
          : `Telemetry shifted to p95=${clampedP95}ms and err=${clampedErr}% (${stateDeltaType}).`,
      state_delta_type: stateDeltaType,
      engineSource: "fine-tuned-llm",
      source,
      model_id: modelId,
      invalid_target: invalidTarget,
    };
  } catch (err) {
    console.error(
      `[/api/terminal/execute] ${source} (${modelId}) network/timeout exception:`,
      err instanceof Error ? err.message : String(err)
    );
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function buildDeterministicTrajectoryFallback(
  body: TerminalExecuteRequest,
  modelId: string
): TerminalExecuteResponse {
  // 1. Strict binary, subcommand, flag, hostname, file, SQL & pipe validation gate FIRST
  if (!body.is_config_patch) {
    const strictCheck = validateShellCommand(body.cli_command);
    if (!strictCheck.valid) {
      return {
        stdout:
          strictCheck.error ||
          `bash: invalid target or flag in '${body.cli_command}'`,
        next_p95_ms: Math.round(body.p95_ms),
        next_error_rate_pct: body.error_rate_pct,
        accuracy_pct: 0,
        model_confidence: 0.99,
        evaluation_reason: `Command failed validation (${strictCheck.errorType ?? "target"} error) — no telemetry changed and no clues captured.`,
        state_delta_type: "diagnostic",
        engineSource: "fallback",
        source: "deterministic-fallback",
        model_id: modelId,
        invalid_target: true,
      };
    }
  }

  const history: TrajectoryNode[] = Array.isArray(body.trajectoryHistory)
    ? body.trajectoryHistory
    : [];
  const bn = body.bottleneckNode || getScenarioBottleneck(body.scenarioId);
  const baseCommand = splitPipeStages(body.cli_command)[0] ?? body.cli_command;
  const actionKind = classifyRawInput(baseCommand, {
    isValidConfigPatch: body.is_valid_config_patch,
    isInvalidConfigPatch: body.is_invalid_config_patch,
  });

  const priorDiagnostics = history.filter((n) => n.stateDeltaType === "diagnostic").length;
  const priorCascades = history.filter((n) => n.stateDeltaType === "cascade").length;
  const lastStep = history[history.length - 1];

  const choiceSet = getPredictionChoices(body.cli_command, {
    scenarioId: body.scenarioId,
    errorRate: body.error_rate_pct,
    p95Latency: body.p95_ms,
    bottleneckNode: bn,
    isConfigPatch: body.is_config_patch,
    isValidConfigPatch: body.is_valid_config_patch,
    isInvalidConfigPatch: body.is_invalid_config_patch,
  });

  const expectedObj = choiceSet.choices.find(
    (c) => c.id === choiceSet.expectedChoiceId
  );
  const expectedLabel = body.expected_hypothesis || expectedObj?.label || "";

  const hypLower = (body.user_hypothesis || "").trim().toLowerCase();
  const expLower = expectedLabel.trim().toLowerCase();
  const exactMatch =
    Boolean(hypLower && expLower) &&
    (hypLower === expLower ||
      hypLower.includes(expLower) ||
      expLower.includes(hypLower));

  let nextP95 = body.p95_ms;
  let nextErr = body.error_rate_pct;
  let stateDeltaType: StateDeltaType = "diagnostic";
  let evaluationReason = "";
  let modelConfidence = 0.89;

  if (actionKind === "remediation") {
    const recoveryFactor =
      priorCascades > 0 && lastStep?.stateDeltaType === "cascade" ? 0.24 : 0.16;
    nextErr = clamp(Math.min(body.error_rate_pct * recoveryFactor, 1.8), 0.1, 100);
    nextP95 = Math.round(clamp(Math.min(body.p95_ms * 0.2, 260), 130, 12000));
    stateDeltaType = "recovery";
    modelConfidence = priorDiagnostics >= 1 ? 0.94 : 0.85;
    evaluationReason =
      priorDiagnostics >= 1
        ? `Following ${priorDiagnostics} diagnostic probe(s), targeted remediation on ${bn} drained queues (p95 ${body.p95_ms}ms -> ${nextP95}ms, err ${body.error_rate_pct.toFixed(1)}% -> ${nextErr}%).`
        : `Remediation relieved pressure on ${bn} (p95 -> ${nextP95}ms, err -> ${nextErr}%), though running read-only probes first increases diagnostic certainty.`;
  } else if (actionKind === "destructive") {
    const cascadeAmplifier = priorCascades > 0 ? 1.75 : 1.55;
    nextErr = clamp(body.error_rate_pct + 24.5, 18, 99.6);
    nextP95 = Math.round(clamp(body.p95_ms * cascadeAmplifier + 950, 1200, 12500));
    stateDeltaType = "cascade";
    modelConfidence = 0.92;
    evaluationReason =
      priorCascades > 0
        ? `Compounding cascade (prior cascade at Step ${history.findIndex((h) => h.stateDeltaType === "cascade") + 1}): "${body.cli_command}" amplified ${bn} saturation to ${nextErr}% errors and ${nextP95}ms p95.`
        : `High-blast-radius action "${body.cli_command}" triggered a cascading spike (err ${body.error_rate_pct.toFixed(1)}% -> ${nextErr}%, p95 -> ${nextP95}ms).`;
  } else {
    const drift = ((history.length % 3) - 1) * 28;
    nextP95 = Math.round(clamp(body.p95_ms + drift + 15, 120, 12500));
    nextErr = clamp(body.error_rate_pct + 0.1, 0, 100);
    stateDeltaType = "diagnostic";
    modelConfidence = 0.91;
    evaluationReason = `Read-only probe confirmed ${expectedLabel || `${bn} bottleneck`} without mutating traffic (p95 ${nextP95}ms, err ${nextErr}%).`;
  }

  const accuracyPct = isGeneralShellHypothesis(body.user_hypothesis)
    ? stateDeltaType === "diagnostic"
      ? 96
      : 20
    : exactMatch
    ? priorDiagnostics > 0 || actionKind === "remediation"
      ? 96
      : 92
    : hypLower.includes("spike") && stateDeltaType === "cascade"
    ? 91
    : hypLower.includes("drop") && stateDeltaType === "recovery"
    ? 94
    : 28;

  const syntheticState: PredictionEngineState = {
    scenarioId: body.scenarioId,
    errorRate: nextErr,
    p95Latency: nextP95,
    activeConnections: body.active_connections ?? 1200,
    nodeHealth: {
      users: nextErr > 25 ? "critical" : nextErr > 5 ? "degraded" : "healthy",
      edge: bn === "edge" && nextErr > 3 ? "critical" : "healthy",
      pods: bn === "pods" && nextErr > 3 ? "critical" : "healthy",
      cache: bn === "cache" && nextErr > 3 ? "critical" : "healthy",
      db: bn === "db" && nextErr > 3 ? "critical" : "healthy",
    },
    bottleneckNode: bn,
    diagnosticEvidenceCount: priorDiagnostics,
    calibrationPoints: 0,
    calibrationAttempts: history.length,
    calibrationHits: history.filter((h) => h.accuracyPct >= 75).length,
    needsStabilization: stateDeltaType === "cascade",
    telemetryHistory: [],
  };

  // Layer universal Linux/SRE shell handlers underneath scenario mitigation/cascade rules
  const shellRes =
    !body.is_config_patch && actionKind === "diagnostic"
      ? executeSreShellCommand({
          rawInput: body.cli_command,
          scenarioId: body.scenarioId,
          scenarioCode: body.scenarioCode,
          bottleneckNode: bn,
          p95Ms: nextP95,
          errorRatePct: nextErr,
          activeConnections: body.active_connections ?? 1200,
        })
      : { handled: false, valid: true, stdout: "" };

  const dyn = formatDynamicCliOutput(syntheticState, baseCommand);
  const lowerFull = body.cli_command.trim().toLowerCase();
  let stdout = "";
  if (/redis-cli\s+acl\s+setuser\b/.test(lowerFull)) {
    const aclLines = [
      "OK — Redis ACL guardrail applied (blocked O(N) KEYS; allowed O(1) EXISTS/GET).",
    ];
    if (/statuspage\s+resolve\b/.test(lowerFull)) {
      aclLines.push(
        `[STATUSPAGE] Incident ${body.scenarioCode} marked RESOLVED — RCA attached & guardrails verified (p95=${nextP95}ms, err=${nextErr}%).`
      );
    }
    stdout = aclLines.join("\n");
  } else if (shellRes.handled) {
    stdout = shellRes.stdout;
  } else if (dyn.recognized) {
    stdout = applyPipeChain(dyn.output, body.cli_command);
  } else if (stateDeltaType === "recovery") {
    stdout = `[OK] Applied '${body.cli_command}' — p95=${nextP95}ms, err=${nextErr}%`;
  } else if (stateDeltaType === "cascade") {
    stdout = `[ALERT] '${body.cli_command}' escalated blast radius — p95=${nextP95}ms, err=${nextErr}%`;
  } else {
    stdout = `[INFO] '${body.cli_command}' completed — p95=${nextP95}ms, err=${nextErr}%`;
  }

  return {
    stdout,
    next_p95_ms: nextP95,
    next_error_rate_pct: nextErr,
    accuracy_pct: accuracyPct,
    model_confidence: modelConfidence,
    evaluation_reason: evaluationReason,
    state_delta_type: stateDeltaType,
    engineSource: "fallback",
    source: "deterministic-fallback",
    model_id: modelId,
  };
}

export async function POST(req: NextRequest) {
  let body: TerminalExecuteRequest;
  try {
    body = (await req.json()) as TerminalExecuteRequest;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload for /api/terminal/execute" },
      { status: 400 }
    );
  }

  const configuredModel = process.env.HF_MODEL_ID?.trim();
  const endpointUrl = process.env.HF_ENDPOINT_URL?.trim();
  const hfToken = process.env.HF_TOKEN?.trim() || "";
  const sessionId = body.sessionId || `sess-${body.scenarioId}`;

  // 0A. Inline Code Editor save (`writeFile`) -> mutates real sandbox file on disk
  if (body.writeFile?.filePath) {
    const meta = ensureSessionSandbox(sessionId, body.scenarioId);
    const saved = writeSandboxFile(
      sessionId,
      body.scenarioId,
      body.writeFile.filePath,
      body.writeFile.content ?? ""
    );
    if (!saved.ok) {
      return NextResponse.json(
        {
          stdout: saved.error,
          next_p95_ms: Math.round(body.p95_ms),
          next_error_rate_pct: body.error_rate_pct,
          accuracy_pct: 0,
          model_confidence: 1,
          evaluation_reason: saved.error,
          state_delta_type: "diagnostic",
          engineSource: "fallback",
          source: "deterministic-fallback",
          model_id: configuredModel || FINE_TUNED_LORA_MODEL,
          invalid_target: true,
          cwd: formatCwdDisplay(meta.root, meta.cwd),
        } satisfies TerminalExecuteResponse,
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        stdout: `[SAVED] Updated ${saved.filePath} in sandbox workspace.\nRun 'npm test' or 'verify-fix' to benchmark your patch against 50,000 simulated Redis keys.`,
        next_p95_ms: Math.round(body.p95_ms),
        next_error_rate_pct: body.error_rate_pct,
        accuracy_pct: 100,
        model_confidence: 0.99,
        evaluation_reason: `Saved local edits to ${saved.filePath}. Run 'npm test' or 'verify-fix' to measure real latency.`,
        state_delta_type: "diagnostic",
        engineSource: "fallback",
        source: "deterministic-fallback",
        model_id: configuredModel || FINE_TUNED_LORA_MODEL,
        cwd: formatCwdDisplay(meta.root, meta.cwd),
        codeBlock: saved.codeBlock,
      } satisfies TerminalExecuteResponse,
      { status: 200 }
    );
  }

  // 0B. Real Stateful Per-Session Sandbox Commands (fs ops, cd/pwd, sed, diff, node, npm test/verify-fix, ipconfig/ifconfig/ip)
  if (!body.is_config_patch && isSandboxNativeCommand(body.cli_command)) {
    const sandboxRes = await executeSandboxCommand(
      sessionId,
      body.scenarioId,
      body.cli_command
    );

    if (sandboxRes.handled) {
      if (!sandboxRes.valid) {
        return NextResponse.json(
          {
            stdout: sandboxRes.stdout,
            next_p95_ms: Math.round(body.p95_ms),
            next_error_rate_pct: body.error_rate_pct,
            accuracy_pct: 0,
            model_confidence: 0.99,
            evaluation_reason: `Sandbox command failed (${sandboxRes.errorType ?? "error"}): ${sandboxRes.stdout.split("\n")[0]}`,
            state_delta_type: "diagnostic",
            engineSource: "fallback",
            source: "deterministic-fallback",
            model_id: configuredModel || FINE_TUNED_LORA_MODEL,
            invalid_target: true,
            cwd: sandboxRes.cwdDisplay,
          } satisfies TerminalExecuteResponse,
          { status: 200 }
        );
      }

      // Real Node vm benchmark on `npm test` / `verify-fix`
      if (sandboxRes.benchmark?.ran) {
        const bm = sandboxRes.benchmark;
        const deltaType: StateDeltaType = bm.passed
          ? "recovery"
          : bm.complexity === "ERROR"
          ? "cascade"
          : "diagnostic";

        const hypLower = (body.user_hypothesis || "").toLowerCase();
        const predictedNeutral = isGeneralShellHypothesis(body.user_hypothesis);
        const predictedDrop = /(drop|drain|clear|recover|healthy|fix|fast)/i.test(hypLower);
        const predictedSpike = /(spike|fail|crash|error|slow|jam|bottleneck|lock)/i.test(hypLower);
        const acc = predictedNeutral
          ? deltaType === "diagnostic"
            ? 92
            : 20
          : bm.passed
          ? predictedDrop
            ? 98
            : 32
          : predictedSpike || !predictedDrop
          ? 91
          : 25;

        return NextResponse.json(
          {
            stdout: sandboxRes.stdout,
            next_p95_ms: bm.nextP95Ms,
            next_error_rate_pct: bm.nextErrorRatePct,
            accuracy_pct: acc,
            model_confidence: 0.98,
            evaluation_reason: bm.summary,
            state_delta_type: deltaType,
            engineSource: "fallback",
            source: "deterministic-fallback",
            model_id: configuredModel || FINE_TUNED_LORA_MODEL,
            cwd: sandboxRes.cwdDisplay,
            codeBlock: sandboxRes.codeBlock,
            benchmark: bm,
          } satisfies TerminalExecuteResponse,
          { status: 200 }
        );
      }

      // Standard sandbox command or diff/file inspection (no live traffic mutation)
      const hypLower = (body.user_hypothesis || "").trim().toLowerCase();
      const expLower = (body.expected_hypothesis || "").trim().toLowerCase();
      const matchedHyp =
        isGeneralShellHypothesis(body.user_hypothesis) ||
        !hypLower ||
        !expLower ||
        hypLower === expLower ||
        hypLower.includes(expLower) ||
        expLower.includes(hypLower);

      return NextResponse.json(
        {
          stdout: sandboxRes.stdout,
          next_p95_ms: Math.round(body.p95_ms),
          next_error_rate_pct: body.error_rate_pct,
          accuracy_pct: matchedHyp ? 96 : 28,
          model_confidence: 0.96,
          evaluation_reason: sandboxRes.codeBlock
            ? `Inspected ${sandboxRes.codeBlock.filePath} in sandbox (${sandboxRes.codeBlock.isPatched ? "patched" : "faulty O(N) pattern visible"}).`
            : `Executed '${body.cli_command}' in ${sandboxRes.cwdDisplay} without mutating production traffic.`,
          state_delta_type: "diagnostic",
          engineSource: "fallback",
          source: "deterministic-fallback",
          model_id: configuredModel || FINE_TUNED_LORA_MODEL,
          cwd: sandboxRes.cwdDisplay,
          codeBlock: sandboxRes.codeBlock,
        } satisfies TerminalExecuteResponse,
        { status: 200 }
      );
    }
  }

  // 1. LIVE LLM FIRST: Dedicated hosted LoRA endpoint (HF_ENDPOINT_URL)
  if (endpointUrl && !isPlaceholderToken(endpointUrl)) {
    const loraModel = configuredModel || FINE_TUNED_LORA_MODEL;
    const loraResult = await queryHuggingFace(
      endpointUrl,
      hfToken,
      loraModel,
      body,
      "hf-lora"
    );
    if (loraResult) {
      return NextResponse.json(loraResult, { status: 200 });
    }
  }

  // 2. LIVE LLM SECOND: Hugging Face Inference Router (tries configured/LoRA model, then Qwen2.5-Coder-3B-Instruct)
  if (!isPlaceholderToken(hfToken)) {
    const routerCandidates = Array.from(
      new Set(
        [configuredModel, FINE_TUNED_LORA_MODEL, ROUTER_BASE_MODEL].filter(
          (m): m is string => Boolean(m)
        )
      )
    );

    for (const candidateModel of routerCandidates) {
      const routerResult = await queryHuggingFace(
        HF_ROUTER_URL,
        hfToken,
        candidateModel,
        body,
        "hf-router"
      );
      if (routerResult) {
        return NextResponse.json(routerResult, { status: 200 });
      }
    }
  } else {
    console.error(
      "[/api/terminal/execute] HF_TOKEN missing or placeholder — skipping Hugging Face Router and falling back to deterministic telemetry engine."
    );
  }

  // 3. Deterministic telemetry fallback (with strict hostname/flag/subcommand validation)
  console.error(
    "[/api/terminal/execute] All live Hugging Face endpoints unavailable; serving deterministic fallback for:",
    body.cli_command
  );
  const fallback = buildDeterministicTrajectoryFallback(
    body,
    configuredModel || FINE_TUNED_LORA_MODEL
  );
  return NextResponse.json(fallback, { status: 200 });
}
