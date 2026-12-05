<script lang="ts">
  export let file: File;
  import PdfPreviewControl from '#lib/components/PdfPreviewControl.svelte';

  function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;

    const units = ['KB', 'MB', 'GB'];
    let size = bytes / 1024;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex += 1;
    }

    return `${size.toFixed(size >= 10 ? 1 : 2)} ${units[unitIndex]}`;
  }
</script>

<div
  data-testid="selected-pdf-file"
  aria-live="polite"
  aria-label={`Selected PDF file: ${file.name}, ${formatFileSize(file.size)}`}
  class="flex min-w-0 items-center gap-3 rounded-xl border border-line bg-surface-muted p-3"
>
  <div class="min-w-0 flex-1">
    <p
      data-testid="selected-pdf-file-name"
      class="m-0 truncate text-sm font-semibold text-ink"
      title={file.name}
    >
      {file.name}
    </p>
    <p class="m-0 mt-1 text-xs text-muted">{formatFileSize(file.size)} · Ready to process</p>
  </div>
  <PdfPreviewControl {file} />
</div>
