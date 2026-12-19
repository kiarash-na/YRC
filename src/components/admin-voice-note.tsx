"use client";

import { useEffect, useRef, useState } from "react";

import { transcribeAgentAudio } from "@/lib/actions/agent";
import { MAX_AUDIO_BYTES } from "@/lib/agent/attachments";

/**
 * Voice notes for the Agent chat: record in the browser (MediaRecorder, a
 * small speech-quality file), send it to the server to be transcribed, and
 * hand the words to the composer for the admin to check and send. Nothing
 * is recorded until the admin presses the mic (the browser asks for
 * microphone access then); /admin pages allow the microphone in their
 * Permissions-Policy (next.config.ts).
 */

/** Long enough for a full event brief; ~2.4 MB at 32 kbit/s. */
const MAX_SECONDS = 10 * 60;

/** Containers the browsers record in, in order of preference (Chrome/Firefox: webm/ogg, Safari: mp4). */
const TYPES = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"];

const EXTENSION: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a" };

export type TranscribeOutcome = { ok: true; text: string } | { ok: false; error: string };

/** Audio (a dropped file or a recording) → its words, via the server. */
export async function transcribeAudio(file: Blob, name = "voice-note.webm"): Promise<TranscribeOutcome> {
  if (file.size > MAX_AUDIO_BYTES) return { ok: false, error: "over 4 MB (about 15 minutes); record shorter notes" };
  const data = new FormData();
  data.set("file", file instanceof File ? file : new File([file], name, { type: file.type }));
  try {
    const result = await transcribeAgentAudio(data);
    return result.ok ? { ok: true, text: result.text } : result;
  } catch {
    return { ok: false, error: "the connection dropped; try again" };
  }
}

export type VoiceState = "idle" | "starting" | "recording" | "transcribing";

export function useVoiceNote({ onText, onError }: { onText: (text: string) => void; onError: (message: string) => void }) {
  const [state, setState] = useState<VoiceState>("idle");
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const discard = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const supported =
    typeof window !== "undefined" && typeof window.MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

  function clearTimer() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }

  // Leaving the page mid-recording releases the microphone.
  useEffect(
    () => () => {
      clearTimer();
      discard.current = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
    },
    [],
  );

  async function start() {
    if (state !== "idle") return;
    if (!supported) {
      onError("This browser can't record here. Record a voice memo on your phone and drop the file in instead.");
      return;
    }
    setState("starting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (error) {
      setState("idle");
      onError(
        error instanceof DOMException && error.name === "NotAllowedError"
          ? "Microphone access is blocked. Allow it for this site in the browser's settings, then try again."
          : "No microphone was found.",
      );
      return;
    }
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
    const chunks: Blob[] = [];
    discard.current = false;
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = async () => {
      clearTimer();
      stream.getTracks().forEach((t) => t.stop());
      recorder.current = null;
      if (discard.current) {
        setState("idle");
        return;
      }
      const type = (rec.mimeType || mimeType || "audio/webm").split(";")[0];
      const blob = new Blob(chunks, { type });
      if (blob.size < 1000) {
        setState("idle");
        onError("That recording was too short.");
        return;
      }
      setState("transcribing");
      const result = await transcribeAudio(blob, `voice-note.${EXTENSION[type] ?? "webm"}`);
      setState("idle");
      if (result.ok) onText(result.text);
      else onError(`The voice note wasn't transcribed: ${result.error}.`);
    };
    recorder.current = rec;
    rec.start(1000);
    setSeconds(0);
    setState("recording");
    const began = Date.now();
    timer.current = setInterval(() => {
      const elapsed = Math.floor((Date.now() - began) / 1000);
      setSeconds(elapsed);
      if (elapsed >= MAX_SECONDS && rec.state === "recording") rec.stop();
    }, 250);
  }

  function stop() {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  function cancel() {
    discard.current = true;
    stop();
  }

  return { state, seconds, supported, start, stop, cancel, maxSeconds: MAX_SECONDS };
}

export function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
