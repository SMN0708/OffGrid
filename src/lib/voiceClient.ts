import { LANGUAGE_META, type LanguageCode } from "@/data/scenarios";

export type VoiceProviderState =
  | "idle"
  | "loading"
  | "elevenlabs"
  | "browser-speech"
  | "text-fallback";

export interface VoicePlaybackCallbacks {
  onStateChange: (state: VoiceProviderState, note?: string) => void;
  onEnd: () => void;
}

class VoiceController {
  private currentAudio: HTMLAudioElement | null = null;
  private textTimer: ReturnType<typeof setTimeout> | null = null;
  private audioCache = new Map<string, string>();
  private requestSeq = 0;

  stop(): void {
    this.requestSeq += 1;
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
      this.currentAudio = null;
    }
    if (this.textTimer) {
      clearTimeout(this.textTimer);
      this.textTimer = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore synthesis cancel errors
      }
    }
  }

  async speak(
    text: string,
    language: LanguageCode,
    callbacks: VoicePlaybackCallbacks
  ): Promise<void> {
    this.stop();
    const mySeq = this.requestSeq;
    const cacheKey = `${language}:${text}`;

    // Replay cached ElevenLabs audio immediately if available
    const cachedUrl = this.audioCache.get(cacheKey);
    if (cachedUrl) {
      await this.playAudioUrl(cachedUrl, "ElevenLabs Voice", mySeq, callbacks);
      return;
    }

    callbacks.onStateChange("loading", "Synthesizing voice...");

    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, language }),
      });

      if (mySeq !== this.requestSeq) return;

      const contentType = res.headers.get("content-type") || "";
      if (res.ok && contentType.includes("audio/")) {
        const blob = await res.blob();
        if (mySeq !== this.requestSeq) return;

        const url = URL.createObjectURL(blob);
        this.audioCache.set(cacheKey, url);
        const modelHeader = res.headers.get("x-voice-model");
        const note = modelHeader
          ? `ElevenLabs (${modelHeader})`
          : "ElevenLabs Voice";

        await this.playAudioUrl(url, note, mySeq, callbacks);
        return;
      }

      // Silent emergency fallback only when API key is missing or ElevenLabs returns an error
      this.speakWithEmergencyFallback(text, language, callbacks);
    } catch {
      if (mySeq !== this.requestSeq) return;
      this.speakWithEmergencyFallback(text, language, callbacks);
    }
  }

  private async playAudioUrl(
    url: string,
    note: string,
    seq: number,
    callbacks: VoicePlaybackCallbacks
  ): Promise<void> {
    if (seq !== this.requestSeq) return;
    const audio = new Audio(url);
    this.currentAudio = audio;

    audio.onended = () => {
      if (seq !== this.requestSeq) return;
      callbacks.onStateChange("idle");
      callbacks.onEnd();
    };
    audio.onerror = () => {
      if (seq !== this.requestSeq) return;
      callbacks.onStateChange("idle");
      callbacks.onEnd();
    };

    try {
      await audio.play();
      if (seq !== this.requestSeq) {
        audio.pause();
        return;
      }
      callbacks.onStateChange("elevenlabs", note);
    } catch {
      // Browser blocked autoplay before user gesture — stay idle instead of falling back to robotic speech
      if (seq !== this.requestSeq) return;
      this.currentAudio = null;
      callbacks.onStateChange("idle", "Click Listen to play audio");
      callbacks.onEnd();
    }
  }

  private speakWithEmergencyFallback(
    text: string,
    language: LanguageCode,
    callbacks: VoicePlaybackCallbacks
  ): void {
    const meta = LANGUAGE_META[language];

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        const synth = window.speechSynthesis;
        synth.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = meta.bcp47;
        utterance.rate = language === "en" ? 1.0 : 0.96;

        const voices = synth.getVoices();
        const langPrefix = meta.bcp47.split("-")[0].toLowerCase();
        const matched =
          voices.find((v) => v.lang.toLowerCase() === meta.bcp47.toLowerCase()) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
        if (matched) {
          utterance.voice = matched;
        }

        let started = false;
        utterance.onstart = () => {
          started = true;
          callbacks.onStateChange("browser-speech", "Emergency browser voice");
        };
        utterance.onend = () => {
          callbacks.onStateChange("idle");
          callbacks.onEnd();
        };
        utterance.onerror = () => {
          this.triggerTextFallback(text, callbacks);
        };

        synth.speak(utterance);

        setTimeout(() => {
          if (!started && !synth.speaking) {
            this.triggerTextFallback(text, callbacks);
          }
        }, 700);
        return;
      } catch {
        // fall through to text fallback
      }
    }

    this.triggerTextFallback(text, callbacks);
  }

  private triggerTextFallback(
    text: string,
    callbacks: VoicePlaybackCallbacks
  ): void {
    callbacks.onStateChange("text-fallback", "Live Text Dispatch");
    const durationMs = Math.min(9000, Math.max(3200, text.length * 40));
    this.textTimer = setTimeout(() => {
      callbacks.onStateChange("idle");
      callbacks.onEnd();
    }, durationMs);
  }
}

export const voiceController = new VoiceController();
