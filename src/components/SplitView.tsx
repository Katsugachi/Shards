/** Choose something, choose k of n, shatter it, and hand out the pieces. */
import { useEffect, useState } from "react";
import { Alert } from "@/components/expressive/alert";
import { Button, type ButtonStatus } from "@/components/expressive/button";
import { ConnectedButton, ConnectedButtonGroup } from "@/components/expressive/button-group";
import { Card } from "@/components/expressive/card";
import { Dialog, DialogActions, DialogContent, DialogDescription, DialogTitle } from "@/components/expressive/dialog";
import { FileUpload } from "@/components/expressive/file-upload";
import { NumberField } from "@/components/expressive/number-field";
import { Shape } from "@/components/expressive/shape";
import { useSnackbar } from "@/components/expressive/snackbar";
import { TextField } from "@/components/expressive/text-field";
import { type Bytes, formatSize, setLabel } from "@/lib/shards/bytes";
import { lockInWorker, zipInWorker } from "@/lib/shards/client";
import { shardToCode } from "@/lib/shards/codes";
import { MAX_FILE_BYTES, MAX_QR_BYTES, MAX_SHARDS, MAX_TEXT_CHARS } from "@/lib/shards/constants";
import { download } from "@/lib/shards/download";
import { cn } from "@/utils/cn";
import { Icon, shardShape, shardTone } from "./Glyphs";
import { PrintSheet } from "./PrintSheet";
import { useReducedMotion } from "@/lib/expressive/use-reduced-motion";
import { TIMING, glide, pieceStart, type StageState } from "./stage-state";

interface Result {
  shards: Bytes[];
  set: string;
  needed: number;
}

export interface SplitState {
  kind: "file" | "text";
  file: File | null;
  text: string;
  k: number;
  n: number;
  status: ButtonStatus;
  result: Result | null;
}

export const initialSplit: SplitState = { kind: "file", file: null, text: "", k: 3, n: 5, status: "idle", result: null };

/** What the stage should show for the current form. */
export function splitStage({ kind, k, n, status, result }: SplitState): StageState {
  if (result) return { mode: "split", count: result.shards.length, icon: kind };
  return { mode: status === "loading" ? "busy" : "rest", count: n, needed: k, icon: kind };
}

interface Props {
  state: SplitState;
  update: (patch: Partial<SplitState>) => void;
}

export function SplitView({ state, update }: Props) {
  const { kind, file, text, k, n, status, result } = state;
  const [error, setError] = useState("");
  // Changing this remounts the drop zone, which clears its own list.
  const [round, setRound] = useState(0);
  const snackbar = useSnackbar();

  const size = kind === "file" ? (file?.size ?? 0) : new Blob([text]).size;
  const ready = kind === "file" ? file !== null : text.length > 0;
  const busy = status === "loading";

  async function shatter() {
    setError("");
    update({ status: "loading" });
    try {
      const content =
        kind === "file" ? new Uint8Array(await file!.arrayBuffer()) : new TextEncoder().encode(text);
      const meta =
        kind === "file"
          ? { kind, name: file!.name, type: file!.type || "application/octet-stream" }
          : { kind, name: "secret.txt", type: "text/plain" };

      // Let the morph play at least briefly, even for tiny secrets.
      const [shards] = await Promise.all([
        lockInWorker(content, meta, k, n),
        new Promise((done) => setTimeout(done, TIMING.swell)),
      ]);
      update({ status: "idle", result: { shards, set: setLabel(shards[0].subarray(5, 21)), needed: k } });
    } catch (reason) {
      update({ status: "idle" });
      setError(reason instanceof Error ? reason.message : "Couldn’t read that file.");
    }
  }

  function startOver() {
    update({ ...initialSplit, k, n, kind });
    setRound((r) => r + 1);
  }

  if (result) return <Pieces result={result} onStartOver={startOver} notify={(message) => snackbar.show({ message })} />;

  return (
    <div className="flex flex-col gap-4 lg:flex-1 lg:gap-6">
      <ConnectedButtonGroup
        fill
        aria-label="What to split"
        value={[kind]}
        onValueChange={([next]) => next && update({ kind: next as SplitState["kind"] })}
        disabled={busy}
      >
        <ConnectedButton value="file" icon={<Icon name="file" />}>File</ConnectedButton>
        <ConnectedButton value="text" icon={<Icon name="text" />}>Text</ConnectedButton>
      </ConnectedButtonGroup>

      {/* Kept mounted so switching tabs doesn't lose the chosen file. */}
      <div className={cn(kind !== "file" ? "hidden" : "lg:flex lg:flex-1 lg:flex-col")}>
        <FileUpload
          key={round}
          label="File to split"
          className="lg:flex-1 lg:[&>button]:flex-1 lg:[&>button]:justify-center"
          labels={{ drop: "Drop a file here" }}
          description={`Any kind, up to ${formatSize(MAX_FILE_BYTES)}. It never leaves this device.`}
          maxSize={MAX_FILE_BYTES}
          disabled={busy}
          onItemsChange={(items) => update({ file: items[0]?.file ?? null })}
        />
      </div>
      {kind === "text" && (
        <TextField
          label="Your secret"
          variant="filled"
          labelPlacement="outside"
          multiline
          rows={5}
          maxRows={10}
          maxLength={MAX_TEXT_CHARS}
          value={text}
          onValueChange={(value) => update({ text: value })}
          disabled={busy}
          spellCheck={false}
          autoComplete="off"
          supportingText="A password, recovery phrase or note. Short ones also fit on QR cards."
        />
      )}

      <div className="grid grid-cols-2 gap-3">
        <NumberField
          label="Shards"
          value={n}
          min={2}
          max={MAX_SHARDS}
          disabled={busy}
          onValueChange={(value) => value && update({ n: value, k: Math.min(k, value) })}
        />
        <NumberField
          label="To open"
          value={k}
          min={2}
          max={n}
          disabled={busy}
          onValueChange={(value) => value && update({ k: Math.min(value, n) })}
        />
      </div>

      <p className="text-body-medium text-on-surface-variant" aria-live="polite">
        Any <b className="text-on-surface">{k}</b> of <b className="text-on-surface">{n}</b> shards will open it.
        {ready && ` Each will be about ${formatSize(Math.ceil(size / k) + 200)}.`}
        {k === n && " Losing even one would lock it for good."}
      </p>

      {error && (
        <Alert type="error" onDismiss={() => setError("")}>
          {error}
        </Alert>
      )}

      <Button size="md" className="lg:mt-auto" disabled={!ready} status={status} statusText={{ loading: "Shattering" }} onClick={shatter}>
        Shatter
      </Button>
    </div>
  );
}

/* ---------------------------------------------------------------- result -- */

function Pieces({ result, onStartOver, notify }: { result: Result; onStartOver: () => void; notify: (m: string) => void }) {
  const { shards, set, needed } = result;
  const [zipping, setZipping] = useState(false);
  const calm = useReducedMotion();
  const [confirming, setConfirming] = useState(false);
  const [saved, setSaved] = useState(false);

  // The shards only exist in this tab until they've been saved.
  useEffect(() => {
    if (saved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = ""; // Older browsers need this as well.
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saved]);
  const fitsQr = shards[0].length <= MAX_QR_BYTES;
  const fileName = (i: number) => `shard-${set}-${i + 1}of${shards.length}.shard`;

  async function downloadAll() {
    setZipping(true);
    try {
      const entries = Object.fromEntries(shards.map((shard, i) => [fileName(i), shard]));
      download(await zipInWorker(entries), `shards-${set}.zip`, "application/zip");
      setSaved(true);
    } catch {
      notify("Couldn’t build the zip. Download the shards one by one.");
    } finally {
      setZipping(false);
    }
  }

  async function copy(shard: Bytes, i: number) {
    try {
      await navigator.clipboard.writeText(shardToCode(shard));
      notify(`Shard ${i + 1} copied as text`);
    } catch {
      notify("Copying isn’t allowed here. Download the file instead.");
    }
  }

  return (
    <div className="flex flex-col gap-3 lg:flex-1 lg:gap-5">
      <div>
        <h2 className="text-headline-small">{shards.length} shards, any {needed} open it</h2>
        <p className="text-body-medium text-on-surface-variant">
          Set {set}. Checked: they reopen to an exact copy of the original.
        </p>
      </div>

      <Alert type="info">
        Give each shard to a different person or place. The zip{fitsQr && " and the printed page"} hold
        {fitsQr ? "" : "s"} every shard, so once they’re handed out, delete your copies
        {fitsQr && " and leftover cards"}.
      </Alert>

      <ul className="flex flex-col gap-2 lg:gap-3 xl:grid xl:grid-cols-2">
        {shards.map((shard, i) => (
          <li
            key={i}
            className="starting:translate-y-3 starting:opacity-0"
            // Each row appears as its shard lands on the stage.
            style={{
              transition: calm
                ? "none"
                : glide(["opacity", "translate"], 800, pieceStart(i) + TIMING.fly * 0.7),
            }}
          >
            <Card variant="filled" shape="large" className="flex-row items-center gap-3 bg-surface-container-low py-2 ps-3 pe-2">
              <Shape name={shardShape(i)} className={cn("size-9", shardTone(i))} />
              <span className="min-w-0 flex-1">
                <span className="block text-title-small">Shard {i + 1}</span>
                <span className="block truncate text-body-small text-on-surface-variant">{formatSize(shard.length)}</span>
              </span>
              {fitsQr && (
                <Button size="icon-sm" variant="standard" aria-label={`Copy shard ${i + 1} as text`} onClick={() => copy(shard, i)}>
                  <Icon name="copy" />
                </Button>
              )}
              <Button size="icon-sm" variant="tonal" aria-label={`Download shard ${i + 1}`} onClick={() => download(shard, fileName(i))}>
                <Icon name="download" />
              </Button>
            </Card>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2 lg:mt-auto">
        <Button icon={<Icon name="download" />} loading={zipping} onClick={downloadAll}>
          Download all
        </Button>
        {fitsQr && (
          <Button variant="tonal" icon={<Icon name="print" />} onClick={() => window.print()}>
            Print QR cards
          </Button>
        )}
        <Button variant="text" onClick={() => setConfirming(true)}>
          Start over
        </Button>
      </div>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="max-w-sm">
          <DialogTitle>Discard these shards?</DialogTitle>
          <DialogDescription>
            Anything you haven’t downloaded, copied or printed will be gone. Keep your original unless enough shards are
            safely stored.
          </DialogDescription>
          <DialogActions>
            <Button variant="text" onClick={() => setConfirming(false)}>
              Keep them
            </Button>
            <Button onClick={onStartOver}>Discard</Button>
          </DialogActions>
        </DialogContent>
      </Dialog>

      {fitsQr && <PrintSheet shards={shards} set={set} needed={needed} />}
    </div>
  );
}
