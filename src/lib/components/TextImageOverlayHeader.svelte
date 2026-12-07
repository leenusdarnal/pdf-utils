<script lang="ts">
  import PdfPreviewControl from '#lib/components/PdfPreviewControl.svelte';

  export let sourceFile: File | null;
  export let pageCount: number;
  export let overlayCount: number;
  export let disabled: boolean;
  export let onClose: () => void;
  export let onChooseFile: () => void;

  function formatFileSize(bytes: number): string {
    if (bytes < 1_048_576) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
    return (bytes / 1_048_576).toFixed(2) + ' MB';
  }
</script>

<header
  class="flex flex-wrap items-center justify-between gap-4 border-b border-line px-6 py-5 max-[600px]:px-4"
>
  <div>
    <p class="mb-1 text-[9px] font-bold uppercase tracking-[1.6px] text-brand-600">
      PDF WORKSPACE
    </p>
    <h1 class="m-0 font-display text-[23px] font-bold tracking-[-.7px] text-ink">
      Add Text &amp; Images
    </h1>
    <p class="mb-0 mt-1 max-w-[590px] text-[11px] leading-[1.6] text-muted">
      Add, select, move, resize and arrange multiple text or image overlays on one or more pages.
    </p>
  </div>
  <button
    type="button"
    class="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-line bg-surface px-3 text-[11px] font-semibold text-ink transition-colors hover:border-brand-300 hover:bg-brand-50 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
    onclick={onClose}
  >
    ← Back to tools
  </button>
</header>

<div
  class="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-muted px-5 py-3 max-[600px]:px-3"
>
  <div class="min-w-0 text-[10px] text-muted">
    {#if sourceFile}
      <span class="font-semibold text-ink">{sourceFile.name}</span>
      <span class="ml-1">
        · {pageCount}
        {pageCount === 1 ? 'page' : 'pages'} · {overlayCount}
        {overlayCount === 1 ? 'overlay' : 'overlays'} · {formatFileSize(sourceFile.size)}
      </span>
    {:else}
      No PDF selected
    {/if}
  </div>
  <div class="flex flex-wrap items-center gap-2">
    {#if sourceFile}<PdfPreviewControl file={sourceFile} />{/if}
    <button
      type="button"
      class="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-line bg-surface px-3 text-[10px] font-semibold text-ink transition-colors hover:border-brand-300 hover:bg-brand-50 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2 disabled:opacity-50"
      {disabled}
      onclick={onChooseFile}
    >
      {sourceFile ? 'Change PDF' : 'Choose PDF'}
    </button>
  </div>
</div>
