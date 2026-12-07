<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';

  export let fileName: string;
  export let fileSize: number;
  export let totalPages: number;
  export let currentPage: number;
  export let targetPage: number;
  export let isLoading: boolean;
  export let thumbnailsOpen: boolean;
  export let zoom: number;
  export let fitToWidth: boolean;
  export let continuousMode: boolean;
  export let isExportingAnnotations: boolean;
  export let isInfoOpen: boolean;
  export let onToggleThumbnails: () => void;
  export let onGoToPage: (pageNumber: number) => void;
  export let onChangeZoom: (amount: number) => void;
  export let onFitPageToWidth: () => void;
  export let onToggleViewerMode: () => void;
  export let onOpenPdfForPrinting: () => void;
  export let onToggleInfo: () => void;
  export let onClose: () => void;

  function formatFileSize(size: number): string {
    if (size < 1_048_576) return `${Math.max(1, Math.round(size / 1_024))} KB`;
    return `${(size / 1_048_576).toFixed(2)} MB`;
  }
</script>

  <header
    class="flex min-h-[76px] items-center justify-between gap-[18px] border-b border-[#e9ebf0] bg-white px-[18px] py-3 max-[760px]:flex-wrap max-[760px]:gap-3 max-[760px]:p-3 max-[420px]:p-[10px]"
  >
    <div class="flex min-w-0 items-center gap-[11px] max-[760px]:basis-[calc(100%-100px)]">
      <span
        class="grid size-[42px] shrink-0 place-items-center rounded-lg border border-brand-200 bg-brand-50 text-[9px] font-extrabold tracking-[.3px] text-brand-600"
        aria-hidden="true"
      >
        PDF
      </span>
      <div class="flex min-w-0 flex-col gap-1">
        <strong
          class="max-w-[260px] overflow-hidden text-ellipsis whitespace-nowrap text-[12px] font-semibold text-[#292d38] max-[760px]:max-w-[min(58vw,360px)]"
          title={fileName}
        >
          {fileName}
        </strong>
        <span class="text-[10px] text-subtle">
          {formatFileSize(fileSize)} · {totalPages > 0 ? `${totalPages} pages` : 'Local document'}
        </span>
      </div>
    </div>

    <div
      class="flex items-center justify-center gap-[14px] max-[760px]:order-3 max-[760px]:w-full max-[760px]:flex-wrap max-[760px]:justify-between max-[760px]:gap-x-2 max-[760px]:gap-y-2 max-[760px]:border-t max-[760px]:border-[#f0f1f4] max-[760px]:pt-[10px]"
      aria-label="PDF controls"
    >
      <button
        type="button"
        class="hidden min-h-[34px] items-center justify-center rounded-lg border border-line bg-white px-[10px] text-[11px] font-semibold text-[#454b59] transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2 max-[760px]:inline-flex"
        aria-label={thumbnailsOpen ? 'Hide pages' : 'Show pages'}
        aria-expanded={thumbnailsOpen}
        aria-controls="pdf-thumbnails"
        onclick={onToggleThumbnails}
      >
        {thumbnailsOpen ? 'Hide pages' : 'Show pages'}
      </button>
      <div class="flex items-center gap-[7px] max-[420px]:gap-[3px]" aria-label="Page navigation">
        <button
          type="button"
          class="inline-flex size-[34px] shrink-0 items-center justify-center rounded-lg border border-line bg-white p-0 text-[#454b59] transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:bg-[#f8f9fb] disabled:text-[#b2b6bf]"
          aria-label="Previous page"
          title="Previous page"
          disabled={isLoading || targetPage <= 1}
          onclick={() => onGoToPage(targetPage - 1)}
        >
          <Icon name="chevron-left" className="size-4 shrink-0" />
        </button>
        <span
          class="flex min-w-[52px] items-center justify-center gap-1.5 text-[11px] text-[#7c8290]"
        >
          <strong class="font-semibold text-[#303541] [font-variant-numeric:tabular-nums]">
            {totalPages ? currentPage : '—'}
          </strong><span>/</span>{totalPages || '—'}
        </span>
        <button
          type="button"
          class="inline-flex size-[34px] shrink-0 items-center justify-center rounded-lg border border-line bg-white p-0 text-[#454b59] transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:bg-[#f8f9fb] disabled:text-[#b2b6bf]"
          aria-label="Next page"
          title="Next page"
          disabled={isLoading || targetPage >= totalPages}
          onclick={() => onGoToPage(targetPage + 1)}
        >
          <Icon name="chevron-right" className="size-4 shrink-0" />
        </button>
      </div>

      <span class="h-6 w-px bg-[#e7e9ee] max-[760px]:hidden" aria-hidden="true"></span>

      <div
        class="flex items-center gap-[7px] max-[420px]:gap-[3px] max-[760px]:w-full max-[760px]:justify-end"
      >
        <button
          type="button"
          class="inline-flex size-[34px] shrink-0 items-center justify-center rounded-lg border border-line bg-white p-0 text-[#454b59] transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:bg-[#f8f9fb] disabled:text-[#b2b6bf]"
          aria-label="Zoom out"
          title="Zoom out"
          disabled={isLoading || zoom <= 0.5}
          onclick={() => onChangeZoom(-0.25)}
        >
          <Icon name="minus" className="size-4 shrink-0" />
        </button>
        <span
          class="min-w-[43px] text-center text-[10px] text-[#6d7380] [font-variant-numeric:tabular-nums]"
          aria-live="off"
        >
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          class="inline-flex size-[34px] shrink-0 items-center justify-center rounded-lg border border-line bg-white p-0 text-[#454b59] transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:bg-[#f8f9fb] disabled:text-[#b2b6bf]"
          aria-label="Zoom in"
          title="Zoom in"
          disabled={isLoading || zoom >= 3}
          onclick={() => onChangeZoom(0.25)}
        >
          <Icon name="plus" className="size-4 shrink-0" />
        </button>
        <button
          type="button"
          class={`inline-flex min-h-[30px] items-center justify-center rounded-lg border border-line bg-white px-[9px] text-[10px] font-semibold text-[#454b59] transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:bg-[#f8f9fb] disabled:text-[#b2b6bf] max-[420px]:px-[7px] ${fitToWidth ? 'border-brand-200 bg-brand-50 text-brand-600' : ''}`}
          aria-pressed={fitToWidth}
          disabled={isLoading}
          onclick={onFitPageToWidth}
        >
          Fit width
        </button>
        <button
          type="button"
          class="inline-flex min-h-[30px] items-center justify-center rounded-lg border border-line bg-white px-[9px] text-[10px] font-semibold text-[#454b59] hover:border-brand-300 hover:bg-brand-50 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
          aria-label={continuousMode ? 'Switch to page tools' : 'Switch to continuous scroll'}
          disabled={isLoading}
          onclick={onToggleViewerMode}
        >
          {continuousMode ? 'Page tools' : 'Scroll view'}
        </button>
      </div>
    </div>

    <button
      type="button"
      class="inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-lg border border-line bg-white px-[10px] text-[11px] font-semibold text-[#454b59] transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:bg-[#f8f9fb] disabled:text-[#b2b6bf]"
      aria-label="Open PDF for printing"
      title="Open the original PDF in a new tab to print"
      disabled={isLoading}
      onclick={onOpenPdfForPrinting}
    >
      Print
    </button>
    <button
      type="button"
      class="inline-flex min-h-[34px] shrink-0 items-center justify-center gap-[7px] rounded-lg border border-line bg-white px-[10px] text-[11px] font-semibold text-[#454b59] transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:bg-[#f8f9fb] disabled:text-[#b2b6bf]"
      aria-label="Document info"
      aria-expanded={isInfoOpen}
      aria-controls="pdf-document-info"
      onclick={onToggleInfo}
    >
      Info
    </button>
    <button
      type="button"
      class="inline-flex min-h-[34px] shrink-0 items-center justify-center gap-[7px] rounded-lg border border-line bg-white px-[10px] text-[11px] font-semibold text-[#454b59] transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:bg-[#f8f9fb] disabled:text-[#b2b6bf] max-[760px]:ml-auto max-[420px]:min-h-8"
      aria-label="Close document"
      disabled={isExportingAnnotations}
      onclick={onClose}
    >
      <Icon name="x" className="size-4 shrink-0" />
      <span>Close</span>
    </button>
  </header>
