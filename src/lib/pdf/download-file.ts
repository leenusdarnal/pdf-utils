/**
 * Starts a browser download from a generated local Blob.
 *
 * Keep the object URL alive briefly after the click: revoking it synchronously
 * can race the browser's download pipeline, especially in Chromium.
 */
export function downloadBlob(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 2_000);
}
