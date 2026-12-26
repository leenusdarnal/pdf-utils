<script lang="ts">
  import { resolve } from '$app/paths';
  import { onMount } from 'svelte';
  import { getStudioFile } from '#lib/studio-session.ts';
  import SelectedPdfFile from '#lib/components/SelectedPdfFile.svelte';
  import PdfOutputPreview from '#lib/components/PdfOutputPreview.svelte';
  import {
    isPdfPasswordError,
    removePdfPassword,
    UNLOCK_PDF_MAX_BYTES
  } from '../../lib/pdf/unlock-pdf';

  let appReady = false;
  let fromStudio = false;
  let sourceFile: File | null = null;

  onMount(() => {
    const studioFile = getStudioFile();
    if (studioFile) {
      sourceFile = studioFile;
      fromStudio = true;
    }
    appReady = true;
  });
  let password = '';
  let busy = false;
  let progress = '';
  let error = '';
  let output: Blob | null = null;
  let outputName = '';

  function chooseFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const selectedFile = input.files?.[0] ?? null;
    input.value = '';
    sourceFile = selectedFile;
    password = '';
    output = null;
    error = '';
    progress = '';
  }

  async function unlock() {
    if (!sourceFile || busy) return;
    if (sourceFile.size > UNLOCK_PDF_MAX_BYTES) {
      error = 'This tool supports PDFs up to 100 MB.';
      return;
    }

    busy = true;
    error = '';
    output = null;
    progress = 'Loading the local PDF decryption engine…';

    try {
      const bytes = new Uint8Array(await sourceFile.arrayBuffer());
      progress = 'Removing password protection locally…';
      const unlocked = await removePdfPassword(bytes, password);
      output = new Blob([unlocked as BlobPart], { type: 'application/pdf' });
      outputName = sourceFile.name.replace(/\.pdf$/i, '') + '-unlocked.pdf';
      progress = 'PDF unlocked. Selectable content and document structure are preserved.';
    } catch (reason) {
      if (isPdfPasswordError(reason)) {
        error = 'Wrong password or insufficient permission. Try the PDF owner password.';
      } else {
        const exception = reason as { message?: string };
        error =
          exception?.message || 'This PDF could not be unlocked. The original file is unchanged.';
      }
      progress = '';
    } finally {
      busy = false;
      password = '';
    }
  }

  function download() {
    if (!output) return;
    const url = URL.createObjectURL(output);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = outputName;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
</script>

<svelte:head>
  <title>Unlock PDF — PDF Utils</title>
  <meta
    name="description"
    content="Remove PDF password protection locally with your user or owner password."
  />
</svelte:head>

<main class="mx-auto w-full max-w-3xl px-5 py-12" data-app-ready={appReady}>
  <a class="text-sm font-semibold text-brand-700 hover:underline" href={resolve('/')}>
    {fromStudio ? '← Back to PDF Studio' : '← All PDF tools'}
  </a>
  <section
    class="mt-6 rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-9"
    aria-labelledby="unlock-title"
  >
    <p class="text-xs font-bold uppercase tracking-widest text-brand-600">PDF SECURITY</p>
    <h1 id="unlock-title" class="mt-2 text-3xl font-bold tracking-tight text-ink">Unlock PDF</h1>
    <p class="mt-3 max-w-xl text-sm leading-6 text-muted">
      Remove password protection from a PDF using its existing user or owner password. Processing
      happens locally in your browser; your file is not uploaded.
    </p>

    <label class="mt-7 block text-sm font-semibold text-ink" for="unlock-file">
      Choose a password-protected PDF
    </label>
    <input
      id="unlock-file"
      class="mt-2 block w-full rounded-lg border border-line bg-surface p-3 text-sm text-ink file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold"
      type="file"
      accept="application/pdf,.pdf"
      onchange={chooseFile}
      disabled={busy}
    />
    {#if sourceFile}
      <div class="mt-3">
        <SelectedPdfFile file={sourceFile} />
      </div>
    {/if}

    <form
      class="mt-5"
      aria-label="Unlock PDF"
      onsubmit={(event) => {
        event.preventDefault();
        void unlock();
      }}
    >
      <label class="block text-sm font-semibold text-ink" for="unlock-password">
        PDF password
      </label>
      <input
        id="unlock-password"
        name="password"
        class="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-3 text-sm text-ink"
        type="password"
        autocomplete="current-password"
        bind:value={password}
        placeholder="Enter the user or owner password"
        disabled={busy}
        required
      />
      <p class="mt-2 text-xs leading-5 text-muted">
        Use a password you know or are authorized to use. Some PDFs require the owner password to
        remove usage restrictions.
      </p>

      <button
        class="mt-5 w-full rounded-lg bg-brand-700 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50"
        type="submit"
        disabled={!sourceFile || busy}
      >
        {busy ? 'Unlocking…' : 'Unlock PDF'}
      </button>
    </form>

    {#if progress}
      <p class="mt-4 rounded-lg bg-brand-50 p-3 text-sm text-brand-800" role="status">{progress}</p>
    {/if}
    {#if error}
      <p class="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>
    {/if}
    {#if output}
      <div class="mt-4 flex justify-center">
        <PdfOutputPreview blob={output} fileName={outputName} />
      </div>
      <button
        class="mt-4 w-full rounded-lg border border-brand-700 px-4 py-3 text-sm font-semibold text-brand-700 hover:bg-brand-50"
        type="button"
        onclick={download}
      >
        Download unlocked PDF
      </button>
    {/if}

    <aside
      class="mt-7 rounded-lg border border-line bg-surface-muted p-4 text-xs leading-5 text-muted"
    >
      <strong class="text-ink">Please note:</strong> This creates a decrypted copy and leaves the original
      file unchanged. Page content, selectable text, forms, links, bookmarks, and vector graphics are
      not intentionally flattened into images. Any digital signatures on the source file will no longer
      validate on the unlocked copy.
    </aside>
  </section>
</main>
