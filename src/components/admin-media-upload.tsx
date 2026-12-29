"use client";

import { ImageUp, LoaderCircle } from "lucide-react";
import { useId, useRef, useState } from "react";

import { Image } from "@/components/media";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

interface MediaUploadFieldProps {
  /** Form field name that receives the library path (e.g. "cover"). */
  name: string;
  label: string;
  defaultValue?: string;
  /** Library folder new uploads go into. */
  folder: string;
  required?: boolean;
  /** Told about every new path (typed or uploaded), for live previews. */
  onChange?: (path: string) => void;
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
  const [error, setError] = useState<string | null>(null);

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
    const why = silentReel ? "reel" : await whyShrink(file);
    if (!why) return { file, fileName };
    // Can it go up as it is if re-encoding fails?
    const fits = file.size <= VIDEO_UPLOAD_LIMIT && why !== "container";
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
      // The still comes from the clip as sent: a shrunk MP4 decodes everywhere.
      const still = (await capturePoster(ready.file)) ?? (ready.file === file ? null : await capturePoster(file));
      const poster = still ? await send(still, fileName.replace(/\.[^.]+$/, "") + "-poster.jpg") : null;
      // The video is in; only its still is missing (the admin can add one).
      if (still && !poster) setError(`${file.name} is uploaded, but its poster image isn't. Add one by hand.`);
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

/**
 * A library path with an upload button beside it. The path stays editable, so
 * existing media can still be referenced by hand.
 */
export function MediaUploadField({ name, label, defaultValue = "", folder, required, onChange }: MediaUploadFieldProps) {
  const inputId = useId();
  const statusId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [path, setPath] = useState(defaultValue);
  const [message, setMessage] = useState<string | null>(null);
  const { uploadImage, progress, stage, uploading, error } = useMediaUpload(folder);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setMessage(null);
    const result = await uploadImage(file);
    if (fileRef.current) fileRef.current.value = "";
    if (result) {
      setPath(result.path);
      onChange?.(result.path);
      setMessage(`Uploaded ${result.name}.`);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={inputId} className="text-caption font-medium">
        {label}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id={inputId}
          name={name}
          value={path}
          onChange={(e) => {
            setPath(e.target.value);
            onChange?.(e.target.value);
          }}
          required={required}
          placeholder={`${folder}/…`}
          aria-describedby={statusId}
          className="sm:flex-1"
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*,.heic,.heif"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-testid={`${name}-file`}
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        <Button
          type="button"
          variant="outline"
          className="gap-1.5"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
        >
          {uploading ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <ImageUp aria-hidden="true" />}
          {uploading ? `${stage === "shrinking" ? "Shrinking" : "Uploading"} ${progress ?? 0}%` : "Upload image"}
        </Button>
      </div>

      {uploading && (
        <div
          role="progressbar"
          aria-label="Upload progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress ?? 0}
          className="h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full bg-yrc-accent transition-[width]" style={{ width: `${progress}%` }} />
        </div>
      )}

      <p id={statusId} aria-live="polite" className="text-caption">
        {error ? (
          <span className="text-destructive">{error}</span>
        ) : message ? (
          <span className="text-green-700 dark:text-green-500">{message}</span>
        ) : (
          <span className="text-muted-foreground">Upload a new image or paste an existing library path.</span>
        )}
      </p>

      {path.startsWith("/") && (
        <div className="relative aspect-4/3 w-full max-w-60 overflow-hidden rounded-lg border border-border bg-muted">
          <Image key={path} src={path} alt="Cover preview" fill sizes="240px" className="object-cover" />
        </div>
      )}
    </div>
  );
}
