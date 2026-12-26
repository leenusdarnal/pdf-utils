<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { onDestroy } from 'svelte';
  import type { Component } from 'svelte';
  import Icon from '#lib/components/Icon.svelte';
  import PdfViewer from '#lib/components/PdfViewer.svelte';
  import { setStudioFile } from '#lib/studio-session.ts';
  import { createLatestRequestGuard } from '#lib/studio/latest-request.ts';

  export let file: File;
  export let onClose: () => void;

  type ToolId =
    | 'viewer'
    | 'annotate'
    | 'organize'
    | 'merge'
    | 'split'
    | 'overlay'
    | 'pdf-images'
    | 'images-pdf'
    | 'extract-images'
    | 'text-export'
    | 'ocr'
    | 'compress'
    | 'watermark'
    | 'nup'
    | 'compare'
    | 'repair'
    | 'protect'
    | 'unlock'
    | 'advanced';

  type ToolItem = {
    id: ToolId;
    label: string;
    description: string;
    icon:
      | 'view'
      | 'annotate'
      | 'reorder'
      | 'text-image'
      | 'merge'
      | 'split'
      | 'file-image'
      | 'image-stack'
      | 'compress'
      | 'organize'
      | 'shield'
      | 'unlock';
  };

  const sections: { title: string; items: ToolItem[] }[] = [
    {
      title: 'Document',
      items: [
        {
          id: 'viewer',
          label: 'View & read',
          description: 'Navigate, search and print the PDF.',
          icon: 'view'
        },
        {
          id: 'annotate',
          label: 'Annotate',
          description: 'Highlight, add notes, draw and export annotations.',
          icon: 'annotate'
        },
        {
          id: 'organize',
          label: 'Organize pages',
          description: 'Reorder, rotate, duplicate, delete and extract pages.',
          icon: 'reorder'
        },
        {
          id: 'overlay',
          label: 'Add text & images',
          description: 'Place text, images, signatures and stamps.',
          icon: 'text-image'
        }
      ]
    },
    {
      title: 'Organize',
      items: [
        {
          id: 'merge',
          label: 'Merge PDFs',
          description: 'Add this PDF to a new merged document.',
          icon: 'merge'
        },
        {
          id: 'split',
          label: 'Split PDF',
          description: 'Create separate files from page ranges.',
          icon: 'split'
        }
      ]
    },
    {
      title: 'Convert & extract',
      items: [
        {
          id: 'pdf-images',
          label: 'PDF to images',
          description: 'Export pages as PNG or JPEG.',
          icon: 'file-image'
        },
        {
          id: 'images-pdf',
          label: 'Images to PDF',
          description: 'Create a PDF from JPG, PNG or WebP images.',
          icon: 'image-stack'
        },
        {
          id: 'extract-images',
          label: 'Extract embedded images',
          description: 'Recover image objects from the PDF.',
          icon: 'file-image'
        },
        {
          id: 'text-export',
          label: 'PDF to text & Markdown',
          description: 'Export selectable text with page boundaries.',
          icon: 'view'
        },
        {
          id: 'ocr',
          label: 'Searchable OCR',
          description: 'Recognize English text in scanned pages.',
          icon: 'view'
        }
      ]
    },
    {
      title: 'Optimize & transform',
      items: [
        {
          id: 'compress',
          label: 'Compress PDF',
          description: 'Create a smaller, image-based copy.',
          icon: 'compress'
        },
        {
          id: 'watermark',
          label: 'Watermark & page numbers',
          description: 'Add visible text overlays to a new copy.',
          icon: 'text-image'
        },
        {
          id: 'nup',
          label: 'N-up page layout',
          description: 'Place multiple pages on each sheet.',
          icon: 'organize'
        }
      ]
    },
    {
      title: 'Inspect & secure',
      items: [
        {
          id: 'compare',
          label: 'Compare PDFs',
          description: 'Compare this PDF with an updated copy.',
          icon: 'view'
        },
        {
          id: 'repair',
          label: 'Repair PDF',
          description: 'Attempt conservative structural repair.',
          icon: 'organize'
        },
        {
          id: 'protect',
          label: 'Protect PDF',
          description: 'Encrypt a copy with AES-256.',
          icon: 'shield'
        },
        {
          id: 'unlock',
          label: 'Unlock PDF',
          description: 'Remove a known password locally.',
          icon: 'unlock'
        },
        {
          id: 'advanced',
          label: 'Advanced PDF workspace',
          description: 'Crop, resize, forms, metadata, bookmarks and batch.',
          icon: 'organize'
        }
      ]
    }
  ];

  let activeToolId: ToolId = 'viewer';
  let ActiveTool: Component<any> | null = null;
  let activeToolProps: Record<string, any> = {};
  let isToolLoading = false;
  let loadError = '';
  const toolLoadGuard = createLatestRequestGuard();

  onDestroy(() => {
    toolLoadGuard.invalidate();
  });

  function formatFileSize(bytes: number): string {
    if (bytes < 1_048_576) return Math.max(1, Math.round(bytes / 1_024)) + ' KB';
    return (bytes / 1_048_576).toFixed(2) + ' MB';
  }

  function returnToViewer() {
    toolLoadGuard.invalidate();
    activeToolId = 'viewer';
    ActiveTool = null;
    activeToolProps = {};
    isToolLoading = false;
    loadError = '';
  }

  async function openTool(id: ToolId) {
    const requestId = toolLoadGuard.begin();
    if (id === 'viewer' || id === 'annotate') {
      returnToViewer();
      activeToolId = id;
      return;
    }

    setStudioFile(file);
    if (id === 'advanced' || id === 'protect' || id === 'unlock') {
      const route =
        id === 'advanced' ? '/advanced' : id === 'protect' ? '/protect-pdf' : '/unlock-pdf';
      await goto(resolve(route));
      return;
    }

    activeToolId = id;
    ActiveTool = null;
    activeToolProps = {};
    isToolLoading = true;
    loadError = '';

    try {
      let loaded: { default: Component<any> };
      let props: Record<string, any> = { onClose: returnToViewer, initialFile: file };
      switch (id) {
        case 'organize':
          loaded = await import('#lib/components/PageOrganizer.svelte');
          props = { file, onClose: returnToViewer };
          break;
        case 'merge':
          loaded = await import('#lib/components/MergePdf.svelte');
          break;
        case 'split':
          loaded = await import('#lib/components/SplitPdf.svelte');
          break;
        case 'overlay':
          loaded = await import('#lib/components/TextImageOverlay.svelte');
          break;
        case 'pdf-images':
          loaded = await import('#lib/components/PdfToImages.svelte');
          break;
        case 'images-pdf':
          loaded = await import('#lib/components/ImagesToPdf.svelte');
          props = { onClose: returnToViewer };
          break;
        case 'extract-images':
          loaded = await import('#lib/components/ExtractImages.svelte');
          break;
        case 'text-export':
          loaded = await import('#lib/components/PdfTextExport.svelte');
          break;
        case 'ocr':
          loaded = await import('#lib/components/SearchableOcr.svelte');
          break;
        case 'compress':
          loaded = await import('#lib/components/CompressPdf.svelte');
          break;
        case 'watermark':
          loaded = await import('#lib/components/WatermarkPageNumbers.svelte');
          break;
        case 'nup':
          loaded = await import('#lib/components/NUpPdf.svelte');
          break;
        case 'compare':
          loaded = await import('#lib/components/ComparePdfs.svelte');
          break;
        case 'repair':
          loaded = await import('#lib/components/RepairPdf.svelte');
          break;
        default:
          returnToViewer();
          return;
      }
      if (!toolLoadGuard.isCurrent(requestId)) return;
      activeToolProps = props;
      ActiveTool = loaded.default;
    } catch {
      if (!toolLoadGuard.isCurrent(requestId)) return;
      returnToViewer();
      loadError = 'This tool could not be opened. Please try again.';
    } finally {
      if (toolLoadGuard.isCurrent(requestId)) isToolLoading = false;
    }
  }
</script>

<section
  class="my-7 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm"
  data-testid="pdf-studio"
  aria-label="PDF Studio"
>
  <header class="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
    <div class="flex min-w-0 items-center gap-3">
      <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
        <Icon name="brand-file" className="size-5" />
      </span>
      <div class="min-w-0">
        <p class="mb-0 text-[9px] font-bold uppercase tracking-[1.5px] text-brand-600">PDF UTILS</p>
        <h1 class="m-0 font-display text-lg font-bold tracking-tight text-ink">PDF Studio</h1>
        <p class="m-0 truncate text-[11px] text-muted" title={file.name}>
          {file.name} · {formatFileSize(file.size)} · Processed locally
        </p>
      </div>
    </div>
    <div class="flex items-center gap-3">
      <span
        class="hidden items-center gap-1.5 rounded-full border border-line bg-surface-muted px-3 py-2 text-[10px] font-medium text-muted sm:inline-flex"
      >
        <span class="size-1.5 rounded-full bg-success-500"></span>
        File stays on this device
      </span>
      <button
        type="button"
        class="rounded-lg border border-line bg-surface px-3 py-2 text-[11px] font-semibold text-muted hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
        onclick={onClose}
      >
        Close studio
      </button>
    </div>
  </header>

  <div class="grid min-h-[680px] grid-cols-[230px_minmax(0,1fr)] max-[760px]:grid-cols-1">
    <nav
      class="border-r border-line bg-surface-muted p-3 max-[760px]:border-r-0 max-[760px]:border-b max-[760px]:p-2"
      aria-label="PDF Studio tools"
    >
      <div
        class="space-y-4 max-[760px]:flex max-[760px]:gap-4 max-[760px]:space-y-0 max-[760px]:overflow-x-auto"
      >
        {#each sections as section}
          <div class="min-w-0 max-[760px]:w-max max-[760px]:shrink-0">
            <h2 class="mb-1.5 px-2 text-[9px] font-bold uppercase tracking-[1.2px] text-subtle">
              {section.title}
            </h2>
            <div class="space-y-1">
              {#each section.items as item}
                <button
                  type="button"
                  class={[
                    'flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 py-2',
                    'text-left text-[11px] font-medium transition-colors',
                    'focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand-200',
                    'focus-visible:outline-offset-1 max-[760px]:min-w-[155px]',
                    activeToolId === item.id
                      ? 'bg-brand-100 text-brand-800'
                      : 'text-muted hover:bg-surface hover:text-ink'
                  ]}
                  aria-pressed={activeToolId === item.id}
                  data-testid={'studio-tool-' + item.id}
                  title={item.description}
                  onclick={() => void openTool(item.id)}
                >
                  <Icon name={item.icon} className="size-4 shrink-0" />
                  <span class="min-w-0 truncate">{item.label}</span>
                </button>
              {/each}
            </div>
          </div>
        {/each}
      </div>
    </nav>

    <div class="min-w-0 bg-canvas p-4 max-[760px]:p-2">
      {#if isToolLoading}
        <div class="flex min-h-[420px] items-center justify-center" role="status">
          <span class="text-sm text-muted">Opening tool…</span>
        </div>
      {:else if loadError}
        <p
          class="rounded-lg border border-line bg-surface p-3 text-sm text-danger-600"
          role="alert"
        >
          {loadError}
        </p>
      {:else if ActiveTool}
        <ActiveTool {...activeToolProps} />
      {:else}
        <PdfViewer {file} {onClose} />
      {/if}
    </div>
  </div>
</section>
