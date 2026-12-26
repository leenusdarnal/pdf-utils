<script lang="ts">
  import PdfOutputPreview from '#lib/components/PdfOutputPreview.svelte';
  import { onDestroy, onMount } from 'svelte';
  import { downloadBlob } from '#lib/pdf/download-file.ts';
  import Icon from '#lib/components/Icon.svelte';
  import PdfPreviewControl from '#lib/components/PdfPreviewControl.svelte';
  import { hasPdfHeader } from '#lib/pdf/viewer-utils.ts';

  export let onClose: () => void;
  export let initialFile: File | null = null;

  onMount(() => {
    if (initialFile) void validateAndAdd([initialFile]);
  });

  interface MergeItem {
    id: string;
    file: File;
  }

  let items: MergeItem[] = [];
  let outputBlob: Blob | null = null;
  let mergeInput: HTMLInputElement;
  let isChecking = false;
  let isMerging = false;
  let mergeAbortController: AbortController | null = null;
  let mergeProgress = { completed: 0, total: 0, current: '' };
  let errorMessage = '';
  let statusMessage = 'Add at least two PDF files to get started.';

  onDestroy(() => mergeAbortController?.abort());

  function createItemId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'merge-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  }

  function formatFileSize(size: number): string {
    if (size < 1_048_576) return Math.max(1, Math.round(size / 1_024)) + ' KB';
    return (size / 1_048_576).toFixed(2) + ' MB';
  }

  const MAX_MERGE_FILES = 50;
  const MAX_MERGE_BYTES = 150 * 1024 * 1024;

  async function validateAndAdd(files: File[]) {
    if (files.length === 0 || isChecking || isMerging) return;

    isChecking = true;
    errorMessage = '';
    const existingBytes = items.reduce((total, item) => total + item.file.size, 0);
    const accepted: MergeItem[] = [];
    const rejected: string[] = [];

    let acceptedBytes = 0;
    for (const file of files) {
      if (items.length + accepted.length >= MAX_MERGE_FILES) {
        rejected.push(file.name + ' (50-file limit)');
        continue;
      }
      if (existingBytes + acceptedBytes + file.size > MAX_MERGE_BYTES) {
        rejected.push(file.name + ' (150 MB combined limit)');
        continue;
      }
      try {
        if (await hasPdfHeader(file)) {
          accepted.push({ id: createItemId(), file });
          acceptedBytes += file.size;
        } else rejected.push(file.name);
      } catch {
        rejected.push(file.name);
      }
    }

    items = [...items, ...accepted];
    if (rejected.length > 0) {
      errorMessage =
        rejected.length === 1
          ? rejected[0] + ' is not a valid PDF and was not added.'
          : rejected.length + ' files were not valid PDFs and were not added.';
    }

    statusMessage =
      items.length +
      (items.length === 1 ? ' PDF added.' : ' PDFs added.') +
      (items.length < 2 ? ' Add at least one more PDF.' : ' Ready to merge.');
    isChecking = false;
  }

  function handlePick(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    void validateAndAdd(files);
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    void validateAndAdd(Array.from(event.dataTransfer?.files ?? []));
  }

  function moveFile(index: number, offset: number) {
    const target = index + offset;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    items = next;
    statusMessage = 'Merge order updated.';
  }

  function removeFile(id: string) {
    items = items.filter((item) => item.id !== id);
    statusMessage =
      items.length < 2
        ? 'Add at least one more PDF to merge.'
        : 'File removed. ' + items.length + ' PDFs remain in the merge list.';
  }

  function downloadOutput() {
    if (!outputBlob) return;
    downloadBlob(outputBlob, 'merged-document.pdf');
    statusMessage = 'Started the download for merged-document.pdf.';
  }

  async function mergeAndDownload() {
    if (items.length < 2 || isMerging || isChecking) return;

    isMerging = true;
    outputBlob = null;
    errorMessage = '';
    statusMessage = 'Starting background merge for ' + items.length + ' PDFs…';
    mergeProgress = { completed: 0, total: items.length, current: '' };

    const controller = new AbortController();
    mergeAbortController = controller;
    try {
      const { mergePdfFilesInWorker } = await import('#lib/pdf/merge-pdf-client.ts');
      const mergedBytes = await mergePdfFilesInWorker(
        items.map((item) => item.file),
        controller.signal,
        (completed, total, fileName) => {
          mergeProgress = { completed, total, current: fileName };
          statusMessage = 'Merging ' + completed + ' of ' + total + ': ' + fileName;
        }
      );
      outputBlob = new Blob([mergedBytes as BlobPart], { type: 'application/pdf' });
      statusMessage = 'Merged ' + items.length + ' PDFs. Preview the result or download it.';
    } catch (error) {
      errorMessage =
        error instanceof Error
          ? error.message
          : 'The PDFs could not be merged. Check the files and try again.';
      statusMessage =
        error instanceof Error && error.message === 'PDF merge cancelled.'
          ? 'Merge cancelled. No output was downloaded.'
          : 'Merge failed.';
    } finally {
      mergeAbortController = null;
      isMerging = false;
    }
  }
</script>

<section
  class="mb-12 mt-8 overflow-hidden rounded-2xl border border-[#e5e8ef] bg-white shadow-[0_8px_30px_rgb(30_40_70_/_0.05)]"
  aria-label="Merge PDFs workspace"
>
  <header
    class="flex flex-wrap items-center justify-between gap-4 border-b border-[#eceef2] px-6 py-5 max-[600px]:px-4"
  >
    <div>
      <p class="mb-1 text-[9px] font-bold uppercase tracking-[1.6px] text-brand-600">
        PDF WORKSPACE
      </p>
      <h1 class="m-0 font-display text-[23px] font-bold tracking-[-.7px] text-[#303542]">
        Merge PDFs
      </h1>
      <p class="mb-0 mt-1 text-[11px] leading-[1.6] text-[#858b98]">
        Combine multiple PDF files into one document. Files stay on your device.
      </p>
    </div>
    <button
      type="button"
      class="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-[#e2e5eb] bg-white px-3 text-[11px] font-semibold text-[#555d6b] transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
      onclick={onClose}
    >
      ← Back to tools
    </button>
  </header>

  <div
    class="flex flex-wrap items-center justify-between gap-3 border-b border-[#eceef2] bg-[#fbfcfe] px-5 py-3 max-[600px]:px-3"
  >
    <div class="text-[10px] text-[#858b98]">
      {items.length}
      {items.length === 1 ? 'PDF' : 'PDFs'} in merge order
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <input
        bind:this={mergeInput}
        id="merge-file-input"
        class="sr-only"
        type="file"
        accept="application/pdf,.pdf"
        multiple
        onchange={handlePick}
        aria-label="Select PDF files"
      />
      <button
        type="button"
        class="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-[#e1e4eb] bg-white px-3 text-[10px] font-semibold text-[#586071] transition-colors hover:border-brand-300 hover:bg-brand-50 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2 disabled:opacity-50"
        disabled={isChecking || isMerging}
        onclick={() => mergeInput?.click()}
      >
        Add PDFs
      </button>
      {#if isMerging}
        <button
          type="button"
          class="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-[#f0d8d8] bg-white px-3 text-[10px] font-semibold text-[#b14c4c] hover:bg-[#fff6f6]"
          onclick={() => mergeAbortController?.abort()}
        >
          Cancel merge
        </button>
      {/if}
      <button
        type="button"
        class="inline-flex min-h-[34px] items-center justify-center rounded-lg bg-brand-700 px-4 text-[10px] font-bold text-white shadow-sm transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-45"
        disabled={items.length < 2 || isChecking || isMerging}
        onclick={mergeAndDownload}
      >
        {isChecking ? 'Checking…' : isMerging ? 'Merging…' : 'Merge PDFs'}
      </button>
    </div>
  </div>

  <div
    class="min-h-[290px] bg-[#f6f7fa] px-6 py-6 max-[600px]:px-3"
    role="region"
    aria-label="Drop PDF files to merge"
    ondragover={(event) => event.preventDefault()}
    ondrop={handleDrop}
  >
    {#if items.length === 0}
      <div
        class="flex min-h-[230px] flex-col items-center justify-center rounded-xl border border-dashed border-[#c9cbd7] bg-white px-5 py-8 text-center"
      >
        <span
          class="mb-3 grid size-[44px] place-items-center rounded-xl bg-brand-50 text-brand-600"
          aria-hidden="true"
        >
          <Icon name="merge" className="size-6" />
        </span>
        <strong class="text-[13px] font-bold text-[#404655]">Add PDFs to combine</strong>
        <p class="mb-4 mt-1 max-w-[330px] text-[10px] leading-[1.6] text-muted">
          Choose two or more PDF files, then arrange them in the order you want them to appear.
        </p>
        <button
          type="button"
          class="inline-flex min-h-[36px] items-center justify-center rounded-lg bg-brand-700 px-4 text-[10px] font-bold text-white hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
          disabled={isChecking || isMerging}
          onclick={() => mergeInput?.click()}
        >
          Choose PDF files
        </button>
        <span class="mt-3 text-[9px] text-muted">You can also drop PDF files here.</span>
      </div>
    {:else}
      <div class="mx-auto grid max-w-[760px] gap-2" role="list" aria-label="PDF merge order">
        {#each items as item, index (item.id)}
          <div
            class="flex min-w-0 items-center gap-3 rounded-xl border border-[#e5e8ef] bg-white p-3 shadow-[0_2px_8px_rgb(30_40_70_/_0.03)] max-[480px]:gap-2 max-[480px]:p-2.5"
            role="listitem"
            data-merge-source={item.file.name}
          >
            <span
              class="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-[10px] font-bold text-brand-700"
            >
              {index + 1}
            </span>
            <span
              class="grid size-9 shrink-0 place-items-center rounded-lg border border-[#eceef2] bg-[#fbfcfe] text-[9px] font-bold text-[#7068bd]"
            >
              PDF
            </span>
            <div class="min-w-0 flex-1">
              <div class="truncate text-[11px] font-semibold text-[#414856]" title={item.file.name}>
                {item.file.name}
              </div>
              <div class="mt-0.5 text-[9px] text-[#969ba6]">{formatFileSize(item.file.size)}</div>
            </div>
            <PdfPreviewControl file={item.file} />
            <div class="flex shrink-0 items-center gap-1">
              <button
                type="button"
                class="grid size-8 place-items-center rounded-md border border-[#e5e7ed] bg-white text-[12px] font-bold text-[#626a78] hover:bg-[#f5f6fa] disabled:cursor-not-allowed disabled:opacity-30"
                aria-label={'Move ' + item.file.name + ' up'}
                title="Move up"
                disabled={index === 0 || isMerging}
                onclick={() => moveFile(index, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                class="grid size-8 place-items-center rounded-md border border-[#e5e7ed] bg-white text-[12px] font-bold text-[#626a78] hover:bg-[#f5f6fa] disabled:cursor-not-allowed disabled:opacity-30"
                aria-label={'Move ' + item.file.name + ' down'}
                title="Move down"
                disabled={index === items.length - 1 || isMerging}
                onclick={() => moveFile(index, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                class="grid size-8 place-items-center rounded-md border border-[#f0d8d8] bg-white text-[11px] font-bold text-[#b14c4c] hover:bg-[#fff6f6] disabled:opacity-30"
                aria-label={'Remove ' + item.file.name}
                title="Remove file"
                disabled={isMerging}
                onclick={() => removeFile(item.id)}
              >
                ×
              </button>
            </div>
          </div>
        {/each}
      </div>
      <div class="mx-auto mt-3 flex max-w-[760px] items-center justify-between gap-3">
        <button
          type="button"
          class="text-[10px] font-semibold text-brand-700 hover:underline disabled:opacity-40"
          disabled={isChecking || isMerging}
          onclick={() => mergeInput?.click()}
        >
          + Add more PDFs
        </button>
        <span class="text-right text-[9px] text-[#999eaa]">
          Use the arrows to change the merge order.
        </span>
      </div>
    {/if}

    {#if outputBlob}
      <section
        class="mx-auto mt-5 max-w-[760px] rounded-xl border border-line bg-surface p-4"
        aria-label="Merged PDF output"
      >
        <h2 class="mb-3 text-sm font-semibold text-ink">Merged PDF preview</h2>
        <PdfOutputPreview blob={outputBlob} fileName="merged-document.pdf" />
        <button
          type="button"
          class="mt-3 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white"
          onclick={downloadOutput}
        >
          Download PDF
        </button>
      </section>
    {/if}
    {#if errorMessage}
      <p
        class="mx-auto mb-0 mt-4 max-w-[760px] rounded-lg border border-[#f0d6d6] bg-[#fff8f8] px-4 py-3 text-[10px] leading-[1.6] text-[#a44747]"
        role="alert"
      >
        {errorMessage}
      </p>
    {/if}
    {#if isMerging && mergeProgress.total > 0}
      <p class="mb-0 mt-3 text-center text-[10px] tabular-nums text-[#858b98]">
        Background progress: {mergeProgress.completed}/{mergeProgress.total}
      </p>
    {/if}
    <p class="mb-0 mt-4 text-center text-[10px] text-[#858b98]" role="status" aria-live="polite">
      {statusMessage}
    </p>
  </div>

  <footer
    class="flex flex-wrap items-center justify-between gap-2 border-t border-[#eceef2] px-6 py-4 text-[10px] text-muted max-[600px]:px-4"
  >
    <span>Worker-based local processing · Up to 50 files, 150 MB combined, and 500 pages.</span>
    <span>New PDF only; forms, bookmarks, and source metadata may not be preserved.</span>
  </footer>
</section>
