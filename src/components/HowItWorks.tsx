/** A short, plain explanation, including what Shards does not protect against. */
import { Button } from "@/components/expressive/button";
import { Dialog, DialogActions, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@/components/expressive/dialog";
import { Shape } from "@/components/expressive/shape";
import type { MaterialShapeName } from "@/lib/expressive/tokens/material-shapes";

const STEPS: { shape: MaterialShapeName; title: string; body: string }[] = [
  { shape: "cookie-12", title: "Lock", body: "Your browser makes a random key and encrypts the content and its name with AES-GCM." },
  { shape: "clover-4", title: "Split the key", body: "Shamir’s scheme cuts the key into pieces. Fewer than you require reveal nothing about it." },
  { shape: "sunny", title: "Split the box", body: "Reed-Solomon coding spreads the locked data, so each shard is only a fraction of its size." },
  { shape: "flower", title: "Check", body: "Every shard carries its set, number and checksum, so a wrong or damaged one is named." },
];

export function HowItWorks() {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="text" />}>How it works</DialogTrigger>
      <DialogContent className="max-h-[85dvh] max-w-md overflow-y-auto">
        <DialogTitle>How it works</DialogTitle>
        <ol className="flex flex-col gap-4">
          {STEPS.map((step) => (
            <li key={step.title} className="flex items-start gap-3">
              <Shape name={step.shape} className="mt-1 size-8 text-primary-container" />
              <div>
                <h3 className="text-title-small">{step.title}</h3>
                <p className="text-body-medium text-on-surface-variant">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="text-body-small text-on-surface-variant">
          There is no password and no server copy: anyone holding enough shards can open them, and if too many are lost
          nothing can. A shard does reveal roughly how large the original is. This project has not been independently audited.
        </p>
        <DialogActions>
          <DialogClose render={<Button variant="text" />}>Close</DialogClose>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
