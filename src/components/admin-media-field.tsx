"use client";

import { FolderOpen, ImageUp, LoaderCircle } from "lucide-react";
import { useId, useRef, useState } from "react";

import { useMediaPicker } from "@/components/admin-media-library";
import { useMediaUpload } from "@/components/admin-media-upload";
import { Image } from "@/components/media";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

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
 * A library path with buttons to upload a photo or choose one from the library.
 * The path stays editable.
 */
export function MediaUploadField({ name, label, defaultValue = "", folder, required, onChange }: MediaUploadFieldProps) {
  const inputId = useId();
  const statusId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [path, setPath] = useState(defaultValue);
  const [message, setMessage] = useState<string | null>(null);
  const { pick, dialog } = useMediaPicker();
  const { uploadImage, progress, stage, uploading, error } = useMediaUpload(folder);

  async function choose() {
    const [picked] = await pick({ type: "image" });
    if (!picked) return;
    setPath(picked.path);
    onChange?.(picked.path);
    setMessage(null);
  }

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
        <Button type="button" variant="outline" className="gap-1.5" onClick={choose}>
          <FolderOpen aria-hidden="true" />
          Choose
        </Button>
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
          <span className="text-muted-foreground">Upload a new image or choose one from the library.</span>
        )}
      </p>

      {path.startsWith("/") && (
        <div className="relative aspect-4/3 w-full max-w-60 overflow-hidden rounded-lg border border-border bg-muted">
          <Image key={path} src={path} alt="Cover preview" fill sizes="240px" className="object-cover" />
        </div>
      )}
      {dialog}
    </div>
  );
}
