<script lang="ts">
  import PdfOutputPreview from '#lib/components/PdfOutputPreview.svelte';
  import { resolve } from '$app/paths';
  import { onDestroy, onMount, tick } from 'svelte';
  import { getStudioFile } from '#lib/studio-session.ts';
  import { createPdfDocumentTask } from '#lib/pdf/pdfjs-client.ts';
  import PdfPreviewControl from '#lib/components/PdfPreviewControl.svelte';
  import {
    ADVANCED_PDF_LIMITS,
    cropPdfPages,
    fillPdfForm,
    inspectPdfFormFields,
    flattenPdfForms,
    readPdfMetadata,
    readPdfPageCount,
    replacePdfBookmarks,
    resizePdfPages,
    updatePdfMetadata,
    type PdfBookmark,
    type PdfFormFieldInfo,
    type PdfFormValues,
    type PdfMetadata,
    type StandardPageSize,
    type ResizeOrientation,
    type ResizeFit
  } from '#lib/pdf/advanced-pdf.ts';

  type Mode = 'crop' | 'resize' | 'forms' | 'metadata' | 'bookmarks' | 'batch';
  type BatchStep = 'crop' | 'resize' | 'metadata' | 'flatten';

  let mode: Mode = 'crop';
  let file: File | null = null;
  let batchFiles: File[] = [];
  let pageCount = 0;
  let pageSelection = '';
  let busy = false;
  let error = '';
  let status = '';
  let formFields: PdfFormFieldInfo[] = [];
  let formValues: PdfFormValues = {};
  let flattenAfterFill = false;
  let cropMargins = { top: 0, right: 0, bottom: 0, left: 0 };
  let pageSize: StandardPageSize = 'a4';
  let orientation: ResizeOrientation = 'match';
  let fit: ResizeFit = 'contain';
  let metadata: PdfMetadata = {
    title: '',
    author: '',
    subject: '',
    keywords: '',
    creator: '',
    producer: '',
    language: ''
  };
  let bookmarks: PdfBookmark[] = [];
  let bookmarkImportNotice = '';
  let results: { name: string; url: string; size: number; blob: Blob }[] = [];
  let batchSteps: Record<BatchStep, boolean> = {
    crop: false,
    resize: false,
    metadata: false,
    flatten: false
  };
  let batchProgress = { completed: 0, total: 0, current: '' };
  let batchAbortController: AbortController | null = null;
  const MAX_BATCH_OUTPUT_BYTES = ADVANCED_PDF_LIMITS.maxBatchOutputBytes;
  let hasSavedWorkflow = false;
  let appReady = false;
  let fromStudio = false;
  let previewBusy = false;
  let previewReady = false;
  let previewRendered = false;
  let previewError = '';
  let previewPageNumber = 1;
  let sourcePreviewCanvas: HTMLCanvasElement | undefined;
  let outputPreviewCanvas: HTMLCanvasElement | undefined;

  onMount(() => {
    try {
      hasSavedWorkflow = Boolean(localStorage.getItem('pdf-utils-batch-workflow'));
    } catch {
      hasSavedWorkflow = false;
    }
    const studioFile = getStudioFile();
    if (studioFile) {
      fromStudio = true;
      void inspectFile(studioFile);
    }
    appReady = true;
  });

  onDestroy(() => {
    batchAbortController?.abort();
    for (const result of results) URL.revokeObjectURL(result.url);
  });

  function clearPreview() {
    previewReady = false;
    previewRendered = false;
    previewError = '';
    sourcePreviewCanvas = undefined;
    outputPreviewCanvas = undefined;
  }

  async function renderPreview(canvas: HTMLCanvasElement, bytes: Uint8Array, pageNumber: number) {
    const task = await createPdfDocumentTask(
      new Blob([bytes as BlobPart], { type: 'application/pdf' })
    );
    try {
      const document = await task.promise;
      const page = await document.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(1, 560 / baseViewport.width) });
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('A 2D canvas is unavailable for the PDF preview.');
      }
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      page.cleanup();
    } finally {
      await task.destroy();
    }
  }

  async function previewChanges() {
    if (!file || previewBusy || (mode !== 'crop' && mode !== 'resize')) return;
    previewBusy = true;
    previewRendered = false;
    previewError = '';
    try {
      const source = new Uint8Array(await file.arrayBuffer());
      const selectedPages = pageNumbersFromInput(pageSelection);
      previewPageNumber = selectedPages[0] ?? 1;
      const output =
        mode === 'crop'
          ? await cropPdfPages(source, cropMargins, selectedPages)
          : await resizePdfPages(source, pageSize, orientation, fit, selectedPages);
      previewReady = true;
      await tick();
      if (!sourcePreviewCanvas || !outputPreviewCanvas) {
        throw new Error('The preview surfaces could not be created.');
      }
      await renderPreview(sourcePreviewCanvas, source, previewPageNumber);
      await renderPreview(outputPreviewCanvas, output, previewPageNumber);
      previewRendered = true;
    } catch (cause) {
      previewReady = false;
      previewRendered = false;
      previewError =
        cause instanceof Error ? cause.message : 'The PDF preview could not be rendered.';
    } finally {
      previewBusy = false;
    }
  }

  function clearResults() {
    for (const result of results) URL.revokeObjectURL(result.url);
    results = [];
  }

  function clearBatch() {
    if (busy) return;
    clearResults();
    batchFiles = [];
    batchProgress = { completed: 0, total: 0, current: '' };
    const input = document.getElementById('batch-files') as HTMLInputElement | null;
    if (input) input.value = '';
    error = '';
    status = 'Batch files and generated outputs cleared from this page.';
  }
  function pageNumbersFromInput(value: string): number[] {
    if (!value.trim()) return [];
    const output: number[] = [];
    for (const token of value.split(',')) {
      const match = token.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!match) throw new Error('Enter pages like 1, 3-5, or leave blank for all pages.');
      const start = Number(match[1]);
      const end = Number(match[2] ?? match[1]);
      if (start < 1 || end < start || end - start > 499) {
        throw new Error('Check the page range. Only ascending ranges are supported.');
      }
      for (let page = start; page <= end; page += 1) output.push(page);
    }
    return [...new Set(output)];
  }

  function addResult(name: string, bytes: Uint8Array) {
    const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
    results = [...results, { name, url: URL.createObjectURL(blob), size: blob.size, blob }];
  }

  async function inspectFile(nextFile: File) {
    error = '';
    status = '';
    clearResults();
    clearPreview();
    file = nextFile;
    bookmarks = [];
    bookmarkImportNotice = '';
    try {
      if (nextFile.size > ADVANCED_PDF_LIMITS.maxInputBytes) {
        throw new Error('This PDF exceeds the 150 MB processing limit.');
      }
      const bytes = new Uint8Array(await nextFile.arrayBuffer());
      pageCount = await readPdfPageCount(bytes);
      metadata = await readPdfMetadata(bytes);
      formFields = mode === 'forms' ? await inspectPdfFormFields(bytes) : [];
      formValues = Object.fromEntries(formFields.map((field) => [field.name, field.value]));
      if (mode === 'bookmarks') {
        const imported = await readTopLevelBookmarks(nextFile);
        bookmarks = imported.bookmarks;
        bookmarkImportNotice = imported.notice;
      } else {
        bookmarks = [];
        bookmarkImportNotice = '';
      }
      status = `${nextFile.name} · ${pageCount} pages loaded.`;
    } catch (cause) {
      file = null;
      pageCount = 0;
      bookmarks = [];
      bookmarkImportNotice = '';
      error = cause instanceof Error ? cause.message : 'The selected PDF could not be opened.';
    }
  }

  async function readTopLevelBookmarks(nextFile: File): Promise<{
    bookmarks: PdfBookmark[];
    notice: string;
  }> {
    const loadingTask = await createPdfDocumentTask(nextFile);
    try {
      const document = await loadingTask.promise;
      const outline = await document.getOutline();
      const imported: PdfBookmark[] = [];
      let skipped = 0;
      let sequence = 0;

      const visit = async (
        items: NonNullable<typeof outline>,
        parentId: string | null,
        depth: number
      ): Promise<void> => {
        for (const item of items) {
          if (
            imported.length >= ADVANCED_PDF_LIMITS.maxBookmarks ||
            depth > ADVANCED_PDF_LIMITS.maxBookmarkDepth
          ) {
            skipped += 1;
            continue;
          }

          try {
            const destination =
              typeof item.dest === 'string' ? await document.getDestination(item.dest) : item.dest;
            if (!Array.isArray(destination) || !destination[0] || !item.title.trim()) {
              skipped += 1;
              continue;
            }

            const pageIndex = await document.getPageIndex(destination[0]);
            if (pageIndex < 0 || pageIndex >= document.numPages) {
              skipped += 1;
              continue;
            }

            const id = `imported-bookmark-${sequence++}`;
            imported.push({
              id,
              parentId,
              title: item.title.trim().slice(0, 200),
              pageNumber: pageIndex + 1
            });
            if (item.items?.length) await visit(item.items, id, depth + 1);
          } catch {
            skipped += 1;
          }
        }
      };

      await visit(outline ?? [], null, 1);
      const notices = [];
      if (skipped) notices.push(`${skipped} unsupported or excess bookmark(s) were skipped.`);
      return { bookmarks: imported, notice: notices.join(' ') };
    } finally {
      await loadingTask.destroy().catch(() => undefined);
    }
  }

  async function chooseSingle(event: Event) {
    const target = event.currentTarget as HTMLInputElement;
    const nextFile = target.files?.[0];
    if (nextFile) await inspectFile(nextFile);
    target.value = '';
  }

  function chooseBatch(event: Event) {
    const target = event.currentTarget as HTMLInputElement;
    batchFiles = Array.from(target.files ?? []);
    target.value = '';
    clearResults();
    error = '';
    status = '';
    const totalBytes = batchFiles.reduce((total, item) => total + item.size, 0);
    if (batchFiles.length > 100) {
      error = 'A batch can contain up to 100 PDFs.';
      batchFiles = [];
    } else if (totalBytes > ADVANCED_PDF_LIMITS.maxBatchInputBytes) {
      error = 'The combined batch selection must be 500 MB or smaller.';
      batchFiles = [];
    } else if (batchFiles.some((item) => item.size > ADVANCED_PDF_LIMITS.maxInputBytes)) {
      error = 'Each PDF in the batch must be 150 MB or smaller.';
      batchFiles = [];
    }
  }

  async function applyStep(
    bytes: Uint8Array,
    step: BatchStep,
    selectedPages?: number[]
  ): Promise<Uint8Array> {
    if (step === 'crop') return cropPdfPages(bytes, cropMargins, selectedPages);
    if (step === 'resize') return resizePdfPages(bytes, pageSize, orientation, fit, selectedPages);
    if (step === 'metadata') return updatePdfMetadata(bytes, metadata);
    return flattenPdfForms(bytes);
  }

  async function runSingle() {
    if (!file || busy) return;
    busy = true;
    error = '';
    status = '';
    clearResults();
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const selectedPages =
        mode === 'crop' || mode === 'resize' ? pageNumbersFromInput(pageSelection) : [];
      let output: Uint8Array;
      if (mode === 'crop') output = await cropPdfPages(bytes, cropMargins, selectedPages);
      else if (mode === 'resize') {
        output = await resizePdfPages(bytes, pageSize, orientation, fit, selectedPages);
      } else if (mode === 'forms') output = await fillPdfForm(bytes, formValues, flattenAfterFill);
      else if (mode === 'metadata') output = await updatePdfMetadata(bytes, metadata);
      else output = await replacePdfBookmarks(bytes, bookmarks);
      addResult(file.name.replace(/\.pdf$/i, '') + '-updated.pdf', output);
      status = 'A new PDF copy is ready. The original file has not been changed.';
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'The PDF could not be processed.';
    } finally {
      busy = false;
    }
  }

  async function runBatch() {
    if (!batchFiles.length || busy) return;
    const steps = (['crop', 'resize', 'metadata', 'flatten'] as const).filter(
      (step) => batchSteps[step]
    );
    if (!steps.length) {
      error = 'Choose at least one batch step.';
      return;
    }
    busy = true;
    error = '';
    status = '';
    clearResults();
    batchProgress = { completed: 0, total: batchFiles.length, current: '' };
    const controller = new AbortController();
    batchAbortController = controller;
    let failed = 0;
    let outputBytes = 0;
    let cancelled = false;

    // Process one source at a time and cap retained output bytes to protect tab memory.
    try {
      for (let index = 0; index < batchFiles.length; index += 1) {
        if (controller.signal.aborted) {
          cancelled = true;
          break;
        }
        const item = batchFiles[index];
        batchProgress = { completed: index, total: batchFiles.length, current: item.name };
        status = 'Processing ' + (index + 1) + ' of ' + batchFiles.length + ': ' + item.name;
        try {
          let current: Uint8Array<ArrayBufferLike> = new Uint8Array(await item.arrayBuffer());
          const selectedPages =
            steps.includes('crop') || steps.includes('resize')
              ? pageNumbersFromInput(pageSelection)
              : [];
          for (const step of steps) {
            if (controller.signal.aborted) throw new Error('Batch cancelled.');
            current = await applyStep(current, step, selectedPages);
            if (controller.signal.aborted) throw new Error('Batch cancelled.');
          }
          if (outputBytes + current.byteLength > MAX_BATCH_OUTPUT_BYTES) {
            throw new Error('The combined batch output limit of 400 MB would be exceeded.');
          }
          outputBytes += current.byteLength;
          addResult(item.name.replace(/\.pdf$/i, '') + '-processed.pdf', current);
        } catch (cause) {
          if (controller.signal.aborted) {
            cancelled = true;
            break;
          }
          failed += 1;
          error +=
            item.name +
            ': ' +
            (cause instanceof Error ? cause.message : 'This file could not be processed.') +
            '\n';
        }
        batchProgress = { completed: index + 1, total: batchFiles.length, current: item.name };
      }
    } finally {
      batchAbortController = null;
      busy = false;
    }

    if (cancelled || controller.signal.aborted) {
      status =
        'Batch cancelled after ' +
        batchProgress.completed +
        ' of ' +
        batchFiles.length +
        ' files. Completed outputs remain available.';
    } else {
      status =
        'Batch finished: ' + (batchFiles.length - failed) + ' succeeded, ' + failed + ' failed.';
    }
  }

  function saveWorkflow() {
    try {
      localStorage.setItem(
        'pdf-utils-batch-workflow',
        JSON.stringify({
          batchSteps,
          cropMargins,
          pageSize,
          orientation,
          fit,
          pageSelection,
          metadata
        })
      );
      hasSavedWorkflow = true;
      status = 'Workflow settings saved on this device. No PDF documents are stored.';
    } catch {
      error = 'Workflow settings could not be saved in this browser.';
    }
  }

  function clearSavedWorkflow() {
    try {
      localStorage.removeItem('pdf-utils-batch-workflow');
      hasSavedWorkflow = false;
      status = 'Saved workflow preset removed from this browser.';
    } catch {
      error = 'The saved workflow preset could not be removed from this browser.';
    }
  }

  function loadWorkflow() {
    try {
      const raw = localStorage.getItem('pdf-utils-batch-workflow');
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        batchSteps?: Record<BatchStep, boolean>;
        cropMargins?: typeof cropMargins;
        pageSize?: StandardPageSize;
        orientation?: ResizeOrientation;
        fit?: ResizeFit;
        pageSelection?: string;
        metadata?: PdfMetadata;
      };
      if (saved.batchSteps) batchSteps = { ...batchSteps, ...saved.batchSteps };
      if (saved.cropMargins) cropMargins = { ...cropMargins, ...saved.cropMargins };
      if (saved.pageSize && ['a4', 'a3', 'letter', 'legal'].includes(saved.pageSize))
        pageSize = saved.pageSize;
      if (saved.orientation && ['match', 'portrait', 'landscape'].includes(saved.orientation))
        orientation = saved.orientation;
      if (saved.fit && ['contain', 'stretch'].includes(saved.fit)) fit = saved.fit;
      if (typeof saved.pageSelection === 'string') pageSelection = saved.pageSelection;
      if (saved.metadata) metadata = { ...metadata, ...saved.metadata };
      status = 'Saved workflow settings loaded.';
    } catch {
      error = 'The saved workflow preset is invalid.';
    }
  }

  function changeMode() {
    clearPreview();
    error = '';
    status = '';
    clearResults();
    if (mode === 'forms' && file) void inspectFile(file);
  }

  let bookmarkSequence = 0;

  function addBookmark(parentId: string | null = null) {
    if (bookmarks.length >= ADVANCED_PDF_LIMITS.maxBookmarks) return;
    bookmarks = [
      ...bookmarks,
      {
        id: `new-bookmark-${bookmarkSequence++}`,
        parentId,
        title: '',
        pageNumber: 1
      }
    ];
  }

  function getBookmarkDepth(id: string): number {
    let depth = 0;
    let current = bookmarks.find((bookmark) => bookmark.id === id);
    const visited = new Set<string>();
    while (current?.parentId && !visited.has(current.parentId)) {
      visited.add(current.parentId);
      depth += 1;
      current = bookmarks.find((bookmark) => bookmark.id === current?.parentId);
    }
    return depth;
  }

  function isBookmarkDescendant(candidateId: string, ancestorId: string): boolean {
    let current = bookmarks.find((bookmark) => bookmark.id === candidateId);
    const visited = new Set<string>();
    while (current?.parentId && !visited.has(current.parentId)) {
      if (current.parentId === ancestorId) return true;
      visited.add(current.parentId);
      current = bookmarks.find((bookmark) => bookmark.id === current?.parentId);
    }
    return false;
  }

  function removeBookmark(index: number) {
    const selected = bookmarks[index];
    if (!selected) return;
    const removeIds = new Set([selected.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const bookmark of bookmarks) {
        if (bookmark.parentId && removeIds.has(bookmark.parentId) && !removeIds.has(bookmark.id)) {
          removeIds.add(bookmark.id);
          changed = true;
        }
      }
    }
    bookmarks = bookmarks.filter((bookmark) => !removeIds.has(bookmark.id));
  }

  function moveBookmark(index: number, offset: -1 | 1) {
    const bookmark = bookmarks[index];
    if (!bookmark) return;
    const siblings = bookmarks
      .map((item, itemIndex) => ({ item, itemIndex }))
      .filter(({ item }) => item.parentId === bookmark.parentId);
    const siblingIndex = siblings.findIndex(({ item }) => item.id === bookmark.id);
    const target = siblings[siblingIndex + offset];
    if (!target) return;
    const reordered = [...bookmarks];
    [reordered[index], reordered[target.itemIndex]] = [
      reordered[target.itemIndex],
      reordered[index]
    ];
    bookmarks = reordered;
  }

  function canMoveBookmark(index: number, offset: -1 | 1): boolean {
    const bookmark = bookmarks[index];
    if (!bookmark) return false;
    const siblings = bookmarks.filter((item) => item.parentId === bookmark.parentId);
    const siblingIndex = siblings.findIndex((item) => item.id === bookmark.id);
    return siblingIndex + offset >= 0 && siblingIndex + offset < siblings.length;
  }
</script>

<svelte:head>
  <title>Advanced PDF tools — PDF Utils</title>
  <meta
    name="description"
    content="Crop and resize pages, fill PDF forms, edit metadata and bookmarks, and run repeatable local batch workflows."
  />
</svelte:head>

<main class="mx-auto w-full max-w-5xl px-5 py-8 sm:px-8" data-app-ready={appReady}>
  <header class="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
    <div>
      <a
        class="text-sm font-semibold text-brand-700 no-underline hover:underline"
        href={resolve('/')}
      >
        {fromStudio ? '← Back to PDF Studio' : '← All PDF tools'}
      </a>
      <h1 class="mb-1 mt-3 text-3xl font-bold tracking-tight text-ink">Advanced PDF workspace</h1>
      <p class="mb-0 max-w-2xl text-sm leading-6 text-muted">
        Local editing, form handling, document metadata, bookmarks, and repeatable batch workflows.
        Source PDFs are never overwritten.
      </p>
    </div>
    <span
      class="rounded-full border border-line bg-surface-muted px-3 py-1.5 text-xs font-semibold text-muted"
    >
      Processed on this device
    </span>
  </header>

  <section class="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-7">
    <label class="mb-2 block text-sm font-semibold text-ink" for="advanced-mode">
      Choose a tool
    </label>
    <select
      id="advanced-mode"
      class="mb-6 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-ink"
      bind:value={mode}
      onchange={changeMode}
    >
      <option value="crop">Crop pages</option>
      <option value="resize">Resize page size</option>
      <option value="forms">Fill and flatten forms</option>
      <option value="metadata">Edit document metadata</option>
      <option value="bookmarks">Page bookmarks</option>
      <option value="batch">Batch workflow</option>
    </select>

    {#if mode === 'batch'}
      <div class="mb-5">
        <label class="mb-2 block text-sm font-semibold text-ink" for="batch-files">
          Choose PDFs (up to 100, 500 MB total)
        </label>
        <input
          id="batch-files"
          class="block w-full rounded-lg border border-line bg-surface px-3 py-3 text-sm text-ink"
          type="file"
          accept="application/pdf,.pdf"
          multiple
          aria-label="Choose PDFs"
          onchange={chooseBatch}
        />
        <p class="mt-2 text-xs text-muted">
          {batchFiles.length} file(s) selected. Each output is processed independently.
        </p>
        {#if batchFiles.length > 0 || results.length > 0}
          <button
            class="mt-3 rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
            type="button"
            data-testid="clear-batch-files"
            disabled={busy}
            onclick={clearBatch}
          >
            Clear batch files and outputs
          </button>
        {/if}
        {#if batchFiles.length > 0}
          <ul
            class="mt-3 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-line bg-surface-muted p-3"
            aria-label="Selected PDF files"
          >
            {#each batchFiles as batchFile, index (index)}
              <li class="flex min-w-0 items-center justify-between gap-3 text-xs">
                <span
                  data-testid="batch-selected-file-name"
                  class="min-w-0 truncate font-medium text-ink"
                  title={batchFile.name}
                >
                  {batchFile.name}
                </span>
                <PdfPreviewControl file={batchFile} />
                <span class="shrink-0 text-muted">
                  {(batchFile.size / (1024 * 1024)).toFixed(2)} MB
                </span>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
      <fieldset class="mb-5 rounded-xl border border-line p-4">
        <legend class="px-1 text-sm font-semibold text-ink">Workflow steps (in this order)</legend>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" bind:checked={batchSteps.crop} /> Crop selected pages
          </label>
          <label class="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" bind:checked={batchSteps.resize} /> Resize pages
          </label>
          <label class="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" bind:checked={batchSteps.metadata} /> Update metadata
          </label>
          <label class="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" bind:checked={batchSteps.flatten} /> Flatten interactive forms
          </label>
        </div>
      </fieldset>
      <div class="mb-5 grid gap-4 sm:grid-cols-2">
        <label class="text-sm font-medium text-ink" for="batch-pages">
          Pages (blank = all pages)
          <input
            id="batch-pages"
            class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
            bind:value={pageSelection}
            placeholder="1, 3-5"
          />
        </label>
        <label class="text-sm font-medium text-ink" for="batch-size">
          Output page size
          <select
            id="batch-size"
            class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
            bind:value={pageSize}
          >
            <option value="a4">A4</option>
            <option value="a3">A3</option>
            <option value="letter">US Letter</option>
            <option value="legal">US Legal</option>
          </select>
        </label>
        <label class="text-sm font-medium text-ink" for="batch-orientation">
          Orientation
          <select
            id="batch-orientation"
            class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
            bind:value={orientation}
          >
            <option value="match">Match each source</option>
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </select>
        </label>
        <label class="text-sm font-medium text-ink" for="batch-fit">
          Content fitting
          <select
            id="batch-fit"
            class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
            bind:value={fit}
          >
            <option value="contain">Contain (preserve proportions)</option>
            <option value="stretch">Stretch (may distort)</option>
          </select>
        </label>
      </div>
      <fieldset class="mb-5 rounded-xl border border-line p-4">
        <legend class="px-1 text-sm font-semibold text-ink">Crop margins (%)</legend>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label class="text-xs font-medium text-muted" for="batch-crop-top">
            Top
            <input
              id="batch-crop-top"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              type="number"
              min="0"
              max="45"
              bind:value={cropMargins.top}
            />
          </label>
          <label class="text-xs font-medium text-muted" for="batch-crop-right">
            Right
            <input
              id="batch-crop-right"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              type="number"
              min="0"
              max="45"
              bind:value={cropMargins.right}
            />
          </label>
          <label class="text-xs font-medium text-muted" for="batch-crop-bottom">
            Bottom
            <input
              id="batch-crop-bottom"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              type="number"
              min="0"
              max="45"
              bind:value={cropMargins.bottom}
            />
          </label>
          <label class="text-xs font-medium text-muted" for="batch-crop-left">
            Left
            <input
              id="batch-crop-left"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              type="number"
              min="0"
              max="45"
              bind:value={cropMargins.left}
            />
          </label>
        </div>
      </fieldset>
      <fieldset class="mb-5 rounded-xl border border-line p-4">
        <legend class="px-1 text-sm font-semibold text-ink">Metadata to apply to each file</legend>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="text-xs font-medium text-muted" for="batch-meta-title">
            Title
            <input
              id="batch-meta-title"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={metadata.title}
            />
          </label>
          <label class="text-xs font-medium text-muted" for="batch-meta-author">
            Author
            <input
              id="batch-meta-author"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={metadata.author}
            />
          </label>
          <label class="text-xs font-medium text-muted" for="batch-meta-subject">
            Subject
            <input
              id="batch-meta-subject"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={metadata.subject}
            />
          </label>
          <label class="text-xs font-medium text-muted" for="batch-meta-keywords">
            Keywords
            <input
              id="batch-meta-keywords"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={metadata.keywords}
            />
          </label>
          <label class="text-xs font-medium text-muted" for="batch-meta-creator">
            Creator
            <input
              id="batch-meta-creator"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={metadata.creator}
            />
          </label>
          <label class="text-xs font-medium text-muted" for="batch-meta-producer">
            Producer
            <input
              id="batch-meta-producer"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={metadata.producer}
            />
          </label>
          <label class="text-xs font-medium text-muted" for="batch-meta-language">
            Language tag
            <input
              id="batch-meta-language"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={metadata.language}
            />
          </label>
        </div>
      </fieldset>
      <p class="mb-3 text-xs text-muted">
        The same selected page range, dimensions, crop margins and metadata are applied to each
        file. Each source PDF is opened, transformed and released one at a time. Form flattening is
        irreversible in the exported copy.
      </p>
      {#if hasSavedWorkflow}
        <button
          class="mr-2 rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
          type="button"
          onclick={loadWorkflow}
        >
          Load saved preset
        </button>
        <button
          class="mr-2 rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
          type="button"
          onclick={clearSavedWorkflow}
        >
          Clear saved preset
        </button>
      {/if}
      <button
        class="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
        type="button"
        onclick={saveWorkflow}
      >
        Save workflow preset
      </button>
    {:else}
      <div class="mb-5">
        <label class="mb-2 block text-sm font-semibold text-ink" for="single-file">
          Choose a PDF
        </label>
        <input
          id="single-file"
          class="block w-full rounded-lg border border-line bg-surface px-3 py-3 text-sm text-ink"
          type="file"
          accept="application/pdf,.pdf"
          onchange={chooseSingle}
        />
        {#if file}
          <p class="mt-2 text-xs text-muted" data-testid="advanced-selected-file-name">
            {file.name} · {pageCount} page(s) · {(file.size / 1024 / 1024).toFixed(2)} MB
          </p>
          <div class="mt-3">
            <PdfPreviewControl {file} />
          </div>
        {/if}
      </div>

      {#if mode === 'crop'}
        <h2 class="mb-2 text-lg font-semibold text-ink">Crop visible page area</h2>
        <p class="mb-4 text-sm leading-6 text-muted">
          Crop margins are percentages of displayed edges and adapt to page rotation. This changes
          the visible CropBox only; it does not erase hidden content or securely redact information.
        </p>
        <label class="mb-1 block text-sm font-medium text-ink" for="crop-pages">
          Pages (blank = all pages)
        </label>
        <input
          id="crop-pages"
          class="mb-4 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
          bind:value={pageSelection}
          placeholder="1, 3-5"
        />
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label class="text-xs font-medium text-muted" for="crop-top">
            Top (%)<input
              id="crop-top"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              type="number"
              min="0"
              max="45"
              bind:value={cropMargins.top}
            />
          </label>
          <label class="text-xs font-medium text-muted" for="crop-right">
            Right (%)<input
              id="crop-right"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              type="number"
              min="0"
              max="45"
              bind:value={cropMargins.right}
            />
          </label>
          <label class="text-xs font-medium text-muted" for="crop-bottom">
            Bottom (%)<input
              id="crop-bottom"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              type="number"
              min="0"
              max="45"
              bind:value={cropMargins.bottom}
            />
          </label>
          <label class="text-xs font-medium text-muted" for="crop-left">
            Left (%)<input
              id="crop-left"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              type="number"
              min="0"
              max="45"
              bind:value={cropMargins.left}
            />
          </label>
        </div>
        <div class="mt-5">
          <button
            class="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
            type="button"
            disabled={!file || previewBusy}
            onclick={previewChanges}
          >
            {previewBusy ? 'Preparing preview…' : 'Preview changes'}
          </button>
        </div>
      {:else if mode === 'resize'}
        <h2 class="mb-2 text-lg font-semibold text-ink">Resize pages</h2>
        <p class="mb-4 text-sm leading-6 text-muted">
          Page content and annotations are scaled with the selected page boxes. Proportional fit
          preserves aspect ratio; stretch fills the target but may distort content.
        </p>
        <label class="mb-4 block text-sm font-medium text-ink" for="resize-pages">
          Pages (blank = all pages)
          <input
            id="resize-pages"
            class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
            bind:value={pageSelection}
            placeholder="1, 3-5"
          />
        </label>
        <div class="grid gap-4 sm:grid-cols-3">
          <label class="text-sm font-medium text-ink">
            Page size<select
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={pageSize}
            >
              <option value="a4">A4</option><option value="a3">A3</option><option value="letter">
                US Letter
              </option><option value="legal">US Legal</option>
            </select>
          </label>
          <label class="text-sm font-medium text-ink">
            Orientation<select
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={orientation}
            >
              <option value="match">Match source</option><option value="portrait">
                Portrait
              </option><option value="landscape">Landscape</option>
            </select>
          </label>
          <label class="text-sm font-medium text-ink">
            Content fitting<select
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={fit}
            >
              <option value="contain">Contain (keep proportions)</option><option value="stretch">
                Stretch (may distort)
              </option>
            </select>
          </label>
        </div>
        <div class="mt-5">
          <button
            class="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
            type="button"
            disabled={!file || previewBusy}
            onclick={previewChanges}
          >
            {previewBusy ? 'Preparing preview…' : 'Preview changes'}
          </button>
        </div>
      {:else if mode === 'forms'}
        <h2 class="mb-2 text-lg font-semibold text-ink">Fill supported form fields</h2>
        <p class="mb-4 text-sm leading-6 text-muted">
          Text, checkbox, dropdown, radio and option-list fields are supported. Digital signature
          fields are not signed by this tool.
        </p>
        {#if file && formFields.length === 0}<p
            class="rounded-lg bg-surface-muted p-3 text-sm text-muted"
          >
            No supported interactive form fields were found in this PDF.
          </p>{/if}
        <div class="grid gap-4 sm:grid-cols-2">
          {#each formFields as field}
            <div class="min-w-0">
              <label class="mb-1 block text-sm font-medium text-ink" for={'field-' + field.name}>
                {field.name}
                <span class="font-normal text-muted">({field.type.replace('PDF', '')})</span>
              </label>
              {#if field.type === 'PDFCheckBox'}
                <input
                  id={'field-' + field.name}
                  type="checkbox"
                  checked={Boolean(formValues[field.name])}
                  onchange={(event) =>
                    (formValues = {
                      ...formValues,
                      [field.name]: (event.currentTarget as HTMLInputElement).checked
                    })}
                />
              {:else if field.options.length > 0}
                <select
                  id={'field-' + field.name}
                  class="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                  value={String(formValues[field.name] ?? '')}
                  onchange={(event) =>
                    (formValues = {
                      ...formValues,
                      [field.name]: (event.currentTarget as HTMLSelectElement).value
                    })}
                >
                  <option value="">Choose an option</option>
                  {#each field.options as option}<option value={option}>{option}</option>{/each}
                </select>
              {:else if field.editable}
                <input
                  id={'field-' + field.name}
                  class="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                  type="text"
                  value={String(formValues[field.name] ?? '')}
                  onchange={(event) =>
                    (formValues = {
                      ...formValues,
                      [field.name]: (event.currentTarget as HTMLInputElement).value
                    })}
                />
              {:else}<p class="text-xs text-muted">This field type is not editable here.</p>{/if}
            </div>
          {/each}
        </div>
        <label class="mt-5 flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" bind:checked={flattenAfterFill} /><span>
            <strong>Flatten form fields after filling</strong><br /><span
              class="text-xs text-muted"
            >
              Irreversible in the exported copy. Fields will no longer be interactive.
            </span>
          </span>
        </label>
      {:else if mode === 'metadata'}
        <h2 class="mb-2 text-lg font-semibold text-ink">Document metadata</h2>
        <p class="mb-4 text-sm text-muted">
          Updates common PDF Info fields and matching XMP properties while preserving unrelated XMP
          entries. Malformed, filtered, or ambiguous XMP packets are rejected rather than
          overwritten.
        </p>
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="text-sm font-medium text-ink" for="meta-title">
            Title<input
              id="meta-title"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={metadata.title}
            />
          </label>
          <label class="text-sm font-medium text-ink" for="meta-author">
            Author<input
              id="meta-author"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={metadata.author}
            />
          </label>
          <label class="text-sm font-medium text-ink" for="meta-subject">
            Subject<input
              id="meta-subject"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={metadata.subject}
            />
          </label>
          <label class="text-sm font-medium text-ink" for="meta-keywords">
            Keywords<input
              id="meta-keywords"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={metadata.keywords}
            />
          </label>
          <label class="text-sm font-medium text-ink" for="meta-creator">
            Creator<input
              id="meta-creator"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={metadata.creator}
            />
          </label>
          <label class="text-sm font-medium text-ink" for="meta-producer">
            Producer<input
              id="meta-producer"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={metadata.producer}
            />
          </label>
          <label class="text-sm font-medium text-ink" for="meta-language">
            Language tag<input
              id="meta-language"
              class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              bind:value={metadata.language}
            />
          </label>
        </div>
      {:else if mode === 'bookmarks'}
        <h2 class="mb-2 text-lg font-semibold text-ink">Edit hierarchical page bookmarks</h2>
        <p class="mb-4 text-sm leading-6 text-muted">
          Import and edit nested page bookmarks, change their parent, reorder siblings, and add or
          remove branches. External web links and unsupported destination actions are skipped.
          Nesting is limited to 8 levels and 200 entries.
        </p>
        {#if bookmarkImportNotice}
          <p
            class="mb-3 rounded-lg border border-line bg-surface-muted p-3 text-xs text-muted"
            role="status"
          >
            {bookmarkImportNotice}
          </p>
        {:else if bookmarks.length === 0}
          <p class="mb-3 text-sm text-muted">
            No existing page bookmarks were found. Add one below.
          </p>
        {/if}
        <div class="space-y-3">
          {#each bookmarks as bookmark, index (bookmark.id)}
            <div
              class="rounded-lg border border-line bg-surface p-3"
              style={'margin-left: ' + getBookmarkDepth(bookmark.id) * 1.25 + 'rem'}
            >
              <div
                class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_110px_minmax(140px,0.7fr)_auto_auto_auto]"
              >
                <label class="text-xs font-medium text-muted" for={'bookmark-title-' + index}>
                  Bookmark title<input
                    id={'bookmark-title-' + index}
                    class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                    bind:value={bookmark.title}
                  />
                </label>
                <label class="text-xs font-medium text-muted" for={'bookmark-page-' + index}>
                  Page<input
                    id={'bookmark-page-' + index}
                    class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                    type="number"
                    min="1"
                    max={pageCount || 500}
                    bind:value={bookmark.pageNumber}
                  />
                </label>
                <label class="text-xs font-medium text-muted" for={'bookmark-parent-' + index}>
                  Parent
                  <select
                    id={'bookmark-parent-' + index}
                    class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                    bind:value={bookmark.parentId}
                  >
                    <option value={null}>Top level</option>
                    {#each bookmarks as candidate}
                      {#if candidate.id !== bookmark.id && !isBookmarkDescendant(candidate.id, bookmark.id)}
                        <option value={candidate.id}>
                          {candidate.title || 'Untitled bookmark'}
                        </option>
                      {/if}
                    {/each}
                  </select>
                </label>
                <button
                  class="self-end rounded-lg border border-line px-3 py-2 text-sm text-ink hover:bg-surface-muted disabled:opacity-40"
                  type="button"
                  aria-label={'Move bookmark ' + (index + 1) + ' up'}
                  disabled={!canMoveBookmark(index, -1)}
                  onclick={() => moveBookmark(index, -1)}
                >
                  ↑
                </button>
                <button
                  class="self-end rounded-lg border border-line px-3 py-2 text-sm text-ink hover:bg-surface-muted disabled:opacity-40"
                  type="button"
                  aria-label={'Move bookmark ' + (index + 1) + ' down'}
                  disabled={!canMoveBookmark(index, 1)}
                  onclick={() => moveBookmark(index, 1)}
                >
                  ↓
                </button>
                <div class="flex gap-1 self-end">
                  <button
                    class="rounded-lg border border-line px-3 py-2 text-xs text-ink hover:bg-surface-muted"
                    type="button"
                    aria-label={'Add child bookmark under ' + (bookmark.title || index + 1)}
                    disabled={bookmarks.length >= ADVANCED_PDF_LIMITS.maxBookmarks ||
                      getBookmarkDepth(bookmark.id) + 1 >= ADVANCED_PDF_LIMITS.maxBookmarkDepth}
                    onclick={() => addBookmark(bookmark.id)}
                  >
                    + Child
                  </button>
                  <button
                    class="rounded-lg border border-line px-3 py-2 text-xs text-ink hover:bg-surface-muted"
                    type="button"
                    aria-label={'Remove bookmark ' + (index + 1)}
                    onclick={() => removeBookmark(index)}
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>
          {/each}
        </div>
        <button
          class="mt-3 rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
          type="button"
          onclick={() => addBookmark()}
          disabled={bookmarks.length >= ADVANCED_PDF_LIMITS.maxBookmarks}
        >
          Add top-level bookmark
        </button>
      {/if}
    {/if}

    {#if previewError}
      <p
        class="mt-4 rounded-lg border border-danger-200 bg-danger-50 p-3 text-sm text-danger-700"
        role="alert"
      >
        {previewError}
      </p>
    {/if}
    {#if previewReady}
      <section
        class="mt-6 rounded-xl border border-line bg-surface-muted p-4"
        aria-label="Before and after preview"
        data-preview-rendered={previewRendered}
      >
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 class="m-0 text-sm font-semibold text-ink">
            Before and after · page {previewPageNumber}
          </h2>
          <span class="text-xs text-muted">Preview only — original file remains unchanged</span>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <figure class="m-0 min-w-0">
            <figcaption class="mb-2 text-xs font-semibold text-muted">Original</figcaption>
            <div
              class="flex min-h-40 items-center justify-center overflow-auto rounded-lg border border-line bg-surface p-2"
            >
              <canvas
                id="preview-before"
                bind:this={sourcePreviewCanvas}
                class="h-auto max-w-full"
                aria-label="Original PDF page preview"
              ></canvas>
            </div>
          </figure>
          <figure class="m-0 min-w-0">
            <figcaption class="mb-2 text-xs font-semibold text-muted">
              After {mode === 'crop' ? 'cropping' : 'resizing'}
            </figcaption>
            <div
              class="flex min-h-40 items-center justify-center overflow-auto rounded-lg border border-line bg-surface p-2"
            >
              <canvas
                id="preview-after"
                bind:this={outputPreviewCanvas}
                class="h-auto max-w-full"
                aria-label="Processed PDF page preview"
              ></canvas>
            </div>
          </figure>
        </div>
      </section>
    {/if}
    {#if error}<pre
        class="mt-5 whitespace-pre-wrap rounded-lg border border-danger-200 bg-danger-50 p-3 text-sm text-danger-700"
        role="alert">{error}</pre>{/if}
    {#if status}<p
        class="mt-5 rounded-lg border border-line bg-surface-muted p-3 text-sm text-ink"
        role="status"
        aria-live="polite"
      >
        {status}
      </p>{/if}
    {#if mode === 'batch' && batchProgress.total > 0}<p
        class="mt-2 text-xs tabular-nums text-muted"
      >
        Progress: {batchProgress.completed}/{batchProgress.total} · {batchProgress.current}
      </p>{/if}

    <div class="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-5">
      {#if mode === 'batch'}
        <button
          class="rounded-lg bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50"
          type="button"
          disabled={busy || batchFiles.length === 0}
          onclick={runBatch}
        >
          {busy ? 'Processing batch…' : 'Run batch workflow'}
        </button>
        {#if busy && batchAbortController}
          <button
            class="rounded-lg border border-danger-300 px-5 py-2.5 text-sm font-semibold text-danger-700 hover:bg-danger-50"
            type="button"
            onclick={() => {
              batchAbortController?.abort();
              status =
                'Cancellation requested. The current PDF operation will finish before stopping.';
            }}
          >
            Cancel batch
          </button>
        {/if}
      {:else}
        <button
          class="rounded-lg bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50"
          type="button"
          disabled={busy || !file}
          onclick={runSingle}
        >
          {busy ? 'Processing…' : 'Process PDF'}
        </button>
      {/if}
      {#if busy}<span class="text-sm text-muted" role="status">
          Processing locally. Keep this tab open.
        </span>{/if}
    </div>

    {#if results.length > 0}
      <section class="mt-7 border-t border-line pt-5" aria-labelledby="advanced-results-title">
        <h2 id="advanced-results-title" class="mb-3 text-lg font-semibold text-ink">
          Ready to download
        </h2>
        <ul class="space-y-2">
          {#each results as result}
            <li
              class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3"
            >
              <div class="min-w-0 flex-1">
                <p class="m-0 truncate text-sm font-semibold text-ink">{result.name}</p>
                <div class="mt-2">
                  <PdfOutputPreview blob={result.blob} fileName={result.name} />
                </div>
                <p class="m-0 text-xs text-muted">{(result.size / 1024).toFixed(1)} KB</p>
              </div>
              <a
                class="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white no-underline hover:bg-brand-800"
                href={result.url}
                download={result.name}
              >
                Download PDF
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  </section>

  <footer class="mt-6 text-xs leading-5 text-muted">
    Cropping only changes the visible page box and does not delete hidden content. Form flattening
    and metadata editing create new files; source PDFs remain unchanged. Advanced bookmark editing
    replaces the PDF outline while retaining the supported hierarchy.
  </footer>
</main>
