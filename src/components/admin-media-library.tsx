"use client";

import { Check, ChevronRight, Copy, Film, Folder, LoaderCircle, Search, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";

import { useRunAction } from "@/components/admin-action-form";
import { useMediaUpload } from "@/components/admin-media-upload";
import { Image, Video } from "@/components/media";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { browseLibrary, removeFromLibrary } from "@/lib/actions/media";
import type { LibraryFile, LibraryView } from "@/lib/media-library";
import { cn } from "@/lib/utils";

/*
 * Our media library (docs/system/media.md): folders, search, upload into the
 * open folder, choosing files (in the picker), and copying a path or removing a
 * file (on /admin/media). The server refuses to remove what is still used.
 */

export interface PickedMedia {
  /** Library path, e.g. /YRC/Home/photo.jpg */
  path: string;
  type: "image" | "video";
}

interface PickOptions {
  multiple?: boolean;
  /** Only these can be chosen. */
  type?: "image" | "video";
  /** Folder the library opens in. */
  folder?: string;
}

const ROOT = "/YRC";
/** The most files one choice takes. */
const MOST = 16;

const sizeLabel = (bytes: number) =>
  bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} kB`;

interface LibraryProps extends PickOptions {
  /** With it, files can be chosen. */
  onPick?: (picked: PickedMedia[]) => void;
}

export function MediaLibrary({ onPick, multiple = false, type, folder: start = ROOT }: LibraryProps) {
  const [folder, setFolder] = useState(start);
  const [search, setSearch] = useState("");
  const [asked, setAsked] = useState("");
  const [answer, setAnswer] = useState<{ of: string; view: LibraryView | null; error?: string } | null>(null);
  const [version, setVersion] = useState(0);
  const [picked, setPicked] = useState<LibraryFile[]>([]);
  const [added, setAdded] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { uploadMedia, progress, stage, lastError } = useMediaUpload(folder);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Asks once typing pauses.
  useEffect(() => {
    const timer = window.setTimeout(() => setAsked(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const question = `${folder}\n${asked}\n${version}`;
  useEffect(() => {
    let current = true;
    browseLibrary(folder, asked)
      .then((result) => {
        if (current) setAnswer(result.ok ? { of: question, view: result.view } : { of: question, view: null, error: result.error });
      })
      .catch(() => current && setAnswer({ of: question, view: null, error: "The library didn't answer. Try again." }));
    return () => {
      current = false;
    };
  }, [folder, asked, question]);

  const loading = answer?.of !== question;
  // Never the last folder's list under the new folder's name: a second click would go astray.
  const view = answer?.of.startsWith(`${folder}\n`) ? answer.view : null;
  const files = (view?.files ?? []).filter((file) => !type || file.type === type);
  const steps = folder.split("/").filter(Boolean);

  const open = (path: string) => {
    setFolder(path);
    setSearch("");
    setAsked("");
    setAdded(null);
    setProblems([]);
  };

  const choose = (file: LibraryFile) => {
    if (!multiple) return onPick?.([{ path: file.path, type: file.type }]);
    setPicked((list) =>
      list.some((p) => p.path === file.path) ? list.filter((p) => p.path !== file.path) : list.length < MOST ? [...list, file] : list,
    );
  };

  async function upload(chosen: FileList | null) {
    if (!chosen?.length) return;
    setBusy(true);
    setAdded(null);
    setProblems([]);
    let count = 0;
    const failed: string[] = [];
    for (const file of Array.from(chosen)) {
      if (await uploadMedia(file)) count += 1;
      const problem = lastError();
      if (problem) failed.push(problem);
    }
    setProblems(failed);
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
    if (count) {
      setAdded(`Added ${count} file${count === 1 ? "" : "s"}.`);
      setVersion((n) => n + 1);
    }
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-48">
          <span className="sr-only">Search in this folder</span>
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search in this folder" className="pl-8" />
        </label>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept="image/*,video/*,.heic,.heif,.mov"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="library-files"
          onChange={(e) => upload(e.target.files)}
        />
        <Button type="button" variant="outline" className="gap-1.5" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Upload aria-hidden="true" />}
          {busy ? `${stage === "shrinking" ? "Shrinking" : "Uploading"} ${progress ?? 0}%` : "Upload here"}
        </Button>
      </div>

      <nav aria-label="Folder" className="flex flex-wrap items-center gap-0.5 text-sm">
        {steps.map((step, i) => (
          <span key={i} className="flex min-w-0 items-center gap-0.5">
            {i > 0 && <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="max-w-52 px-1.5"
              aria-current={i === steps.length - 1 ? "page" : undefined}
              onClick={() => open(`/${steps.slice(0, i + 1).join("/")}`)}
            >
              <span className="truncate">{step}</span>
            </Button>
          </span>
        ))}
        {loading && <LoaderCircle className="ml-1 size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
      </nav>

      <div aria-live="polite" className={cn("flex flex-col gap-1 text-sm", !(problems.length || answer?.error || added) && "sr-only")}>
        {added && <p>{added}</p>}
        {[...problems, ...(answer?.error ? [answer.error] : [])].map((problem, i) => (
          <p key={i} className="text-destructive">
            {problem}
          </p>
        ))}
      </div>

      <div className={cn("flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-0.5", loading && "opacity-60")}>
        {view && view.folders.length > 0 && (
          <ul className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2 lg:grid-cols-3" aria-label="Folders">
            {view.folders.map((name) => (
              <li key={name} className="min-w-0">
                <Button type="button" variant="outline" className="w-full justify-start gap-2" onClick={() => open(`${folder}/${name}`)}>
                  <Folder aria-hidden="true" />
                  <span className="truncate">{name}</span>
                </Button>
              </li>
            ))}
          </ul>
        )}
        {files.length > 0 && (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" aria-label="Files">
            {files.map((file) => {
              const chosen = picked.some((p) => p.path === file.path);
              const tile = <Tile file={file} chosen={chosen} />;
              const box = "block w-full min-w-0 rounded-lg border p-1.5 text-left";
              return (
                <li key={file.path} className="min-w-0">
                  {onPick ? (
                    <button
                      type="button"
                      aria-pressed={multiple ? chosen : undefined}
                      onClick={() => choose(file)}
                      className={cn(box, "outline-none focus-visible:ring-3 focus-visible:ring-ring/50", chosen ? "border-foreground" : "border-border hover:border-foreground/40")}
                    >
                      {tile}
                    </button>
                  ) : (
                    <div className={cn(box, "border-border")}>
                      {tile}
                      <FileButtons file={file} onRemoved={() => setVersion((n) => n + 1)} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {view && !files.length && (asked || !view.folders.length) && (
          <p className="py-8 text-center text-sm text-muted-foreground">{asked ? `Nothing called “${asked}” in this folder.` : "This folder is empty."}</p>
        )}
        {view?.more && <p className="text-center text-sm text-muted-foreground">These are the newest 200. Search to find older ones.</p>}
      </div>

      {onPick && multiple && (
        <div className="flex items-center justify-end gap-3 border-t border-border pt-3">
          <span className="text-sm text-muted-foreground">{picked.length} chosen</span>
          <Button type="button" disabled={!picked.length} onClick={() => onPick(picked.map(({ path, type: kind }) => ({ path, type: kind })))}>
            Add
          </Button>
        </div>
      )}
    </div>
  );
}

/** Copy the path, or take the file down (asks first). */
function FileButtons({ file, onRemoved }: { file: LibraryFile; onRemoved: () => void }) {
  const run = useRunAction();
  const [asking, setAsking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [removing, startRemoving] = useTransition();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(file.path);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this path:", file.path);
    }
  };
  const remove = () => {
    setAsking(false);
    startRemoving(async () => {
      const result = await run(() => removeFromLibrary(file.path));
      if (result.ok) onRemoved();
    });
  };

  return (
    <div className="mt-1 flex items-center justify-between">
      <Button type="button" variant="ghost" size="sm" className="gap-1 px-1.5 text-xs" onClick={copy}>
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copied ? "Copied" : "Copy path"}
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" disabled={removing} aria-label={`Remove ${file.name}`} onClick={() => setAsking(true)}>
        {removing ? <LoaderCircle className="animate-spin" /> : <Trash2 className="text-destructive" />}
      </Button>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="break-all">Remove {file.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              It is deleted for good, with every size of it. This can&apos;t be undone. Browsers that have already shown it can keep it for up to a day. A photo or video from before 29 December 2026 also has to be deleted at ImageKit.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 sm:h-8">Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" className="h-11 sm:h-8" onClick={remove}>
              Remove for good
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Tile({ file, chosen }: { file: LibraryFile; chosen: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <span className="relative block aspect-4/3 overflow-hidden rounded-md bg-muted">
        {failed ? (
          <span className="flex h-full items-center justify-center text-muted-foreground">
            <Film className="size-6" aria-hidden="true" />
          </span>
        ) : file.type === "image" ? (
          <Image src={file.path} alt="" fill sizes="200px" className="object-cover" onError={() => setFailed(true)} />
        ) : (
          <Video
            src={file.path}
            muted
            playsInline
            preload="metadata"
            tabIndex={-1}
            aria-hidden="true"
            onError={() => setFailed(true)}
            className="absolute inset-0 size-full object-cover"
          />
        )}
        {file.type === "video" && (
          <span className="absolute top-1.5 left-1.5 rounded bg-black/65 p-1 text-white">
            <Film className="size-3" aria-hidden="true" />
          </span>
        )}
        {chosen && (
          <span className="absolute top-1.5 right-1.5 rounded-full bg-foreground p-1 text-background">
            <Check className="size-3" aria-hidden="true" />
          </span>
        )}
      </span>
      <span className="mt-1.5 block truncate text-xs font-medium" title={file.name}>
        {file.name}
      </span>
      <span className="block text-xs text-muted-foreground">
        {file.type === "video" ? "Video · " : ""}
        {sizeLabel(file.size)}
      </span>
    </>
  );
}

/**
 * The library as a dialog. `pick` opens it and gives the chosen files (none
 * when it is closed); put `dialog` somewhere on the page.
 */
export function useMediaPicker(): { pick: (options?: PickOptions) => Promise<PickedMedia[]>; dialog: ReactNode } {
  const [options, setOptions] = useState<PickOptions | null>(null);
  const answer = useRef<((picked: PickedMedia[]) => void) | null>(null);

  const finish = useCallback((picked: PickedMedia[]) => {
    answer.current?.(picked);
    answer.current = null;
    setOptions(null);
  }, []);
  const pick = useCallback(
    (wanted: PickOptions = {}) =>
      new Promise<PickedMedia[]>((resolve) => {
        answer.current?.([]);
        answer.current = resolve;
        setOptions(wanted);
      }),
    [],
  );

  return {
    pick,
    dialog: (
      <Dialog open={options !== null} onOpenChange={(open) => !open && finish([])}>
        {options && (
          <DialogContent className="yrc-admin flex h-[min(46rem,calc(100dvh-2rem))] flex-col sm:max-w-3xl">
            <DialogTitle className="pr-10">
              {options.multiple ? "Choose from the library" : `Choose a ${options.type === "video" ? "video" : options.type === "image" ? "photo" : "file"}`}
            </DialogTitle>
            <MediaLibrary {...options} onPick={finish} />
          </DialogContent>
        )}
      </Dialog>
    ),
  };
}
