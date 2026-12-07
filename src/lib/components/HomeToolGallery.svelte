<script lang="ts">
  import { resolve } from '$app/paths';
  import Icon from '#lib/components/Icon.svelte';
  import type { Component } from 'svelte';

  type ToolLoader = () => Promise<{ default: Component<any> }>;

  export let loadTool: (loader: ToolLoader, props: Record<string, any>) => Promise<void>;
  export let closeActiveTool: () => void;
  export let onOpenOrganizer: () => void;
</script>

<div class="grid grid-cols-2 gap-[13px] max-[760px]:grid-cols-1">
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-brand-100 text-brand-600"
            >
              <Icon name="view" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">View & read</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Open and navigate your documents.
              </p>
            </div>
            <span
              class="ml-auto self-start whitespace-nowrap text-[9px] text-muted max-[480px]:hidden"
            >
              Available
            </span>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#eaf4ff] text-[#285f91]"
            >
              <Icon name="reorder" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Organize pages</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Reorder, rotate, duplicate, delete, and extract pages.
              </p>
            </div>
            <button
              type="button"
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
              onclick={() => onOpenOrganizer()}
            >
              Open tool
            </button>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#eef4ff] text-[#285f91]"
              aria-hidden="true"
            >
              <Icon name="merge" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Merge PDFs</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Combine multiple files in your chosen order.
              </p>
            </div>
            <button
              type="button"
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
              aria-label="Open merge tool — Open tool"
              onclick={() =>
                void loadTool(() => import('#lib/components/MergePdf.svelte'), {
                  onClose: closeActiveTool
                })}
            >
              Open tool
            </button>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#fff2e9] text-[#944c2b]"
              aria-hidden="true"
            >
              <Icon name="split" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Split PDF</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Create separate files from custom page ranges.
              </p>
            </div>
            <button
              type="button"
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
              aria-label="Open split tool — Open tool"
              onclick={() =>
                void loadTool(() => import('#lib/components/SplitPdf.svelte'), {
                  onClose: closeActiveTool
                })}
            >
              Open tool
            </button>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#fff5e5] text-[#85520e]"
            >
              <Icon name="annotate" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Annotate</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Highlight, add notes, and mark up pages.
              </p>
            </div>
            <span
              class="ml-auto self-start whitespace-nowrap text-[9px] text-muted max-[480px]:hidden"
            >
              Planned
            </span>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#eef4ff] text-[#285f91] text-[10px] font-bold"
            >
              <Icon name="text-image" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Add text &amp; images</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Place a new text or image layer on a page and export a copy.
              </p>
            </div>
            <button
              type="button"
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
              aria-label="Open text and image overlay tool — Open tool"
              onclick={() =>
                void loadTool(() => import('#lib/components/TextImageOverlay.svelte'), {
                  onClose: closeActiveTool
                })}
            >
              Open tool
            </button>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#e9f8f1] text-[#246b50]"
            >
              <Icon name="file-image" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">PDF to images</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Export pages as PNG or JPEG with resolution controls.
              </p>
            </div>
            <button
              type="button"
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
              aria-label="Open PDF to images tool — Open tool"
              onclick={() =>
                void loadTool(() => import('#lib/components/PdfToImages.svelte'), {
                  onClose: closeActiveTool
                })}
            >
              Open tool
            </button>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#eef4ff] text-[#285f91]"
              aria-hidden="true"
            >
              <Icon name="image-stack" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Images to PDF</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Combine JPG, PNG, or WebP images with page layout controls.
              </p>
            </div>
            <button
              type="button"
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
              aria-label="Open images to PDF tool — Open tool"
              onclick={() =>
                void loadTool(() => import('#lib/components/ImagesToPdf.svelte'), {
                  onClose: closeActiveTool
                })}
            >
              Open tool
            </button>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#fff2e9] text-[#8c4b2b]"
              aria-hidden="true"
            >
              <Icon name="compress" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Compress PDF</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Create a smaller image-based copy with size and quality controls.
              </p>
            </div>
            <button
              type="button"
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
              aria-label="Open compress PDF tool — Open tool"
              onclick={() =>
                void loadTool(() => import('#lib/components/CompressPdf.svelte'), {
                  onClose: closeActiveTool
                })}
            >
              Open tool
            </button>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#e9f8f1] text-[#246b50]"
              aria-hidden="true"
            >
              <Icon name="image-down" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Extract embedded images</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Recover image objects from PDF content, not page screenshots.
              </p>
            </div>
            <button
              type="button"
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
              aria-label="Open extract embedded images tool — Open tool"
              onclick={() =>
                void loadTool(() => import('#lib/components/ExtractImages.svelte'), {
                  onClose: closeActiveTool
                })}
            >
              Open tool
            </button>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#eef4ff] text-[#285f91]"
            >
              <Icon name="pdf-text" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">PDF to Text &amp; Markdown</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Export selectable text with page boundaries as TXT or Markdown.
              </p>
            </div>
            <button
              type="button"
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white"
              aria-label="Open PDF text export tool — Open tool"
              onclick={() =>
                void loadTool(() => import('#lib/components/PdfTextExport.svelte'), {
                  onClose: closeActiveTool
                })}
            >
              Open tool
            </button>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#e9f8f1] text-[#246b50] font-bold text-[11px]"
            >
              <Icon name="ocr" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Searchable OCR</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Recognize English text in scanned PDFs and add a searchable layer.
              </p>
            </div>
            <button
              type="button"
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
              aria-label="Open searchable OCR tool — Open tool"
              onclick={() =>
                void loadTool(() => import('#lib/components/SearchableOcr.svelte'), {
                  onClose: closeActiveTool
                })}
            >
              Open tool
            </button>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#fff2e9] text-[#8c4b2b] text-[11px] font-bold"
            >
              <Icon name="watermark" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Watermark &amp; Page Numbers</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Stamp pages with styled text and page-number formats.
              </p>
            </div>
            <button
              type="button"
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
              aria-label="Open watermark and page numbers tool — Open tool"
              onclick={() =>
                void loadTool(() => import('#lib/components/WatermarkPageNumbers.svelte'), {
                  onClose: closeActiveTool
                })}
            >
              Open tool
            </button>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#eef4ff] text-[#285f91] text-[11px] font-bold"
            >
              <Icon name="nup" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">N-up PDF layout</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Arrange 2, 4, 6 or more PDF pages on each print-ready sheet.
              </p>
            </div>
            <button
              type="button"
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
              aria-label="Open N-up layout tool — Open tool"
              onclick={() =>
                void loadTool(() => import('#lib/components/NUpPdf.svelte'), {
                  onClose: closeActiveTool
                })}
            >
              Open tool
            </button>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#e9f8f1] text-[#246b50] text-[11px] font-bold"
            >
              <Icon name="compare" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Compare PDFs</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Compare page text, rendered appearance, and page-count changes locally.
              </p>
            </div>
            <button
              type="button"
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
              aria-label="Open PDF comparison tool — Open tool"
              onclick={() =>
                void loadTool(() => import('#lib/components/ComparePdfs.svelte'), {
                  onClose: closeActiveTool
                })}
            >
              Open tool
            </button>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#fff2e9] text-[#8c4b2b] text-[11px] font-bold"
            >
              <Icon name="repair" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Repair PDF</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Rebuild supported PDF structure and verify page content remains unchanged.
              </p>
            </div>
            <button
              type="button"
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200 focus-visible:outline-offset-2"
              aria-label="Open PDF repair tool — Open tool"
              onclick={() =>
                void loadTool(() => import('#lib/components/RepairPdf.svelte'), {
                  onClose: closeActiveTool
                })}
            >
              Open tool
            </button>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#eef4ff] text-[#285f91]"
            >
              <Icon name="shield" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Protect PDF</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Encrypt a local copy with AES-256 and optional printing, editing, and copy
                restrictions.
              </p>
            </div>
            <a
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white no-underline transition-colors hover:bg-brand-800"
              href="./protect-pdf"
              aria-label="Open PDF protection tool — Open tool"
            >
              Open tool
            </a>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#e9f8f1] text-[#246b50] text-[11px] font-bold"
            >
              <Icon name="unlock" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Unlock PDF</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Remove a known password locally while preserving selectable text and document
                structure.
              </p>
            </div>
            <a
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white no-underline transition-colors hover:bg-brand-800"
              href="./unlock-pdf"
              aria-label="Open PDF password removal tool — Open tool"
            >
              Open tool
            </a>
          </article>
          <article
            class="flex min-h-[102px] items-center gap-[14px] rounded-[11px] border border-[#e8eaf0] bg-white p-[19px] max-[480px]:gap-3 max-[480px]:p-[15px]"
          >
            <span
              class="grid size-[42px] shrink-0 place-items-center rounded-[11px] bg-[#eef4ff] text-[#285f91]"
            >
              <Icon name="organize" className="size-[22px]" />
            </span>
            <div class="min-w-0">
              <h3 class="mb-[5px] text-[13px] font-bold">Advanced PDF workspace</h3>
              <p class="mb-0 text-[11px] leading-[1.5] text-muted">
                Crop and resize pages, fill forms, edit metadata and bookmarks, or batch-process
                files.
              </p>
            </div>
            <a
              class="ml-auto shrink-0 rounded-lg bg-brand-700 px-3 py-2 text-[10px] font-bold text-white no-underline transition-colors hover:bg-brand-800"
              href={resolve('/advanced')}
              aria-label="Open tools in advanced PDF workspace"
            >
              Open tools
            </a>
          </article>
        </div>
