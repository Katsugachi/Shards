# Shards

Split a file or a secret into pieces. Any few of them bring it back.
A static site with no server: everything happens in the browser.

```bash
npm install
npm run dev                          # local development
npm run build                        # → dist/index.html (one self-contained file)
npx tsx --test tests/vault.test.ts   # pipeline tests
```

## Pipeline

| Step      | What happens                                                                 |
| --------- | ---------------------------------------------------------------------------- |
| Lock      | AES-256-GCM (Web Crypto) over content **and file name**, fresh random key    |
| Split key | Shamir, via [`shamir-secret-sharing`](https://github.com/privy-io/shamir-secret-sharing) (audited by Cure53 and Zellic) |
| Split box | Systematic Reed-Solomon over GF(2⁸): each shard holds about 1/k of the data  |
| Package   | Set id, k, n, index and SHA-256 checksum ([format](src/lib/shards/format.ts)) |
| Deliver   | `.shard` files, a zip, or printable QR cards for short secrets               |

Recovery accepts files, photos of cards, the camera, or pasted codes.

## Offline recovery

The build is a single HTML file with the script, styles, font and worker inlined.
**Offline recovery tool** in the footer saves a copy that opens straight into
recovery and works from disk, so shards remain usable if the site disappears.

## Limits and threat model

- Files up to 100 MB (everything is held in memory).
- No password: anyone holding **k** shards can open them.
- Lose more than **n − k** shards and the content is gone.
- A shard reveals the approximate size of the original, k and n. Not its name or content.
- Whoever serves the page controls the code. For sensitive use, save the offline
  copy from a source you trust and use it on a device you trust.
- The Content Security Policy limits network requests to the page's own origin.
- The Reed-Solomon coder and file format are this project's own code and have
  **not** been independently audited. Confidentiality rests on AES-GCM and the
  audited Shamir library, not on the coder.

## Layout

```
src/lib/shards/            pipeline (no UI): erasure, format, vault, worker, codes
src/components/            app views, including the ShardStage animation
src/components/expressive  components from https://expressive.grenishrai.pro (MIT)
src/lib/expressive         their helpers and tokens
```

The one change to a library component is a `hideList` prop on `FileUpload`.
The palette overrides live at the bottom of `src/index.css`.
