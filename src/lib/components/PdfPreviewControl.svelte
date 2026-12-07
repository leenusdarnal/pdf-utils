<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import PdfViewer from '#lib/components/PdfViewer.svelte';
  import {
    createPdfDocumentTask,
    type PdfDocumentTask,
    type PdfPage,
    type PdfRenderTask
  } from '#lib/pdf/pdfjs-client.ts';

  export let file: File;

  let thumbnailElement: HTMLDivElement;
  let openButtonElement: HTMLButtonElement;
  let dialogElement: HTMLDivElement;
  let thumbnailUrl: string | null = null;
  let thumbnailFailed = false;
  let thumbnailLoading = false;
  let previewOpen = false;
  let mounted = false;
  let nearViewport = false;
  let currentFile: File | null = null;
  let loadSequence = 0;
  let loadingTask: PdfDocumentTask | null = null;
  let renderTask: PdfRenderTask | null = null;
  let observer: IntersectionObserver | null = null;

  $: if (mounted && file !== currentFile) {
    currentFile = file;
    thumbnailUrl = null;
    thumbnailFailed = false;
    const sequence = ++loadSequence;
    thumbnailLoading = false;
    renderTask?.cancel();
    if (loadingTask) void loadingTask.destroy().catch(() => undefined);
    if (nearViewport) void renderThumbnail(file, sequence);
  }

  onMount(() => {
    mounted = true;
    currentFile = file;

    if (typeof IntersectionObserver === 'undefined') {
      nearViewport = true;
      void renderThumbnail(file, ++loadSequence);
    } else {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            nearViewport = true;
            observer?.disconnect();
            observer = null;
            if (!thumbnailUrl && !thumbnailLoading) {
              void renderThumbnail(file, ++loadSequence);
            }
          }
        },
        { rootMargin: '180px' }
      );
      if (thumbnailElement) observer.observe(thumbnailElement);
    }

    return () => observer?.disconnect();
  });

  async function renderThumbnail(source: File, sequence: number) {
    if (thumbnailLoading || sequence !== loadSequence) return;

    thumbnailLoading = true;
    let task: PdfDocumentTask | null = null;
    let page: PdfPage | null = null;
    let activeRender: PdfRenderTask | null = null;

    try {
      task = await createPdfDocumentTask(source);
      if (sequence !== loadSequence) {
        await task.destroy();
        return;
      }
      loadingTask = task;

      const pdfDocument = await task.promise;
      if (sequence !== loadSequence) return;

      page = await pdfDocument.getPage(1);
      if (sequence !== loadSequence) return;

      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(144 / baseViewport.width, 188 / baseViewport.height);
      const viewport = page.getViewport({ scale });
      const canvas = window.document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));

      activeRender = page.render({ canvas, viewport });
      renderTask = activeRender;
      await activeRender.promise;

      if (sequence === loadSequence) thumbnailUrl = canvas.toDataURL('image/png');
      canvas.width = 0;
      canvas.height = 0;
    } catch {
      if (sequence === loadSequence) thumbnailFailed = true;
    } finally {
      page?.cleanup();
      if (renderTask === activeRender) renderTask = null;
      if (loadingTask === task) loadingTask = null;
      if (task) await task.destroy().catch(() => undefined);
      if (sequence === loadSequence) thumbnailLoading = false;
    }
  }

  async function openPreview() {
    previewOpen = true;
    await tick();
    dialogElement?.focus();
  }

  async function closePreview() {
    previewOpen = false;
    await tick();
    openButtonElement?.focus();
  }

  function handleWindowKeydown(event: KeyboardEvent) {
    if (!previewOpen) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      void closePreview();
      return;
    }

    if (event.key !== 'Tab' || !dialogElement) return;

    const focusable = Array.from(
      dialogElement.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((element) => {
        const style = window.getComputedStyle(element);
        return (
          element.getClientRects().length > 0 &&
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          style.visibility !== 'collapse' &&
          !element.hasAttribute('hidden') &&
          element.getAttribute('aria-hidden') !== 'true'
        );
      });

    if (focusable.length === 0) {
      event.preventDefault();
      dialogElement.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = window.document.activeElement;

    if (
      event.shiftKey &&
      (active === first || active === dialogElement || !dialogElement.contains(active))
    ) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (active === last || active === dialogElement || !dialogElement.contains(active))
    ) {
      event.preventDefault();
      first.focus();
    }
  }

  onDestroy(() => {
    loadSequence += 1;
    observer?.disconnect();
    renderTask?.cancel();
    if (loadingTask) void loadingTask.destroy().catch(() => undefined);
  });
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<div class="flex min-w-0 items-center gap-2" data-testid="pdf-preview-control">
  <div
    bind:this={thumbnailElement}
    class="flex h-[94px] w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-white shadow-sm"
    data-testid="pdf-page-thumbnail"
  >
    {#if thumbnailUrl}
      <img
        src={thumbnailUrl}
        alt={'Exact first-page thumbnail of ' + file.name}
        class="h-full w-full object-contain"
      />
    {:else if thumbnailLoading}
      <span class="px-1 text-center text-[8px] text-muted">Loading…</span>
    {:else if thumbnailFailed}
      <span class="px-1 text-center text-[8px] text-muted">No thumbnail</span>
    {:else}
      <span class="px-1 text-center text-[8px] text-muted">PDF page 1</span>
    {/if}
  </div>
  <button
    type="button"
    class="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-line bg-surface px-3 text-[10px] font-semibold text-ink transition-colors hover:border-brand-300 hover:bg-brand-50 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
    aria-label={'View PDF — preview ' + file.name}
    title="Open the PDF viewer with exact page thumbnails"
    data-testid="pdf-preview-open"
    bind:this={openButtonElement}
    onclick={openPreview}
  >
    View PDF
  </button>
</div>

{#if previewOpen}
  <div
    class="fixed inset-0 z-[120] overflow-y-auto bg-slate-950/75 p-2 sm:p-5"
    bind:this={dialogElement}
    role="dialog"
    aria-modal="true"
    tabindex="-1"
    aria-label={'PDF preview: ' + file.name}
    data-testid="pdf-preview-dialog"
  >
    <div class="mx-auto my-2 w-full max-w-[1440px]">
      <PdfViewer {file} onClose={closePreview} />
    </div>
  </div>
{/if}
