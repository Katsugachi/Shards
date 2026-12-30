/** Collect shards from files, photos, the camera or pasted text, then rebuild. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "@/components/expressive/alert";
import { Button } from "@/components/expressive/button";
import { Card } from "@/components/expressive/card";
import { Dialog, DialogActions, DialogContent, DialogDescription, DialogTitle } from "@/components/expressive/dialog";
import { FileUpload } from "@/components/expressive/file-upload";
import { LinearProgress } from "@/components/expressive/progress";
import { Shape } from "@/components/expressive/shape";
import { useSnackbar } from "@/components/expressive/snackbar";
import { TextField } from "@/components/expressive/text-field";
import { type Bytes, equalBytes, formatSize, setLabel } from "@/lib/shards/bytes";
import { unlockInWorker } from "@/lib/shards/client";
import { codesToShards, readQrImage } from "@/lib/shards/codes";
import { MAX_FILE_BYTES } from "@/lib/shards/constants";
import { download } from "@/lib/shards/download";
import { type Shard, parseShard, sameSet } from "@/lib/shards/format";
import type { Recovered } from "@/lib/shards/vault";
import { cn } from "@/utils/cn";
import { Icon, shardShape, shardTone } from "./Glyphs";
import { ScanDialog } from "./ScanDialog";
import { useReducedMotion } from "@/lib/expressive/use-reduced-motion";
import { TIMING, glide, type StageState } from "./stage-state";

/* ----------------------------------------------------------------- state -- */

/**
 * Owns the collected shards. It lives above the view so the stage can react to
 * it and nothing is lost when switching between Split and Recover.
 */
export function useRecovery() {
  const [shards, setShards] = useState<{ shard: Shard; bytes: Bytes }[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [recovered, setRecovered] = useState<Recovered | null>(null);
  const [working, setWorking] = useState(false);
  // A ref mirrors the list so several files arriving at once don't race.
  const held = useRef<typeof shards>([]);
  const queue = useRef(Promise.resolve());
  // Bumped on reset so that late results from an old round are ignored.
  const round = useRef(0);

  const problem = (message: string) => setProblems((list) => [...new Set([...list, message])].slice(-4));

  /** Checks one candidate shard and adds it, or explains why not. */
  function add(bytes: Bytes, source: string) {
    const from = round.current;
    queue.current = queue.current.then(async () => {
      try {
        const shard = await parseShard(bytes);
        if (from !== round.current) return;
        const first = held.current[0]?.shard;
        if (first && !sameSet(first, shard)) {
          problem(`${source} belongs to set ${setLabel(shard.setId)}, not ${setLabel(first.setId)}.`);
          return;
        }
        const twin = held.current.find((h) => h.shard.index === shard.index);
        if (twin) {
          if (!equalBytes(twin.bytes, bytes)) problem(`${source} conflicts with the shard ${shard.index} already added.`);
          else problem(`Shard ${shard.index} is already here.`);
          return;
        }
        held.current = [...held.current, { shard, bytes }];
        setShards(held.current);
      } catch (reason) {
        problem(`${source}: ${reason instanceof Error ? reason.message : "Couldn’t be read."}`);
      }
    });
  }

  function remove(index: number) {
    round.current++;
    held.current = held.current.filter((h) => h.shard.index !== index);
    setShards(held.current);
    setRecovered(null);
    setProblems([]);
    setWorking(false);
  }

  function reset() {
    round.current++;
    held.current = [];
    setShards([]);
    setProblems([]);
    setRecovered(null);
    setWorking(false);
  }

  const needed = shards[0]?.shard.k ?? 0;

  // Open automatically as soon as there are enough (and again if more arrive
  // after a failed attempt).
  useEffect(() => {
    if (!needed || shards.length < needed || recovered) return;
    const from = round.current;
    let stale = false;
    setWorking(true);
    Promise.all([
      unlockInWorker(shards.map((s) => s.bytes)),
      // Give the last shard time to land before the pieces fuse.
      new Promise((done) => setTimeout(done, TIMING.land + 300)),
    ]).then(
      ([result]) => {
        if (stale || from !== round.current) return;
        setRecovered(result);
        setProblems(result.rejected.map((i) => `Shard ${i} didn’t match the others and was ignored.`));
        setWorking(false);
      },
      (reason: Error) => {
        if (stale || from !== round.current) return;
        problem(reason.message);
        setWorking(false);
      },
    );
    return () => {
      stale = true;
    };
  }, [shards, needed, recovered]);

  return { shards, needed, problems, recovered, working, add, addProblem: problem, remove, reset, clearProblems: () => setProblems([]) };
}

export type Recovery = ReturnType<typeof useRecovery>;

export function recoverStage({ shards, needed, recovered }: Recovery): StageState {
  return {
    mode: recovered ? "whole" : "gather",
    count: Math.max(needed || 3, shards.length),
    filled: shards.map((s) => s.shard.index - 1),
    icon: recovered?.meta.kind ?? "file",
  };
}

/* ------------------------------------------------------------------ view -- */

export function RecoverView({ recovery }: { recovery: Recovery }) {
  const { shards, needed, problems, recovered, working } = recovery;
  const [scanning, setScanning] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [round, setRound] = useState(0);
  const handled = useRef(new Set<string>());

  const missing = Math.max(needed - shards.length, 0);
  const summary = !needed
    ? "Add any shard to see how many you need."
    : missing
      ? `${missing} more to go. Set ${setLabel(shards[0].shard.setId)}.`
      : "All here.";

  /** Takes a .shard file, or a photo / screenshot of QR cards. */
  async function addFile(file: File) {
    try {
      if (file.type.startsWith("image/")) {
        const found = (await readQrImage(file)).flatMap(codesToShards);
        if (!found.length) recovery.addProblem(`No shard QR code found in ${file.name}.`);
        found.forEach((bytes) => recovery.add(bytes, file.name));
      } else {
        recovery.add(new Uint8Array(await file.arrayBuffer()), file.name);
      }
    } catch {
      recovery.addProblem(`${file.name} couldn’t be read.`);
    }
  }

  function addText(text: string, source: string) {
    const found = codesToShards(text);
    if (!found.length) recovery.addProblem(`${source} doesn’t contain a shard code.`);
    found.forEach((bytes) => recovery.add(bytes, source));
  }

  function startOver() {
    recovery.reset();
    handled.current.clear();
    setScanning(false);
    setPasting(false);
    setRound((r) => r + 1);
  }

  if (recovered) return <Opened recovered={recovered} problems={problems} onStartOver={startOver} />;

  return (
    <div className="flex flex-col gap-4 lg:flex-1 lg:gap-6">
      <FileUpload
        key={round}
        label="Shards"
        className={cn(!shards.length && "lg:flex-1 lg:[&>button]:flex-1 lg:[&>button]:justify-center")}
        description=".shard files, or photos of QR cards"
        accept=".shard,image/*"
        multiple
        hideList
        maxSize={MAX_FILE_BYTES}
        labels={{ drop: "Drop shards here", choose: "Choose shards" }}
        onItemsChange={(items) => {
          for (const item of items) {
            if (handled.current.has(item.id)) continue;
            handled.current.add(item.id);
            void addFile(item.file);
          }
        }}
      />

      <div className="grid grid-cols-2 gap-2">
        <Button variant="tonal" icon={<Icon name="camera" />} onClick={() => setScanning(true)}>
          Scan cards
        </Button>
        <Button variant="tonal" icon={<Icon name="paste" />} onClick={() => setPasting(true)}>
          Paste code
        </Button>
      </div>

      <p className="text-body-medium text-on-surface-variant" aria-live="polite">
        {summary}
      </p>

      {working && <LinearProgress wavy value={null} aria-label="Opening" />}

      {problems.map((message) => (
        <Alert key={message} type="error">
          {message}
        </Alert>
      ))}

      {shards.length > 0 && (
        <ul className="flex flex-col gap-2">
          {shards.map(({ shard, bytes }) => (
            <li key={shard.index} className="transition-[opacity,translate] spring-spatial-default starting:translate-y-3 starting:opacity-0">
              <Card variant="filled" shape="large" className="flex-row items-center gap-3 bg-surface-container-low py-2 ps-3 pe-2">
                <Shape name={shardShape(shard.index - 1)} className={cn("size-9", shardTone(shard.index - 1))} />
                <span className="flex-1">
                  <span className="block text-title-small">
                    Shard {shard.index} of {shard.n}
                  </span>
                  <span className="block text-body-small text-on-surface-variant">{formatSize(bytes.length)} · checksum good</span>
                </span>
                <Button size="icon-sm" variant="standard" aria-label={`Remove shard ${shard.index}`} onClick={() => recovery.remove(shard.index)}>
                  <Icon name="close" />
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {(shards.length > 0 || problems.length > 0) && (
        <Button variant="text" className="self-start" onClick={startOver}>
          Start over
        </Button>
      )}

      <ScanDialog
        open={scanning && missing + (needed ? 0 : 1) > 0}
        onClose={() => setScanning(false)}
        onCode={(text) => addText(text, "That QR code")}
        status={problems.at(-1) ?? (needed ? `${shards.length} of ${needed} found. Show the next card.` : "Hold a card up to the camera.")}
      />
      <PasteDialog open={pasting} onClose={() => setPasting(false)} onAdd={(text) => addText(text, "The pasted text")} />
    </div>
  );
}

function PasteDialog({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (text: string) => void }) {
  const [text, setText] = useState("");
  const submit = () => {
    onAdd(text);
    setText("");
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Paste shard code</DialogTitle>
        <DialogDescription>One or several codes, each starting with “SHARD:”.</DialogDescription>
        <TextField label="Code" variant="filled" labelPlacement="outside" multiline rows={4} maxRows={8} value={text} onValueChange={setText} spellCheck={false} />
        <DialogActions>
          <Button variant="text" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!text.trim()} onClick={submit}>
            Add
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- opened -- */

/** Types that are safe to preview inline (no SVG or HTML). */
const PREVIEWABLE = /^(image\/(png|jpe?g|gif|webp|avif)|video\/|audio\/)/;

function Opened({ recovered, problems, onStartOver }: { recovered: Recovered; problems: string[]; onStartOver: () => void }) {
  const { meta, content } = recovered;
  const snackbar = useSnackbar();
  const calm = useReducedMotion();
  const text = useMemo(() => (meta.kind === "text" ? new TextDecoder().decode(content) : ""), [meta, content]);
  const [url, setUrl] = useState("");

  useEffect(() => {
    if (meta.kind !== "file" || !PREVIEWABLE.test(meta.type)) return;
    const made = URL.createObjectURL(new Blob([content], { type: meta.type }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [meta, content]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      snackbar.show({ message: "Copied" });
    } catch {
      snackbar.show({ message: "Copying isn’t allowed here. Select the text instead." });
    }
  }

  return (
    <div
      className="flex flex-col gap-4 lg:flex-1 lg:gap-6 starting:translate-y-4 starting:opacity-0"
      // Appear once the shards have fused.
      style={{ transition: calm ? "none" : glide(["opacity", "translate"], 900, TIMING.mix * 0.85) }}
    >
      <div>
        <h2 className="text-headline-small">Whole again</h2>
        <p className="text-body-medium break-all text-on-surface-variant">
          {meta.kind === "text" ? "Your secret" : meta.name} · {formatSize(content.length)}
        </p>
      </div>

      {problems.map((message) => (
        <Alert key={message} type="warning">
          {message}
        </Alert>
      ))}

      {meta.kind === "text" && (
        <Card variant="filled" shape="large" className="bg-surface-container-low p-4 lg:flex-1 lg:p-6">
          <pre className="max-h-64 lg:max-h-[55dvh] overflow-auto font-mono text-body-medium break-words whitespace-pre-wrap">{text}</pre>
        </Card>
      )}
      {meta.kind === "file" && (
        <div className="flex flex-col items-center justify-center gap-3 lg:min-h-0 lg:flex-1">
          {url && meta.type.startsWith("image/") && <img src={url} alt={meta.name} className="max-h-72 w-full rounded-shape-large object-contain lg:max-h-[53dvh]" />}
          {url && meta.type.startsWith("video/") && <video src={url} controls className="max-h-72 w-full rounded-shape-large bg-black lg:max-h-[53dvh]" />}
          {url && meta.type.startsWith("audio/") && <audio src={url} controls className="w-full" />}
          {/* Nothing to preview: show the file itself, so the space isn't bare. */}
          {!PREVIEWABLE.test(meta.type) && (
            <div className="flex w-full flex-col items-center justify-center gap-4 self-stretch rounded-shape-extra-large bg-surface-container-low px-6 py-10 text-center lg:flex-1">
              <span className="relative grid size-28 place-items-center">
                <Shape name="cookie-9" className="absolute inset-0 size-full text-primary-container" />
                <span className="relative text-title-large font-semibold text-on-primary-container">
                  {/\.([a-z0-9]{1,4})$/i.exec(meta.name)?.[1].toUpperCase() ?? <Icon name="file" className="size-10" />}
                </span>
              </span>
              <span className="max-w-full text-title-medium break-all">{meta.name}</span>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2 lg:mt-auto">
        {meta.kind === "text" && (
          <Button icon={<Icon name="copy" />} onClick={copy}>
            Copy
          </Button>
        )}
        <Button
          variant={meta.kind === "text" ? "tonal" : "filled"}
          icon={<Icon name="download" />}
          onClick={() => download(content, meta.name, meta.type)}
        >
          Download
        </Button>
        <Button variant="text" onClick={onStartOver}>
          Start over
        </Button>
      </div>
    </div>
  );
}
