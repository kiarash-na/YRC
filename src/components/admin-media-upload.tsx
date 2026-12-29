"use client";

import { useRef, useState } from "react";

import { MAX_IMAGE_BYTES, reelPlan, ShrinkError, shrinkPhoto, shrinkVideo, VIDEO_UPLOAD_LIMIT, whyShrink } from "@/lib/video-shrink";

/** Bigger originals than this aren't worth reading into the browser to shrink. */
const MAX_VIDEO_SOURCE_BYTES = 2 * 1024 * 1024 * 1024;

const megabytes = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`;

const isPhoto = (file: File) => file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name);

class UploadError extends Error {}
interface Stored {
  path: string;
  name: string;
  width?: number;
  height?: number;
  /** Of a clip, e.g. "avc1" (H.264). */
  codec?: string;
}

/** Sends the file to /api/media. A plain `fetch` can't tell how far it is. */
function sendFile(file: File, fileName: string, folder: string, onProgress: (percent: number) => void): Promise<Stored> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", `/api/media?${new URLSearchParams({ folder, name: fileName })}`);
    request.responseType = "json";
    request.setRequestHeader("content-type", "application/octet-stream");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => {
      const answer = request.response as (Partial<Stored> & { error?: string }) | null;
      if (request.status === 200 && answer?.path) resolve(answer as Stored);
      else reject(new UploadError(`${fileName} wasn't uploaded. ${answer?.error ?? "Try again."}`));
    };
    request.onerror = () => reject(new UploadError(`The upload of ${fileName} lost its connection. Check your connection and try again.`));
    request.onabort = () => reject(new UploadError(`The upload of ${fileName} was stopped.`));
    request.send(file);
  });
}

/**
 * Uploads into our media library (src/app/api/media/route.ts). `uploadImage`
 * takes images only; `uploadMedia` also takes videos. Both return the new
 * file's path, or null (with `error` set). `silentReel` is for the home page's
 * background reel: clips become small and lose their sound.
 */
export function useMediaUpload(folder: string, { silentReel = false } = {}) {
  const [progress, setProgress] = useState<number | null>(null);
  const [stage, setStage] = useState<"shrinking" | "uploading" | null>(null);
  const [error, showError] = useState<string | null>(null);
  // For callers that send several files: a later file starts with a clean slate.
  const latest = useRef<string | null>(null);
  const setError = (message: string | null) => {
    latest.current = message;
    showError(message);
  };

  async function send(file: File, fileName = file.name): Promise<Stored | null> {
    setProgress(0);
    setStage("uploading");
    try {
      return await sendFile(file, fileName, folder, setProgress);
    } catch (err) {
      console.error("Upload failed:", err);
      setError(err instanceof UploadError ? err.message : `Uploading ${fileName} failed. Try again.`);
      return null;
    } finally {
      setProgress(null);
      setStage(null);
    }
  }

  /** A photo the library takes: larger ones are made smaller in the browser first. */
  async function sendPhoto(file: File, fileName = file.name): Promise<Stored | null> {
    if (file.size <= MAX_IMAGE_BYTES) return send(file, fileName);
    setStage("shrinking");
    setProgress(0);
    const small = await shrinkPhoto(file);
    setStage(null);
    setProgress(null);
    if (small) return send(small, `${fileName.replace(/\.[^.]+$/, "")}.jpg`);
    setError(`${file.name} is over ${megabytes(MAX_IMAGE_BYTES)} and couldn't be made smaller here. Export a smaller version and try again.`);
    return null;
  }

  /**
   * A clip the library takes and browsers play: as it is, or re-encoded in the
   * browser (src/lib/video-shrink.ts). Null with `error` set when neither works.
   */
  async function uploadableVideo(file: File, fileName: string): Promise<{ file: File; fileName: string } | null> {
    if (file.size > MAX_VIDEO_SOURCE_BYTES) {
      setError(`${file.name} is ${megabytes(file.size)}. Trim it or export it at 1080p, then try again.`);
      return null;
    }
    // Can't it be looked at (its script didn't load)? Then it goes up as it is, and the server looks.
    const found = await whyShrink(file).catch(() => null);
    const why = silentReel ? "reel" : found;
    if (!why) return { file, fileName };
    // Can it go up as it is if re-encoding fails? The home page's reel has to play for everyone.
    const fits = file.size <= VIDEO_UPLOAD_LIMIT && found !== "container" && !(silentReel && found === "codec");
    setStage("shrinking");
    setProgress(0);
    try {
      const small = await shrinkVideo(file, setProgress, silentReel ? reelPlan : undefined);
      if (why === "size" && small.size >= file.size && fits) return { file, fileName };
      if (small.size > VIDEO_UPLOAD_LIMIT) throw new ShrinkError(`it's still ${megabytes(small.size)} after shrinking`);
      return { file: small, fileName: fileName.replace(/\.[^.]+$/, "") + ".mp4" };
    } catch (err) {
      if (fits) return { file, fileName };
      const reason = err instanceof ShrinkError ? err.message : "re-encoding it failed";
      setError(`${file.name} (${megabytes(file.size)}) can't go up as it is and couldn't be converted here: ${reason}. Export it as MP4 at 1080p or trim it, then try again.`);
      return null;
    } finally {
      setStage(null);
      setProgress(null);
    }
  }

  async function uploadImage(file: File) {
    setError(null);
    if (!isPhoto(file)) {
      setError("Choose an image file (JPG, PNG, WebP…).");
      return null;
    }
    return sendPhoto(file);
  }

  /**
   * Images or videos. Videos also get a poster frame (see capturePoster).
   * `fileName` overrides the name the library stores (e.g. without spaces).
   */
  async function uploadMedia(
    file: File,
    fileName = file.name,
  ): Promise<{
    path: string;
    name: string;
    type: "image" | "video";
    poster?: string;
    width?: number;
    height?: number;
  } | null> {
    setError(null);
    if (isPhoto(file)) {
      const result = await sendPhoto(file, fileName);
      return result && { ...result, type: "image" };
    }
    if (file.type.startsWith("video/") || /\.(mov|mp4|m4v|webm)$/i.test(file.name)) {
      const ready = await uploadableVideo(file, fileName);
      if (!ready) return null;
      const result = await send(ready.file, ready.fileName);
      if (!result) return null;
      const problems: string[] = [];
      if (result.codec && !/^avc[13]$/.test(result.codec)) {
        problems.push(`${file.name} is uploaded, but it isn't H.264 and couldn't be converted here: some browsers will only show its still image. Better export it as H.264 (iPhone: Settings, Camera, Formats, Most Compatible) and upload that.`);
      }
      // The still comes from the clip as sent: a shrunk MP4 decodes everywhere.
      const still = (await capturePoster(ready.file)) ?? (ready.file === file ? null : await capturePoster(file));
      const poster = still ? await send(still, fileName.replace(/\.[^.]+$/, "") + "-poster.jpg") : null;
      // The video is in; only its still is missing (the admin can add one).
      if (still && !poster) problems.push(`${file.name} is uploaded, but its poster image isn't. Add one by hand.`);
      if (problems.length) setError(problems.join(" "));
      return {
        ...result,
        type: "video",
        poster: poster?.path,
        // The library doesn't report a clip's size; its poster has the same shape.
        width: result.width ?? poster?.width,
        height: result.height ?? poster?.height,
      };
    }
    setError("Choose a photo or a video.");
    return null;
  }

  return {
    uploadImage,
    uploadMedia,
    progress,
    /** "shrinking" while a big clip is re-encoded, "uploading" while bytes go to the library. */
    stage,
    uploading: progress !== null,
    error,
    /** What went wrong with the file just sent, readable right after `await uploadMedia(…)`. */
    lastError: () => latest.current,
    clearError: () => setError(null),
  };
}

/**
 * A JPEG still from a video file, taken in the browser (≈0.5 s in, long side
 * ≤ 1280 px): the library makes no stills of clips, so the gallery needs a
 * real image. Null when the browser can't decode the clip
 * (e.g. HEVC in Chrome) — the admin can then paste a poster path.
 */
function capturePoster(file: File): Promise<File | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const done = (result: File | null) => {
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      video.load();
      resolve(result);
    };
    const timer = window.setTimeout(() => done(null), 15_000);
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onerror = () => {
      window.clearTimeout(timer);
      done(null);
    };
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(0.5, (video.duration || 1) / 3);
    };
    video.onseeked = () => {
      window.clearTimeout(timer);
      const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const context = canvas.getContext("2d");
      if (!context || !canvas.width) return done(null);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) =>
          done(
            blob
              ? new File([blob], `${file.name.replace(/\.[^.]+$/, "")}-poster.jpg`, { type: "image/jpeg" })
              : null,
          ),
        "image/jpeg",
        0.85,
      );
    };
    video.src = url;
  });
}
