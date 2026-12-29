/** Version-one limits. Everything is held in memory, hence the size cap. */
export const MAX_FILE_BYTES = 100 * 1000 * 1000;
export const MAX_TEXT_CHARS = 200_000;
export const MAX_SHARDS = 9;

/** Above this, a shard makes a QR code too dense to scan reliably from paper. */
export const MAX_QR_BYTES = 900;

/** Prefix that marks a QR code (or pasted text) as a shard. */
export const CODE_PREFIX = "SHARD:";
