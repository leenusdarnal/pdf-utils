<script lang="ts">
  import PdfOutputPreview from '#lib/components/PdfOutputPreview.svelte';
  import { onDestroy, tick } from 'svelte';
  import PdfPreviewControl from '#lib/components/PdfPreviewControl.svelte';
  import { PDFDocument } from 'pdf-lib';
  import {
    createPdfDocumentTask,
    type PdfDocument,
    type PdfDocumentTask,
    type PdfRenderTask
  } from '#lib/pdf/pdfjs-client.ts';
  import { hasPdfHeader } from '#lib/pdf/viewer-utils.ts';
  import {
    addPdfContentOverlays,
    MAX_CONTENT_OVERLAY_FILE_BYTES,
    MAX_CONTENT_OVERLAY_IMAGE_BYTES,
    type PdfContentOverlay
  } from '#lib/pdf/content-overlays.ts';

  export let onClose: () => void;

  interface PageInfo {
    width: number;
    height: number;
    rotation: number;
  }

  interface OverlayDraft {
    id: number;
    overlay: PdfContentOverlay;
    imageFile?: File;
    imagePreviewUrl?: string;
    label?: string;
  }

  interface PointerGesture {
    id: number;
    pointerId: number;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    startXPercent: number;
    startYPercent: number;
    startWidthPercent: number;
  }

  let sourceFile: File | null = null;
  let pageInfos: PageInfo[] = [];
  let pageNumber = 1;
  let selectedPageInfo: PageInfo | undefined;
  let selectedOverlay: OverlayDraft | undefined;
  let selectedOverlayId: number | null = null;
  let overlayDrafts: OverlayDraft[] = [];
  let nextOverlayId = 1;
  let pointerGesture: PointerGesture | null = null;
  let isRotatedPage = false;
  let canExport = false;
  let canAddText = false;
  let overlayType: 'text' | 'image' | 'signature' | 'stamp' = 'text';
  let text = 'Your text';
  let fontSize = 24;
  let textColor = '#c62828';
  let xPercent = 10;
  let yPercent = 10;
  let imageWidthPercent = 25;
  let signatureCanvas: HTMLCanvasElement;
  let signatureDrawing = false;
  let signatureHasInk = false;
  let stampPreset = 'APPROVED';
  let fileInput: HTMLInputElement;
  let previewCanvas: HTMLCanvasElement;
  let previewDocument: PdfDocument | null = null;
  let previewLoadingTask: PdfDocumentTask | null = null;
  let previewRenderTask: PdfRenderTask | null = null;
  let renderSequence = 0;
  let previewPageWidth = 0;
  let previewScale = 1;
  let isLoading = false;
  let isRendering = false;
  let isExporting = false;
  let outputBlob: Blob | null = null;
  let outputName = '';
  let outputSize = 0;
  let errorMessage = '';
  let statusMessage = 'Choose a PDF to place text and image overlays on a new copy.';

  $: selectedPageInfo = pageInfos[pageNumber - 1];
  $: selectedOverlay = overlayDrafts.find((draft) => draft.id === selectedOverlayId);
  $: isRotatedPage = Boolean(selectedPageInfo && selectedPageInfo.rotation !== 0);
  $: canAddText = Boolean(
    sourceFile && !isLoading && !isRendering && !isExporting && text.trim().length > 0
  );
  $: canExport = Boolean(
    sourceFile &&
    overlayDrafts.length > 0 &&
    !isLoading &&
    !isRendering &&
    !isExporting &&
    overlayDrafts.every(
      (draft) =>
        draft.overlay.pageNumber >= 1 &&
        draft.overlay.pageNumber <= pageInfos.length &&
        (draft.overlay.type !== 'image' || Boolean(draft.imageFile))
    )
  );

  function formatFileSize(bytes: number): string {
    if (bytes < 1_048_576) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
    return (bytes / 1_048_576).toFixed(2) + ' MB';
  }

  function resetOutput() {
    outputBlob = null;
    outputName = '';
    outputSize = 0;
    errorMessage = '';
  }

  function revokeDraftPreview(draft: OverlayDraft) {
    if (draft.imagePreviewUrl) URL.revokeObjectURL(draft.imagePreviewUrl);
  }

  function clearDrafts() {
    for (const draft of overlayDrafts) revokeDraftPreview(draft);
    overlayDrafts = [];
    selectedOverlayId = null;
    nextOverlayId = 1;
    pointerGesture = null;
  }

  async function disposePreview() {
    renderSequence += 1;
    if (previewRenderTask) {
      try {
        previewRenderTask.cancel();
      } catch {
        // The render task may already have completed.
      }
      previewRenderTask = null;
    }
    if (previewLoadingTask) {
      const task = previewLoadingTask;
      previewLoadingTask = null;
      previewDocument = null;
      try {
        await task.destroy();
      } catch {
        // Cleanup is best-effort when PDF.js has already released the document.
      }
    } else {
      previewDocument = null;
    }
  }

  async function renderPreview() {
    if (!previewDocument || !sourceFile) return;
    await tick();
    if (!previewCanvas) return;

    const sequence = ++renderSequence;
    if (previewRenderTask) {
      try {
        previewRenderTask.cancel();
      } catch {
        // Ignore a render task that has already completed.
      }
      previewRenderTask = null;
    }

    isRendering = true;
    try {
      const page = await previewDocument.getPage(pageNumber);
      if (sequence !== renderSequence || !previewCanvas) {
        page.cleanup();
        return;
      }

      const unitViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(1, 680 / unitViewport.width);
      const viewport = page.getViewport({ scale });
      const outputScale = Math.min(window.devicePixelRatio || 1, 2);

      previewCanvas.width = Math.max(1, Math.floor(viewport.width * outputScale));
      previewCanvas.height = Math.max(1, Math.floor(viewport.height * outputScale));
      previewCanvas.style.width = Math.floor(viewport.width) + 'px';
      previewCanvas.style.height = Math.floor(viewport.height) + 'px';
      previewCanvas.style.maxWidth = '100%';
      previewCanvas.style.objectFit = 'contain';

      const activeTask = page.render({
        canvas: previewCanvas,
        viewport,
        transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0]
      });
      previewRenderTask = activeTask;
      await activeTask.promise;

      if (sequence !== renderSequence) return;
      previewPageWidth = unitViewport.width;
      await tick();
      previewScale = previewPageWidth > 0 ? previewCanvas.clientWidth / previewPageWidth : scale;
      statusMessage = 'Page ' + pageNumber + ' of ' + pageInfos.length + ' ready for preview.';
    } catch (error) {
      if (sequence !== renderSequence) return;
      const name = error instanceof Error ? error.name : '';
      if (name !== 'RenderingCancelledException') {
        errorMessage =
          'This page preview could not be rendered. Try another page or reopen the PDF.';
        statusMessage = 'Preview failed.';
      }
    } finally {
      if (sequence === renderSequence) {
        previewRenderTask = null;
        isRendering = false;
      }
    }
  }

  async function loadFile(file?: File) {
    if (!file || isLoading || isExporting) return;
    isLoading = true;
    resetOutput();
    sourceFile = null;
    pageInfos = [];
    pageNumber = 1;
    clearDrafts();
    await disposePreview();

    try {
      if (file.size === 0) throw new Error('Choose a non-empty PDF file.');
      if (file.size > MAX_CONTENT_OVERLAY_FILE_BYTES) {
        throw new Error('This PDF exceeds the 150 MB limit.');
      }
      if (!(await hasPdfHeader(file))) throw new Error('This file does not look like a valid PDF.');

      let parsedDocument;
      try {
        parsedDocument = await PDFDocument.load(new Uint8Array(await file.arrayBuffer()));
      } catch {
        throw new Error(
          'This PDF could not be opened. It may be damaged, encrypted, or unsupported.'
        );
      }

      const pages = parsedDocument.getPages();
      if (pages.length < 1) throw new Error('This PDF does not contain any pages.');
      if (pages.length > 500) throw new Error('This tool supports up to 500 pages per PDF.');

      pageInfos = pages.map((page) => {
        const crop = page.getCropBox();
        return {
          width: crop.width,
          height: crop.height,
          rotation: ((page.getRotation().angle % 360) + 360) % 360
        };
      });

      const task = await createPdfDocumentTask(file);
      previewLoadingTask = task;
      previewDocument = await task.promise;
      sourceFile = file;
      statusMessage = pages.length + (pages.length === 1 ? ' page loaded.' : ' pages loaded.');
      await renderPreview();
    } catch (error) {
      sourceFile = null;
      pageInfos = [];
      errorMessage = error instanceof Error ? error.message : 'The PDF could not be opened.';
      statusMessage = 'Unable to open document.';
    } finally {
      isLoading = false;
    }
  }

  function handlePick(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    void loadFile(file);
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    void loadFile(event.dataTransfer?.files?.[0]);
  }

  async function changePage(event: Event) {
    const nextPage = Number((event.currentTarget as HTMLSelectElement).value);
    pageNumber = nextPage;
    if (selectedOverlay && selectedOverlay.overlay.pageNumber !== nextPage) {
      selectedOverlayId = null;
    }
    resetOutput();
    await renderPreview();
  }

  async function goToPage(nextPage: number) {
    if (nextPage === pageNumber) return;
    pageNumber = nextPage;
    resetOutput();
    await renderPreview();
  }

  function addTextOverlay() {
    if (!canAddText) return;
    const draft: OverlayDraft = {
      id: nextOverlayId++,
      overlay: {
        type: 'text',
        pageNumber,
        xPercent: clampPercent(xPercent),
        yPercent: clampPercent(yPercent),
        text,
        fontSize,
        color: textColor
      }
    };
    overlayDrafts = [...overlayDrafts, draft];
    selectedOverlayId = draft.id;
    overlayType = 'text';
    resetOutput();
    statusMessage = 'Text overlay added. Drag it on the preview or use the position controls.';
  }

  async function handleImagePick(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) await addImageOverlayFile(file);
  }

  async function addImageOverlayFile(file: File, label = 'Image overlay') {
    if (!sourceFile || isLoading || isExporting) return;
    resetOutput();

    if (file.size === 0 || file.size > MAX_CONTENT_OVERLAY_IMAGE_BYTES) {
      errorMessage = 'Choose a non-empty PNG or JPEG image under 25 MB.';
      return;
    }

    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const isPng =
      header.length >= 8 &&
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47 &&
      header[4] === 0x0d &&
      header[5] === 0x0a &&
      header[6] === 0x1a &&
      header[7] === 0x0a;
    const isJpeg =
      header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;

    if (!isPng && !isJpeg) {
      errorMessage = 'This image is not a valid PNG or JPEG file.';
      return;
    }

    const draft: OverlayDraft = {
      id: nextOverlayId++,
      label,
      overlay: {
        type: 'image',
        pageNumber,
        xPercent: clampPercent(xPercent),
        yPercent: clampPercent(yPercent),
        widthPercent: clampNumber(imageWidthPercent, 1, 100),
        imageType: isPng ? 'png' : 'jpeg',
        imageBytes: new Uint8Array()
      },
      imageFile: file,
      imagePreviewUrl: URL.createObjectURL(file)
    };
    overlayDrafts = [...overlayDrafts, draft];
    selectedOverlayId = draft.id;
    overlayType = 'image';
    errorMessage = '';
    statusMessage = label + ' added. Drag it to move or use the corner handle to resize.';
  }

  function signaturePoint(event: PointerEvent) {
    const rect = signatureCanvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * signatureCanvas.width,
      y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * signatureCanvas.height
    };
  }

  function startSignatureDrawing(event: PointerEvent) {
    if (!signatureCanvas || event.button !== 0 || !sourceFile || isExporting) return;
    const context = signatureCanvas.getContext('2d');
    if (!context) return;
    event.preventDefault();
    signatureDrawing = true;
    try {
      signatureCanvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional in embedded browsers.
    }
    const point = signaturePoint(event);
    context.beginPath();
    context.moveTo(point.x, point.y);
    context.lineTo(point.x + 0.1, point.y + 0.1);
    context.strokeStyle = textColor;
    context.lineWidth = 6;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.stroke();
    signatureHasInk = true;
    resetOutput();
  }

  function continueSignatureDrawing(event: PointerEvent) {
    if (!signatureDrawing || !signatureCanvas) return;
    const context = signatureCanvas.getContext('2d');
    if (!context) return;
    const point = signaturePoint(event);
    context.lineTo(point.x, point.y);
    context.stroke();
    resetOutput();
  }

  function finishSignatureDrawing() {
    signatureDrawing = false;
  }

  function clearSignature() {
    if (!signatureCanvas) return;
    const context = signatureCanvas.getContext('2d');
    context?.clearRect(0, 0, signatureCanvas.width, signatureCanvas.height);
    signatureHasInk = false;
    resetOutput();
  }

  function canvasToPngFile(canvas: HTMLCanvasElement, filename: string): Promise<File> {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('The image could not be created. Try drawing it again.'));
          return;
        }
        resolve(new File([blob], filename, { type: 'image/png' }));
      }, 'image/png');
    });
  }

  async function addSignatureOverlay() {
    if (!signatureCanvas || !signatureHasInk) return;
    try {
      const file = await canvasToPngFile(signatureCanvas, 'signature.png');
      clearSignature();
      await addImageOverlayFile(file, 'Signature');
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'The signature could not be added.';
    }
  }

  async function addStampOverlay() {
    if (!sourceFile || isExporting) return;
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 220;
    const context = canvas.getContext('2d');
    if (!context) {
      errorMessage = 'Stamp rendering is not available in this browser.';
      return;
    }

    context.strokeStyle = textColor;
    context.fillStyle = textColor;
    context.lineWidth = 14;
    context.strokeRect(12, 12, 776, 196);
    const fontSize = Math.min(84, 560 / Math.max(1, stampPreset.length * 0.62));
    context.font = '700 ' + fontSize + 'px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(stampPreset, 400, 110, 700);

    try {
      const file = await canvasToPngFile(canvas, stampPreset.toLowerCase() + '-stamp.png');
      await addImageOverlayFile(file, stampPreset + ' stamp');
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'The stamp could not be added.';
    }
  }

  function clampNumber(value: number, min: number, max: number): number {
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
  }

  function clampPercent(value: number): number {
    return clampNumber(value, 0, 100);
  }

  function updateDraft(id: number, patch: Partial<PdfContentOverlay>) {
    overlayDrafts = overlayDrafts.map((draft) =>
      draft.id === id
        ? { ...draft, overlay: { ...draft.overlay, ...patch } as PdfContentOverlay }
        : draft
    );
    resetOutput();
  }

  function selectOverlay(id: number) {
    const draft = overlayDrafts.find((item) => item.id === id);
    if (!draft) return;
    selectedOverlayId = id;
    overlayType = draft.overlay.type;
    xPercent = draft.overlay.xPercent;
    yPercent = draft.overlay.yPercent;

    if (draft.overlay.type === 'text') {
      text = draft.overlay.text;
      fontSize = draft.overlay.fontSize;
      textColor = draft.overlay.color;
    } else {
      imageWidthPercent = draft.overlay.widthPercent;
    }

    if (draft.overlay.pageNumber !== pageNumber) {
      void goToPage(draft.overlay.pageNumber);
    }
  }

  function updateText(event: Event) {
    text = (event.currentTarget as HTMLTextAreaElement).value;
    resetOutput();
  }

  function updateFontSize(event: Event) {
    fontSize = Number((event.currentTarget as HTMLInputElement).value);
    resetOutput();
  }

  function updateTextColor(event: Event) {
    textColor = (event.currentTarget as HTMLInputElement).value;
    resetOutput();
  }

  function applySelectedTextChanges() {
    if (selectedOverlay?.overlay.type !== 'text') return;
    updateDraft(selectedOverlay.id, { text, fontSize, color: textColor });
    statusMessage = 'Selected text overlay updated.';
  }

  function updateX(event: Event) {
    xPercent = clampPercent(Number((event.currentTarget as HTMLInputElement).value));
    if (selectedOverlay) updateDraft(selectedOverlay.id, { xPercent });
  }

  function updateY(event: Event) {
    yPercent = clampPercent(Number((event.currentTarget as HTMLInputElement).value));
    if (selectedOverlay) updateDraft(selectedOverlay.id, { yPercent });
  }

  function updateImageWidth(event: Event) {
    imageWidthPercent = clampNumber(
      Number((event.currentTarget as HTMLInputElement).value),
      1,
      100
    );
    if (selectedOverlay?.overlay.type === 'image') {
      updateDraft(selectedOverlay.id, { widthPercent: imageWidthPercent });
    }
  }

  function removeSelectedOverlay() {
    if (!selectedOverlay) return;
    revokeDraftPreview(selectedOverlay);
    overlayDrafts = overlayDrafts.filter((draft) => draft.id !== selectedOverlayId);
    selectedOverlayId = null;
    pointerGesture = null;
    resetOutput();
    statusMessage = 'Selected overlay removed.';
  }

  function startPointerGesture(event: PointerEvent, id: number, mode: 'move' | 'resize') {
    if (event.button !== 0 || !previewCanvas) return;
    const draft = overlayDrafts.find((item) => item.id === id);
    if (!draft) return;
    event.preventDefault();
    selectOverlay(id);
    pointerGesture = {
      id,
      pointerId: event.pointerId,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      startXPercent: draft.overlay.xPercent,
      startYPercent: draft.overlay.yPercent,
      startWidthPercent: draft.overlay.type === 'image' ? draft.overlay.widthPercent : 0
    };
    try {
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is not available in every embedded browser.
    }
  }

  function handlePointerMove(event: PointerEvent) {
    const gesture = pointerGesture;
    if (!gesture || gesture.pointerId !== event.pointerId || !previewCanvas) return;
    const rect = previewCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    if (gesture.mode === 'resize') {
      const widthPercent = clampNumber(
        gesture.startWidthPercent + ((event.clientX - gesture.startX) / rect.width) * 100,
        1,
        100
      );
      imageWidthPercent = widthPercent;
      updateDraft(gesture.id, { widthPercent });
    } else {
      const nextX = clampPercent(
        gesture.startXPercent + ((event.clientX - gesture.startX) / rect.width) * 100
      );
      const nextY = clampPercent(
        gesture.startYPercent - ((event.clientY - gesture.startY) / rect.height) * 100
      );
      xPercent = nextX;
      yPercent = nextY;
      updateDraft(gesture.id, { xPercent: nextX, yPercent: nextY });
    }
  }

  function handlePointerEnd(event: PointerEvent) {
    if (pointerGesture?.pointerId === event.pointerId) pointerGesture = null;
  }

  function handleOverlayKeydown(event: KeyboardEvent, id: number) {
    const draft = overlayDrafts.find((item) => item.id === id);
    if (!draft) return;
    const step = event.shiftKey ? 5 : 1;
    let patch: Partial<PdfContentOverlay> | null = null;
    if (event.key === 'ArrowLeft')
      patch = { xPercent: clampPercent(draft.overlay.xPercent - step) };
    if (event.key === 'ArrowRight')
      patch = { xPercent: clampPercent(draft.overlay.xPercent + step) };
    if (event.key === 'ArrowDown')
      patch = { yPercent: clampPercent(draft.overlay.yPercent - step) };
    if (event.key === 'ArrowUp') patch = { yPercent: clampPercent(draft.overlay.yPercent + step) };
    if (!patch) return;
    event.preventDefault();
    selectOverlay(id);
    updateDraft(id, patch);
    if (patch.xPercent !== undefined) xPercent = patch.xPercent;
    if (patch.yPercent !== undefined) yPercent = patch.yPercent;
  }

  async function exportPdf() {
    if (!sourceFile || !canExport) return;
    resetOutput();
    isExporting = true;
    statusMessage = 'Adding ' + overlayDrafts.length + ' overlay(s) to a PDF copy locally…';

    try {
      const overlays: PdfContentOverlay[] = await Promise.all(
        overlayDrafts.map(async (draft) => {
          if (draft.overlay.type === 'text') {
            return { ...draft.overlay };
          }
          if (!draft.imageFile)
            throw new Error('Choose a PNG or JPEG image for every image overlay.');
          return {
            ...draft.overlay,
            imageBytes: new Uint8Array(await draft.imageFile.arrayBuffer())
          };
        })
      );

      const result = await addPdfContentOverlays(sourceFile, overlays);
      const bytes = new Uint8Array(result.bytes.byteLength);
      bytes.set(result.bytes);
      outputBlob = new Blob([bytes.buffer], { type: 'application/pdf' });
      const baseName =
        sourceFile.name
          .replace(/\.pdf$/i, '')
          .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
          .trim()
          .slice(0, 100) || 'document';
      outputName = baseName + '-with-overlays.pdf';
      outputSize = result.fileSize;
      statusMessage =
        result.outlinedTextCount > 0
          ? result.overlayCount +
            ' overlays exported to a new PDF. Devanagari text was drawn as vector outlines and is not selectable or searchable.'
          : result.overlayCount +
            ' overlays exported to a new PDF. Your original file is unchanged.';
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'The PDF could not be exported.';
      statusMessage = 'Export failed.';
    } finally {
      isExporting = false;
    }
  }

  function downloadOutput() {
    if (!outputBlob || !outputName) return;
    const objectUrl = URL.createObjectURL(outputBlob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = outputName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 2_000);
    statusMessage = 'Download started: ' + outputName;
  }

  function getOverlayTitle(draft: OverlayDraft): string {
    return draft.label ?? (draft.overlay.type === 'text' ? 'Text overlay' : 'Image overlay');
  }

  onDestroy(() => {
    void disposePreview();
    clearDrafts();
  });
</script>

<section
  class="mb-12 mt-8 overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_30px_rgb(30_40_70_/_0.05)]"
  aria-label="Text and image overlay workspace"
  ondragover={(event) => event.preventDefault()}
  ondrop={handleDrop}
>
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
          · {pageInfos.length}
          {pageInfos.length === 1 ? 'page' : 'pages'} · {overlayDrafts.length}
          {overlayDrafts.length === 1 ? 'overlay' : 'overlays'} · {formatFileSize(sourceFile.size)}
        </span>
      {:else}
        No PDF selected
      {/if}
    </div>
    <div class="flex flex-wrap items-center gap-2">
      {#if sourceFile}<PdfPreviewControl file={sourceFile} />{/if}
      <input
        bind:this={fileInput}
        id="content-overlay-file-input"
        class="sr-only"
        type="file"
        accept="application/pdf,.pdf"
        onchange={handlePick}
        aria-label="Select a PDF file"
      />
      <button
        type="button"
        class="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-line bg-surface px-3 text-[10px] font-semibold text-ink transition-colors hover:border-brand-300 hover:bg-brand-50 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2 disabled:opacity-50"
        disabled={isLoading || isExporting}
        onclick={() => fileInput?.click()}
      >
        {sourceFile ? 'Change PDF' : 'Choose PDF'}
      </button>
    </div>
  </div>

  <div class="grid gap-5 bg-surface-muted p-5 lg:grid-cols-[minmax(0,1fr)_310px] max-[600px]:p-3">
    <div class="min-w-0">
      {#if !sourceFile && isLoading}
        <div
          class="flex min-h-[360px] items-center justify-center rounded-xl border border-line bg-surface text-[12px] text-muted"
        >
          Opening your PDF locally…
        </div>
      {:else if !sourceFile}
        <div
          class="flex min-h-[360px] flex-col items-center justify-center rounded-xl border border-dashed border-line bg-surface px-5 py-10 text-center"
        >
          <span
            class="mb-3 grid size-12 place-items-center rounded-xl bg-brand-50 text-brand-700"
            aria-hidden="true"
          >
            PDF
          </span>
          <strong class="text-[13px] font-bold text-ink">Choose a PDF to begin</strong>
          <p class="mb-4 mt-1 max-w-[360px] text-[10px] leading-[1.6] text-muted">
            The PDF is opened locally in your browser. You can also drop a file anywhere in this
            workspace.
          </p>
          <button
            type="button"
            class="inline-flex min-h-[36px] items-center justify-center rounded-lg bg-brand-700 px-4 text-[10px] font-bold text-white hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
            onclick={() => fileInput?.click()}
          >
            Choose PDF
          </button>
        </div>
      {:else}
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="m-0 text-[12px] font-bold text-ink">Live page preview</h2>
            <p class="mb-0 mt-1 text-[10px] text-muted">
              Select an overlay, drag to move it, or use arrow keys for precise positioning.
            </p>
          </div>
          <label class="flex items-center gap-2 text-[10px] font-semibold text-muted">
            Page
            <select
              class="h-8 rounded-lg border border-line bg-surface px-2 text-ink"
              aria-label="Preview page"
              value={pageNumber}
              onchange={changePage}
              disabled={isExporting}
            >
              {#each pageInfos as info, index}
                <option value={index + 1}>Page {index + 1}</option>
              {/each}
            </select>
          </label>
        </div>
        <div
          class="flex min-h-[360px] items-center justify-center overflow-auto rounded-xl border border-line bg-[#e8eaf0] p-3"
        >
          <div
            class="relative w-fit max-w-full bg-white shadow-md"
            style={'width:' +
              Math.min(
                680,
                Math.max(1, previewPageWidth * Math.min(1, 680 / Math.max(1, previewPageWidth)))
              ) +
              'px;'}
          >
            <canvas
              bind:this={previewCanvas}
              width="1"
              height="1"
              class="block h-auto max-w-full"
              aria-label="PDF page preview"
            ></canvas>
            {#each overlayDrafts.filter((draft) => draft.overlay.pageNumber === pageNumber) as draft, index (draft.id)}
              <div
                class={'absolute touch-none cursor-move select-none ' +
                  (draft.id === selectedOverlayId
                    ? 'z-20 outline outline-2 outline-brand-600 outline-offset-1'
                    : 'z-10 outline outline-1 outline-dashed outline-brand-300')}
                style={draft.overlay.type === 'text'
                  ? 'left:' +
                    draft.overlay.xPercent +
                    '%;bottom:' +
                    draft.overlay.yPercent +
                    '%;font-size:' +
                    draft.overlay.fontSize * previewScale +
                    'px;line-height:1.2;color:' +
                    draft.overlay.color +
                    ';white-space:pre-wrap;'
                  : 'left:' +
                    draft.overlay.xPercent +
                    '%;bottom:' +
                    draft.overlay.yPercent +
                    '%;width:' +
                    draft.overlay.widthPercent +
                    '%;'}
                role="button"
                tabindex="0"
                aria-label={getOverlayTitle(draft) +
                  ' ' +
                  (index + 1) +
                  ', page ' +
                  draft.overlay.pageNumber +
                  '. Use arrow keys to move.'}
                aria-pressed={draft.id === selectedOverlayId}
                onclick={() => selectOverlay(draft.id)}
                onkeydown={(event) => handleOverlayKeydown(event, draft.id)}
                onpointerdown={(event) => {
                  const target = event.target;
                  const resize =
                    target instanceof Element && Boolean(target.closest('[data-overlay-resize]'));
                  startPointerGesture(event, draft.id, resize ? 'resize' : 'move');
                }}
                onpointermove={handlePointerMove}
                onpointerup={handlePointerEnd}
                onpointercancel={handlePointerEnd}
              >
                {#if draft.overlay.type === 'text'}
                  {draft.overlay.text}
                {:else}
                  <img
                    src={draft.imagePreviewUrl}
                    alt=""
                    aria-hidden="true"
                    class="pointer-events-none block h-auto w-full object-contain"
                  />
                  {#if draft.id === selectedOverlayId}
                    <span
                      data-overlay-resize="true"
                      aria-hidden="true"
                      class="absolute -bottom-2 -right-2 size-5 cursor-nwse-resize touch-none rounded-full border-2 border-white bg-brand-700 shadow"
                    ></span>
                  {/if}
                {/if}
              </div>
            {/each}
          </div>
        </div>
        {#if isRendering}
          <p class="mt-2 text-[10px] text-muted" role="status">Rendering page preview…</p>
        {/if}
        {#if isRotatedPage}
          <p
            class="mt-3 rounded-lg border border-info-200 bg-info-50 px-3 py-2 text-[10px] leading-[1.6] text-info-900"
            role="status"
          >
            This page is rotated {selectedPageInfo?.rotation}°. Overlay positions follow the visible
            page orientation, and inserted content remains upright in the exported PDF.
          </p>
        {/if}
      {/if}

      {#if sourceFile}
        <div class="mt-4 rounded-xl border border-line bg-surface p-3">
          <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 class="m-0 text-[11px] font-bold text-ink">Overlay layers</h2>
            <span class="text-[9px] text-muted">Later items appear above earlier items</span>
          </div>
          {#if overlayDrafts.length === 0}
            <p class="m-0 py-3 text-[10px] text-muted">
              No overlays yet. Add text or choose an image to begin.
            </p>
          {:else}
            <ul class="m-0 grid list-none gap-1 p-0">
              {#each overlayDrafts as draft, index (draft.id)}
                <li>
                  <button
                    type="button"
                    class={'flex min-h-9 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-[10px] transition-colors ' +
                      (draft.id === selectedOverlayId
                        ? 'border-brand-500 bg-brand-50 text-brand-900'
                        : 'border-line bg-surface text-ink hover:border-brand-300')}
                    aria-pressed={draft.id === selectedOverlayId}
                    onclick={() => selectOverlay(draft.id)}
                  >
                    <span class="min-w-0 truncate font-semibold">
                      {index + 1}. {getOverlayTitle(draft)}
                    </span>
                    <span class="shrink-0 text-[9px] text-muted">
                      Page {draft.overlay.pageNumber}
                    </span>
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      {/if}
    </div>

    <aside class="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <div>
        <h2 class="m-0 text-[12px] font-bold text-ink">Add or edit overlays</h2>
        <p class="mb-0 mt-1 text-[10px] leading-[1.6] text-muted">
          Positions are percentages of the visible page, measured from its bottom-left corner,
          including rotated pages.
        </p>
      </div>

      <div class="grid grid-cols-2 gap-2" role="group" aria-label="New overlay type">
        <button
          type="button"
          class={overlayType === 'text'
            ? 'min-h-9 rounded-lg border border-brand-500 bg-brand-50 px-2 text-[10px] font-semibold text-brand-700'
            : 'min-h-9 rounded-lg border border-line bg-surface px-2 text-[10px] font-semibold text-muted'}
          aria-pressed={overlayType === 'text'}
          onclick={() => (overlayType = 'text')}
        >
          Text
        </button>
        <button
          type="button"
          class={overlayType === 'image'
            ? 'min-h-9 rounded-lg border border-brand-500 bg-brand-50 px-2 text-[10px] font-semibold text-brand-700'
            : 'min-h-9 rounded-lg border border-line bg-surface px-2 text-[10px] font-semibold text-muted'}
          aria-pressed={overlayType === 'image'}
          onclick={() => (overlayType = 'image')}
        >
          Image
        </button>
        <button
          type="button"
          class={overlayType === 'signature'
            ? 'min-h-9 rounded-lg border border-brand-500 bg-brand-50 px-2 text-[10px] font-semibold text-brand-700'
            : 'min-h-9 rounded-lg border border-line bg-surface px-2 text-[10px] font-semibold text-muted'}
          aria-pressed={overlayType === 'signature'}
          onclick={() => (overlayType = 'signature')}
        >
          Signature
        </button>
        <button
          type="button"
          class={overlayType === 'stamp'
            ? 'min-h-9 rounded-lg border border-brand-500 bg-brand-50 px-2 text-[10px] font-semibold text-brand-700'
            : 'min-h-9 rounded-lg border border-line bg-surface px-2 text-[10px] font-semibold text-muted'}
          aria-pressed={overlayType === 'stamp'}
          onclick={() => (overlayType = 'stamp')}
        >
          Stamp
        </button>
      </div>

      {#if overlayType === 'text'}
        <label class="grid gap-1 text-[10px] font-semibold text-muted">
          Text to insert or edit
          <textarea
            class="min-h-20 resize-y rounded-lg border border-line bg-surface px-3 py-2 text-[11px] font-normal text-ink focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
            maxlength="1000"
            bind:value={text}
            oninput={updateText}></textarea>
        </label>
        <div class="grid grid-cols-2 gap-2">
          <label class="grid gap-1 text-[10px] font-semibold text-muted">
            Font size (pt)
            <input
              class="h-9 w-full rounded-lg border border-line bg-surface px-2 text-[11px] text-ink"
              type="number"
              min="6"
              max="96"
              step="1"
              bind:value={fontSize}
              oninput={updateFontSize}
            />
          </label>
          <label class="grid gap-1 text-[10px] font-semibold text-muted">
            Text color
            <input
              class="h-9 w-full rounded-lg border border-line bg-surface p-1"
              type="color"
              aria-label="Text color"
              bind:value={textColor}
              onchange={updateTextColor}
            />
          </label>
        </div>
        <button
          type="button"
          class="inline-flex min-h-9 items-center justify-center rounded-lg border border-brand-300 bg-brand-50 px-3 text-[10px] font-bold text-brand-800 hover:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-45"
          disabled={!canAddText}
          onclick={addTextOverlay}
        >
          Add text overlay
        </button>
        {#if selectedOverlay?.overlay.type === 'text'}
          <button
            type="button"
            class="inline-flex min-h-9 items-center justify-center rounded-lg border border-line bg-surface px-3 text-[10px] font-semibold text-ink hover:border-brand-300"
            onclick={applySelectedTextChanges}
          >
            Update selected text overlay
          </button>
        {/if}
        <p class="m-0 text-[9px] leading-[1.5] text-muted">
          Latin text uses Helvetica. Devanagari text uses the bundled Noto Sans font and is drawn as
          vector outlines, so it is not selectable or searchable.
        </p>
      {:else if overlayType === 'image'}
        <label class="grid gap-1 text-[10px] font-semibold text-muted">
          Add an image
          <input
            class="block w-full text-[10px] text-muted file:mr-2 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-[10px] file:font-semibold file:text-brand-800"
            type="file"
            accept="image/png,image/jpeg,.png,.jpg,.jpeg"
            onchange={handleImagePick}
            disabled={!sourceFile || isLoading || isExporting}
          />
        </label>
        <p class="m-0 text-[9px] leading-[1.5] text-muted">
          PNG and JPEG only, up to 25 MB each. Every selected image becomes its own overlay.
        </p>
      {:else if overlayType === 'signature'}
        <p class="m-0 text-[9px] leading-[1.5] text-muted">
          Draw with a mouse, pen or finger. The signature is converted to a transparent PNG and
          inserted as a separate image layer.
        </p>
        <canvas
          bind:this={signatureCanvas}
          width="640"
          height="190"
          class="w-full touch-none rounded-lg border border-line bg-white"
          aria-label="Signature drawing area"
          onpointerdown={startSignatureDrawing}
          onpointermove={continueSignatureDrawing}
          onpointerup={finishSignatureDrawing}
          onpointercancel={finishSignatureDrawing}
          onlostpointercapture={finishSignatureDrawing}
        ></canvas>
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            class="min-h-9 rounded-lg border border-line bg-surface px-3 text-[10px] font-semibold text-ink"
            onclick={clearSignature}
          >
            Clear signature
          </button>
          <button
            type="button"
            class="min-h-9 rounded-lg bg-brand-700 px-3 text-[10px] font-bold text-white disabled:opacity-45"
            disabled={!sourceFile || !signatureHasInk || isExporting}
            onclick={addSignatureOverlay}
          >
            Add signature
          </button>
        </div>
      {:else}
        <label class="grid gap-1 text-[10px] font-semibold text-muted">
          Stamp preset
          <select
            class="h-9 rounded-lg border border-line bg-surface px-2 text-[11px] text-ink"
            bind:value={stampPreset}
          >
            <option value="APPROVED">Approved</option>
            <option value="DRAFT">Draft</option>
            <option value="CONFIDENTIAL">Confidential</option>
            <option value="RECEIVED">Received</option>
            <option value="COPY">Copy</option>
          </select>
        </label>
        <label class="grid gap-1 text-[10px] font-semibold text-muted">
          Stamp color
          <input
            class="h-9 w-full rounded-lg border border-line bg-surface p-1"
            type="color"
            aria-label="Stamp color"
            bind:value={textColor}
          />
        </label>
        <button
          type="button"
          class="min-h-9 rounded-lg bg-brand-700 px-3 text-[10px] font-bold text-white disabled:opacity-45"
          disabled={!sourceFile || isLoading || isExporting}
          onclick={addStampOverlay}
        >
          Add stamp
        </button>
        <p class="m-0 text-[9px] leading-[1.5] text-muted">
          Stamps are generated locally as image overlays. They are visual labels, not cryptographic
          signatures or document certification.
        </p>
      {/if}

      <div class="grid grid-cols-2 gap-2">
        <label class="grid gap-1 text-[10px] font-semibold text-muted">
          X from left (%)
          <input
            class="h-9 w-full rounded-lg border border-line bg-surface px-2 text-[11px] text-ink"
            type="number"
            min="0"
            max="100"
            step="1"
            value={xPercent}
            oninput={updateX}
            disabled={!sourceFile}
          />
        </label>
        <label class="grid gap-1 text-[10px] font-semibold text-muted">
          Y from bottom (%)
          <input
            class="h-9 w-full rounded-lg border border-line bg-surface px-2 text-[11px] text-ink"
            type="number"
            min="0"
            max="100"
            step="1"
            value={yPercent}
            oninput={updateY}
            disabled={!sourceFile}
          />
        </label>
      </div>

      {#if selectedOverlay?.overlay.type === 'image'}
        <label class="grid gap-1 text-[10px] font-semibold text-muted">
          Selected image width (% of page)
          <input
            class="h-9 rounded-lg border border-line bg-surface px-2 text-[11px] text-ink"
            type="number"
            min="1"
            max="100"
            step="1"
            bind:value={imageWidthPercent}
            oninput={updateImageWidth}
          />
        </label>
        <p class="m-0 text-[9px] leading-[1.5] text-muted">
          The image keeps its original aspect ratio. Drag the lower-right handle to resize it on the
          page.
        </p>
      {/if}

      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          class="inline-flex min-h-9 items-center justify-center rounded-lg border border-line bg-surface px-3 text-[10px] font-semibold text-ink hover:border-brand-300 disabled:opacity-45"
          disabled={!selectedOverlay || isExporting}
          onclick={removeSelectedOverlay}
        >
          Remove selected
        </button>
        <button
          type="button"
          class="inline-flex min-h-9 items-center justify-center rounded-lg bg-brand-700 px-3 text-[10px] font-bold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-45"
          disabled={!canExport}
          onclick={exportPdf}
        >
          {isExporting ? 'Exporting…' : 'Export PDF copy'}
        </button>
      </div>

      <p class="m-0 text-[9px] leading-[1.6] text-muted">
        Use the arrow keys while an overlay is focused (Shift + arrow moves faster). Export combines
        all overlays into a separate PDF copy. Your original file remains unchanged.
      </p>
    </aside>
  </div>

  <div
    class="border-t border-line bg-surface px-5 py-3 max-[600px]:px-3"
    aria-live="polite"
    aria-atomic="true"
  >
    <p class="m-0 text-[10px] text-muted" role="status">{statusMessage}</p>
    {#if errorMessage}
      <p class="mb-0 mt-1 text-[10px] text-danger-600" role="alert">{errorMessage}</p>
    {/if}
    {#if outputBlob}
      <div class="mb-3"><PdfOutputPreview blob={outputBlob} fileName={outputName} /></div>
      <div
        class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success-200 bg-success-50 p-3"
      >
        <div class="min-w-0">
          <strong class="block break-all text-[11px] text-success-900">New PDF copy ready</strong>
          <span class="text-[9px] text-success-800">
            {outputName} · {Math.max(1, Math.round(outputSize / 1024))} KB
          </span>
        </div>
        <button
          type="button"
          class="inline-flex min-h-9 items-center justify-center rounded-lg bg-brand-700 px-4 text-[10px] font-bold text-white hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
          onclick={downloadOutput}
        >
          Download PDF
        </button>
      </div>
    {/if}
  </div>
</section>
