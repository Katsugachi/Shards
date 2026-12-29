/** QR cards, one per shard. Invisible on screen; this is all that gets printed. */
import { createPortal } from "react-dom";
import { qrPath, shardToCode } from "@/lib/shards/codes";
import type { Bytes } from "@/lib/shards/bytes";

interface Props {
  shards: Bytes[];
  set: string;
  needed: number;
}

export function PrintSheet({ shards, set, needed }: Props) {
  return createPortal(
    <div className="print-sheet">
      {shards.map((shard, i) => {
        const { d, size } = qrPath(shardToCode(shard));
        return (
          <div className="print-card" key={i}>
            <strong>
              Shards · set {set} · {i + 1} of {shards.length}
            </strong>
            <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" style={{ width: "100%" }}>
              <path d={d} />
            </svg>
            <small>
              Any {needed} cards of this set open it. Scan them with the Shards recovery tool (shards-recovery.html).
            </small>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
