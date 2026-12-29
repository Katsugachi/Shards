/** Point the camera at printed cards; each one found snaps into place. */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/expressive/button";
import { Dialog, DialogActions, DialogContent, DialogDescription, DialogTitle } from "@/components/expressive/dialog";
import { readQr } from "@/lib/shards/codes";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Called once for every new code seen while the camera is open. */
  onCode: (text: string) => void;
  status: string;
}

export function ScanDialog({ open, onClose, onCode, status }: Props) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Scan cards</DialogTitle>
        <DialogDescription aria-live="polite">{status}</DialogDescription>
        <Camera onCode={onCode} />
        <DialogActions>
          <Button variant="text" onClick={onClose}>
            Done
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

/** Only mounted while the dialog is open, so the camera is released on close. */
function Camera({ onCode }: { onCode: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const handler = useRef(onCode);
  handler.current = onCode;

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;
    const seen = new Set<string>();
    const canvas = document.createElement("canvas");

    function look() {
      const source = video.current;
      if (!source?.videoWidth) return;
      canvas.width = source.videoWidth;
      canvas.height = source.videoHeight;
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      context.drawImage(source, 0, 0);
      const code = readQr(context.getImageData(0, 0, canvas.width, canvas.height));
      if (code?.data && !seen.has(code.data)) {
        seen.add(code.data);
        handler.current(code.data);
      }
    }

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1280 } },
        });
        if (cancelled) return stream.getTracks().forEach((track) => track.stop());
        video.current!.srcObject = stream;
        await video.current!.play();
        timer = setInterval(look, 160);
      } catch {
        if (!cancelled) setError("No camera available. You can add a photo of each card instead.");
      }
    })();

    return () => {
      cancelled = true;
      clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return (
    <div className="relative aspect-4/3 overflow-hidden rounded-shape-large bg-surface-container-highest">
      <video ref={video} muted playsInline className="size-full object-cover" />
      {error && <p className="absolute inset-0 grid place-items-center p-6 text-center text-body-medium">{error}</p>}
    </div>
  );
}
