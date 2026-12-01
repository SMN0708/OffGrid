import { NextRequest, NextResponse } from "next/server";
import {
  classifyRawInput,
  formatDynamicCliOutput,
  getPredictionChoices,
  getScenarioBottleneck,
  type PredictionEngineState,
} from "@/lib/predictionEngine";
import {
  classifyStateDeltaType,
  type InferenceSource,
  type StateDeltaType,
  type TerminalExecuteRequest,
  type TerminalExecuteResponse,
  type TrajectoryNode,
} from "@/lib/trajectory";

export const runtime = "nodejs";

const DEFAULT_HF_MODEL = "kiawebutkiawer/offgrid-terminal-sim";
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

function buildSystemPrompt(): string {
  return [
    "You are offgrid-terminal-sim, a fine-tuned SRE production incident simulator.",
    "Evaluate multi-step causal dependencies across the prior trajectoryHistory nodes (Step 1 -> Step N-1) before predicting how Step N alters production telemetry.",
    "Respond ONLY with valid JSON matching this exact schema:",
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
  const timeout = setTimeout(() => controller.abort(), 6500);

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

    const payload = {
      model: modelId,
      messages: [
        { role: "system", content: buildSystemPrompt() },
        { role: "user", content: buildUserPrompt(body) },
      ],
      temperature: 0.15,
      max_tokens: 420,
      response_format: { type: "json_object" },
    };

    let res = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    // If custom HF Inference Endpoint doesn't expose /v1/chat/completions, retry root TGI / text-gen payload
    if (!res.ok && !isChatEndpoint && (res.status === 404 || res.status === 405)) {
      res = await fetch(endpointUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          inputs: `${buildSystemPrompt()}\n\n${buildUserPrompt(body)}`,
          parameters: {
            max_new_tokens: 420,
            temperature: 0.15,
            return_full_text: false,
          },
        }),
        signal: controller.signal,
      });
    }

    if (!res.ok) return null;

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
      // Direct structured JSON response from custom endpoint
      contentText = JSON.stringify(rawJson);
    }

    if (!contentText) return null;

    const parsed = extractJsonObject(contentText);
    if (!parsed) return null;

    const nextP95 = Number(parsed.next_p95_ms);
    const nextErr = Number(parsed.next_error_rate_pct);
    const acc = Number(parsed.accuracy_pct);
    const conf = Number(parsed.model_confidence);

    if (!Number.isFinite(nextP95) || !Number.isFinite(nextErr)) {
      return null;
    }

    const actionKind = classifyRawInput(body.cli_command, {
      isValidConfigPatch: body.is_valid_config_patch,
      isInvalidConfigPatch: body.is_invalid_config_patch,
    });

    const clampedP95 = Math.round(clamp(nextP95, 50, 14000));
    const clampedErr = clamp(nextErr, 0, 100);
    const clampedAcc = Math.round(
      clamp(Number.isFinite(acc) ? acc : 75, 0, 100)
    );
    const clampedConf = Number(
      clamp(Number.isFinite(conf) ? conf : 0.88, 0.1, 1).toFixed(2)
    );

    const stateDeltaType: StateDeltaType = classifyStateDeltaType(
      body.p95_ms,
      clampedP95,
      body.error_rate_pct,
      clampedErr,
      actionKind
    );

    return {
      stdout:
        typeof parsed.stdout === "string" && parsed.stdout.trim()
          ? parsed.stdout.trim()
          : `[sim] executed ${body.cli_command} (p95=${clampedP95}ms, err=${clampedErr}%)`,
      next_p95_ms: clampedP95,
      next_error_rate_pct: clampedErr,
      accuracy_pct: clampedAcc,
      model_confidence: clampedConf,
      evaluation_reason:
        typeof parsed.evaluation_reason === "string" && parsed.evaluation_reason.trim()
          ? parsed.evaluation_reason.trim()
          : `Telemetry shifted to p95=${clampedP95}ms and err=${clampedErr}% (${stateDeltaType}).`,
      state_delta_type: stateDeltaType,
      source,
      model_id: modelId,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function buildDeterministicTrajectoryFallback(
  body: TerminalExecuteRequest,
  modelId: string
): TerminalExecuteResponse {
  const history: TrajectoryNode[] = Array.isArray(body.trajectoryHistory)
    ? body.trajectoryHistory
    : [];
  const bn = body.bottleneckNode || getScenarioBottleneck(body.scenarioId);
  const actionKind = classifyRawInput(body.cli_command, {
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
    // Causal lineage: if a prior cascade elevated load, remediation recovers strongly but reflects residual stabilization
    const recoveryFactor = priorCascades > 0 && lastStep?.stateDeltaType === "cascade" ? 0.24 : 0.16;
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

  // Score accuracy percentage based on hypothesis alignment
  const accuracyPct = exactMatch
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

  const dyn = formatDynamicCliOutput(syntheticState, body.cli_command);
  const stdout = dyn.recognized
    ? dyn.output
    : stateDeltaType === "recovery"
    ? `[OK] Applied '${body.cli_command}' — p95=${nextP95}ms, err=${nextErr}%`
    : stateDeltaType === "cascade"
    ? `[ALERT] '${body.cli_command}' escalated blast radius — p95=${nextP95}ms, err=${nextErr}%`
    : `[INFO] '${body.cli_command}' completed — p95=${nextP95}ms, err=${nextErr}%`;

  return {
    stdout,
    next_p95_ms: nextP95,
    next_error_rate_pct: nextErr,
    accuracy_pct: accuracyPct,
    model_confidence: modelConfidence,
    evaluation_reason: evaluationReason,
    state_delta_type: stateDeltaType,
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

  const modelId = process.env.HF_MODEL_ID?.trim() || DEFAULT_HF_MODEL;
  const endpointUrl = process.env.HF_ENDPOINT_URL?.trim();
  const hfToken = process.env.HF_TOKEN?.trim() || "";

  // 1. Try dedicated hosted LoRA adapter endpoint first if HF_ENDPOINT_URL is configured
  if (endpointUrl && !isPlaceholderToken(endpointUrl)) {
    const loraResult = await queryHuggingFace(
      endpointUrl,
      hfToken,
      modelId,
      body,
      "hf-lora"
    );
    if (loraResult) {
      return NextResponse.json(loraResult, { status: 200 });
    }
  }

  // 2. Fall back to Hugging Face Inference Router if HF_TOKEN is configured
  if (!isPlaceholderToken(hfToken)) {
    const routerResult = await queryHuggingFace(
      HF_ROUTER_URL,
      hfToken,
      modelId,
      body,
      "hf-router"
    );
    if (routerResult) {
      return NextResponse.json(routerResult, { status: 200 });
    }
  }

  // 3. Always succeed locally with multi-step causal telemetry fallback
  const fallback = buildDeterministicTrajectoryFallback(body, modelId);
  return NextResponse.json(fallback, { status: 200 });
}
