import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";

export const runtime = "nodejs";

interface CheckModelRequest {
  scenarioCode: string;
  question: string;
  answer: string;
  expectedConcepts: string[];
  idealExplanation: string;
}

function isPlaceholderKey(key: string | undefined): boolean {
  if (!key) return true;
  const trimmed = key.trim();
  return (
    trimmed.length < 10 ||
    trimmed.toLowerCase().includes("your_") ||
    trimmed.toLowerCase().includes("placeholder")
  );
}

function deterministicCheck(body: CheckModelRequest): {
  passed: boolean;
  feedback: string;
  source: "deterministic";
} {
  const cleaned = (body.answer || "").trim().toLowerCase();
  const words = cleaned.split(/\s+/).filter(Boolean);

  if (words.length < 4) {
    return {
      passed: false,
      feedback:
        "Write a full sentence (at least 4–5 words) explaining what caused the failure.",
      source: "deterministic",
    };
  }

  const hits = body.expectedConcepts.filter((kw) =>
    cleaned.includes(kw.toLowerCase())
  );

  // Pass if the student hits at least 2 distinct concept keywords (or 1 strong multi-word concept + >= 8 words)
  if (hits.length >= 2 || (hits.length >= 1 && words.length >= 8)) {
    return {
      passed: true,
      feedback: `Spot on! You connected the root cause (${hits.slice(0, 2).join(" + ")}). You're ready to apply the fix.`,
      source: "deterministic",
    };
  }

  const hintTerms = body.expectedConcepts.slice(0, 3).join(", ");
  return {
    passed: false,
    feedback: `Almost—mention the actual mechanism causing the outage (think about: ${hintTerms}).`,
    source: "deterministic",
  };
}

export async function POST(req: NextRequest) {
  let body: CheckModelRequest;
  try {
    body = (await req.json()) as CheckModelRequest;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload for /api/check-model" },
      { status: 400 }
    );
  }

  const answer = (body.answer ?? "").trim().slice(0, 500);
  if (!answer) {
    return NextResponse.json(
      {
        passed: false,
        feedback: "Type a 1-sentence explanation before applying the fix.",
        source: "deterministic",
      },
      { status: 200 }
    );
  }

  const fallback = deterministicCheck({ ...body, answer });
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (isPlaceholderKey(apiKey)) {
    return NextResponse.json(fallback, { status: 200 });
  }

  try {
    const ai = new GoogleGenAI({ apiKey: apiKey! });
    const prompt = `You are a friendly senior engineer mentoring a 1st-year CS student during an incident lab (${body.scenarioCode}).
Question asked: "${body.question}"
Reference root cause: "${body.idealExplanation}"
Student's 1-sentence answer: "${answer}"

Decide if the student demonstrates a genuine basic understanding of WHY the bug happens (be encouraging and accept plain-English analogies; reject empty guesses, gibberish, or completely wrong subsystems).

Return ONLY valid JSON:
{
  "passed": boolean,
  "feedback": "1 concise, encouraging sentence (max 22 words). If false, give a gentle hint without giving the full answer away."
}`;

    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 4500)
    );

    const geminiPromise = ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        temperature: 0.2,
      },
    });

    const response = await Promise.race([geminiPromise, timeoutPromise]);
    if (!response || !response.text) {
      return NextResponse.json(fallback, { status: 200 });
    }

    const parsed = JSON.parse(response.text.trim()) as {
      passed?: boolean;
      feedback?: string;
    };

    if (typeof parsed.passed === "boolean" && typeof parsed.feedback === "string") {
      return NextResponse.json(
        {
          passed: parsed.passed,
          feedback: parsed.feedback,
          source: "gemini",
        },
        { status: 200 }
      );
    }

    return NextResponse.json(fallback, { status: 200 });
  } catch {
    return NextResponse.json(fallback, { status: 200 });
  }
}
