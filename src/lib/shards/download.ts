/** Saves bytes to the person's device without any server. */
export function download(data: BlobPart, name: string, type = "application/octet-stream") {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  // Give the browser a moment to start reading before releasing the blob.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/**
 * The built site is a single self-contained HTML file, so the offline recovery
 * tool is simply this page, flagged to open straight into recovery.
 */
export async function downloadRecoveryTool() {
  const response = await fetch(window.location.href.split("#")[0]);
  if (!response.ok) throw new Error("Couldn’t fetch the page. Try again while online.");
  const html = (await response.text()).replace("<html", "<html data-recovery");
  download(html, "shards-recovery.html", "text/html");
}
