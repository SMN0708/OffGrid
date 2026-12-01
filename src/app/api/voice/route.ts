import { NextRequest, NextResponse } from "next/server";
import { LANGUAGE_META, type LanguageCode } from "@/data/scenarios";

export const runtime = "nodejs";

// Calm, conversational premade voices per language.
// English defaults to Chris (iP95p4xoKVk53GoZ742B) with Eric (cjVigY5qzO86Huf0OWal) fallback.
const DEFAULT_VOICE_IDS: Record<LanguageCode, string> = {
  en: "iP95p4xoKVk53GoZ742B", // Chris — warm, natural conversational teammate voice
  hi: "iP95p4xoKVk53GoZ742B", // Chris — clear multilingual Hindi cadence
  kn: "EXAVITQu4vr4xnSDxMaL", // Sarah — natural multilingual Kannada cadence
};

const SECONDARY_EN_VOICE_ID = "cjVigY5qzO86Huf0OWal"; // Eric

interface VoiceRequestBody {
  text?: string;
  language?: LanguageCode;
  voiceId?: string;
}

function isPlaceholderValue(val: string | undefined): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  return (
    trimmed.length < 10 ||
    trimmed.toLowerCase().includes("your_") ||
    trimmed.toLowerCase().includes("placeholder")
  );
}

async function synthesizeWithElevenLabs(params: {
  apiKey: string;
  voiceId: string;
  modelId: "eleven_turbo_v2_5" | "eleven_multilingual_v2";
  text: string;
  language: LanguageCode;
}): Promise<{ ok: true; audio: ArrayBuffer; modelId: string } | { ok: false; status: number; detail: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(params.voiceId)}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": params.apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: params.text,
          model_id: params.modelId,
          ...(params.modelId === "eleven_turbo_v2_5"
            ? { language_code: params.language }
            : {}),
          voice_settings: {
            stability: 0.42,
            similarity_boost: 0.78,
            style: 0.05,
            use_speaker_boost: true,
          },
        }),
        signal: controller.signal,
      }
    );

    clearTimeout(timeout);

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return { ok: false, status: response.status, detail: detail.slice(0, 240) };
    }

    const audio = await response.arrayBuffer();
    return { ok: true, audio, modelId: params.modelId };
  } catch (err) {
    clearTimeout(timeout);
    return {
      ok: false,
      status: 0,
      detail: err instanceof Error ? err.message : "ElevenLabs request failed",
    };
  }
}

export async function POST(req: NextRequest) {
  let body: VoiceRequestBody;
  try {
    body = (await req.json()) as VoiceRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload for voice synthesis" },
      { status: 400 }
    );
  }

  const text = (body.text ?? "").trim().slice(0, 1200);
  const language: LanguageCode =
    body.language && body.language in LANGUAGE_META ? body.language : "en";
  const meta = LANGUAGE_META[language];

  if (!text) {
    return NextResponse.json(
      { error: "Missing required `text` field" },
      { status: 400 }
    );
  }

  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();

  // Emergency fallback only when API key is missing or placeholder
  if (isPlaceholderValue(apiKey)) {
    return NextResponse.json(
      {
        fallback: true,
        provider: "browser-fallback",
        reason: "ELEVENLABS_API_KEY not configured",
        language,
        langTag: meta.bcp47,
        text,
      },
      {
        status: 200,
        headers: { "X-Voice-Provider": "browser-fallback" },
      }
    );
  }

  const envVoiceId = isPlaceholderValue(process.env.ELEVENLABS_VOICE_ID)
    ? undefined
    : process.env.ELEVENLABS_VOICE_ID!.trim();
  const primaryVoiceId = body.voiceId?.trim() || envVoiceId || DEFAULT_VOICE_IDS[language];

  // English uses fast, natural eleven_turbo_v2_5 first, then falls back to eleven_multilingual_v2
  // (and secondary voice ID if needed). Hindi/Kannada use eleven_multilingual_v2 first.
  const attempts: {
    voiceId: string;
    modelId: "eleven_turbo_v2_5" | "eleven_multilingual_v2";
  }[] =
    language === "en"
      ? [
          { voiceId: primaryVoiceId, modelId: "eleven_turbo_v2_5" },
          { voiceId: primaryVoiceId, modelId: "eleven_multilingual_v2" },
          ...(primaryVoiceId !== SECONDARY_EN_VOICE_ID
            ? [
                {
                  voiceId: SECONDARY_EN_VOICE_ID,
                  modelId: "eleven_multilingual_v2" as const,
                },
              ]
            : []),
        ]
      : [
          { voiceId: primaryVoiceId, modelId: "eleven_multilingual_v2" },
          { voiceId: primaryVoiceId, modelId: "eleven_turbo_v2_5" },
        ];

  let lastFailure = { status: 0, detail: "Voice synthesis failed" };

  for (const attempt of attempts) {
    const result = await synthesizeWithElevenLabs({
      apiKey: apiKey!,
      voiceId: attempt.voiceId,
      modelId: attempt.modelId,
      text,
      language,
    });

    if (result.ok) {
      return new NextResponse(result.audio, {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Cache-Control": "no-store",
          "X-Voice-Provider": "elevenlabs",
          "X-Voice-Model": result.modelId,
          "X-Voice-Language": language,
        },
      });
    }

    lastFailure = { status: result.status, detail: result.detail };
    // Don't retry other voices/models on auth or quota exhaustion
    if (result.status === 401 || result.status === 429) {
      break;
    }
  }

  console.warn(
    `[OffGrid Voice] ElevenLabs failed (${lastFailure.status}): ${lastFailure.detail}`
  );

  return NextResponse.json(
    {
      fallback: true,
      provider: "browser-fallback",
      reason: `ElevenLabs returned ${lastFailure.status || "error"}`,
      detail: lastFailure.detail,
      language,
      langTag: meta.bcp47,
      text,
    },
    {
      status: 200,
      headers: { "X-Voice-Provider": "browser-fallback" },
    }
  );
}
