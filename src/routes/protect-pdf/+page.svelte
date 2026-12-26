<script lang="ts">
  import { onMount } from 'svelte';
  import { getStudioFile } from '#lib/studio-session.ts';
  import { resolve } from '$app/paths';
  import SelectedPdfFile from '#lib/components/SelectedPdfFile.svelte';
  import PdfOutputPreview from '#lib/components/PdfOutputPreview.svelte';
  import {
    protectPdf,
    PROTECT_PDF_MAX_BYTES,
    type PdfProtectionPermissions
  } from '../../lib/pdf/protect-pdf';

  let appReady = false;
  let fromStudio = false;
  let sourceFile: File | null = null;
  let userPassword = '';
  let confirmUserPassword = '';
  let ownerPassword = '';
  let confirmOwnerPassword = '';
  let permissions: PdfProtectionPermissions = {
    print: 'full',
    modify: 'all',
    extract: true
  };
  let busy = false;
  let progress = '';
  let error = '';
  let output: Blob | null = null;
  let outputName = '';

  onMount(() => {
    const studioFile = getStudioFile();
    if (studioFile) {
      sourceFile = studioFile;
      fromStudio = true;
    }
    appReady = true;
  });

  function chooseFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    sourceFile = input.files?.[0] ?? null;
    input.value = '';
    output = null;
    error = '';
    progress = '';
  }

  async function protect() {
    if (!sourceFile || busy) return;
    error = '';
    output = null;

    if (sourceFile.size > PROTECT_PDF_MAX_BYTES) {
      error = 'This tool supports PDFs up to 100 MB.';
      return;
    }
    if (userPassword !== confirmUserPassword) {
      error = 'The open passwords do not match.';
      return;
    }
    if (ownerPassword && ownerPassword !== confirmOwnerPassword) {
      error = 'The owner passwords do not match.';
      return;
    }
    if (userPassword.length === 0) {
      error = 'Enter an open password.';
      return;
    }
    if ([...userPassword].length < 8) {
      error = 'The open password must contain at least 8 characters.';
      return;
    }
    if (ownerPassword && [...ownerPassword].length < 8) {
      error = 'The owner password must contain at least 8 characters.';
      return;
    }
    const hasUsageRestrictions =
      permissions.print !== 'full' || permissions.modify !== 'all' || !permissions.extract;
    if (hasUsageRestrictions && (!ownerPassword || ownerPassword === userPassword)) {
      error =
        'Set a different owner password to enforce printing, editing, or copying restrictions.';
      return;
    }

    busy = true;
    progress = 'Loading the local AES-256 encryption engine…';
    try {
      const bytes = new Uint8Array(await sourceFile.arrayBuffer());
      const protectedBytes = await protectPdf(bytes, {
        userPassword,
        ...(ownerPassword ? { ownerPassword } : {}),
        permissions
      });
      output = new Blob([protectedBytes as BlobPart], { type: 'application/pdf' });
      outputName = sourceFile.name.replace(/\.pdf$/i, '') + '-protected.pdf';
      progress = 'PDF protected with AES-256. The encrypted download has been verified.';
    } catch (reason) {
      const exception = reason as { message?: string };
      error =
        exception?.message || 'This PDF could not be protected. The original file is unchanged.';
      progress = '';
    } finally {
      userPassword = '';
      confirmUserPassword = '';
      ownerPassword = '';
      confirmOwnerPassword = '';
      busy = false;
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
  <title>Protect PDF — PDF Utils</title>
  <meta
    name="description"
    content="Password-protect a PDF locally with AES-256 encryption and optional usage restrictions."
  />
</svelte:head>

<main class="mx-auto w-full max-w-3xl px-5 py-12" data-app-ready={appReady}>
  <a class="text-sm font-semibold text-brand-700 hover:underline" href={resolve('/')}>
    {fromStudio ? '← Back to PDF Studio' : '← All PDF tools'}
  </a>

  <section
    class="mt-6 rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-9"
    aria-labelledby="protect-title"
  >
    <p class="text-xs font-bold uppercase tracking-widest text-brand-600">PDF SECURITY</p>
    <h1 id="protect-title" class="mt-2 text-3xl font-bold tracking-tight text-ink">Protect PDF</h1>
    <p class="mt-3 max-w-xl text-sm leading-6 text-muted">
      Encrypt a new copy of your PDF with AES-256. The document stays in your browser and is never
      uploaded. Your original file is left unchanged.
    </p>

    <label class="mt-7 block text-sm font-semibold text-ink" for="protect-file">
      Choose a PDF to protect
    </label>
    <input
      id="protect-file"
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
      class="mt-6 space-y-5"
      onsubmit={(event) => {
        event.preventDefault();
        void protect();
      }}
    >
      <div>
        <label class="block text-sm font-semibold text-ink" for="protect-user-password">
          Open password
        </label>
        <input
          id="protect-user-password"
          class="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-3 text-sm text-ink"
          type="password"
          autocomplete="new-password"
          minlength="8"
          maxlength="127"
          bind:value={userPassword}
          placeholder="At least 8 characters"
          disabled={busy}
          required
        />
        <label class="mt-3 block text-sm font-semibold text-ink" for="protect-user-confirm">
          Confirm open password
        </label>
        <input
          id="protect-user-confirm"
          class="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-3 text-sm text-ink"
          type="password"
          autocomplete="new-password"
          bind:value={confirmUserPassword}
          disabled={busy}
          required
        />
      </div>

      <div class="rounded-xl border border-line bg-surface-muted p-4">
        <h2 class="text-sm font-semibold text-ink">Owner password (optional)</h2>
        <p class="mt-1 text-xs leading-5 text-muted">
          An owner password grants full access to the document. When omitted, it defaults to the
          open password. Set a different owner password to enforce any printing, editing, or copying
          restrictions below.
        </p>
        <label class="mt-3 block text-sm font-semibold text-ink" for="protect-owner-password">
          Owner password
        </label>
        <input
          id="protect-owner-password"
          class="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-3 text-sm text-ink"
          type="password"
          autocomplete="new-password"
          minlength="8"
          maxlength="127"
          bind:value={ownerPassword}
          disabled={busy}
        />
        {#if ownerPassword.length > 0}
          <label class="mt-3 block text-sm font-semibold text-ink" for="protect-owner-confirm">
            Confirm owner password
          </label>
          <input
            id="protect-owner-confirm"
            class="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-3 text-sm text-ink"
            type="password"
            autocomplete="new-password"
            bind:value={confirmOwnerPassword}
            disabled={busy}
            required
          />
        {/if}
      </div>

      <fieldset class="rounded-xl border border-line p-4">
        <legend class="px-1 text-sm font-semibold text-ink">
          Permissions for the open password
        </legend>
        <p class="mb-4 text-xs leading-5 text-muted">
          These restrictions are honored by compatible PDF readers. They cannot prevent screenshots,
          photography, or access by someone with the owner password.
        </p>
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="block text-sm font-semibold text-ink" for="protect-print">
              Printing
            </label>
            <select
              id="protect-print"
              class="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              bind:value={permissions.print}
              disabled={busy}
            >
              <option value="full">Allow full printing</option>
              <option value="none">Disallow printing</option>
            </select>
          </div>
          <div>
            <label class="block text-sm font-semibold text-ink" for="protect-modify">
              Document changes
            </label>
            <select
              id="protect-modify"
              class="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              bind:value={permissions.modify}
              disabled={busy}
            >
              <option value="all">Allow all changes</option>
              <option value="annotate">Allow annotations only</option>
              <option value="form">Allow form filling only</option>
              <option value="assembly">Allow page assembly only</option>
              <option value="none">Disallow changes</option>
            </select>
          </div>
        </div>
        <label class="mt-4 flex items-start gap-2.5 text-sm text-ink">
          <input
            class="mt-0.5 size-4 accent-brand-700"
            type="checkbox"
            bind:checked={permissions.extract}
            disabled={busy}
          />
          <span>
            Allow copying text and images
            <span class="mt-0.5 block text-xs text-muted">
              Accessibility extraction remains enabled for AES-256.
            </span>
          </span>
        </label>
      </fieldset>

      <button
        class="w-full rounded-lg bg-brand-700 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50"
        type="submit"
        disabled={!sourceFile || busy}
      >
        {busy ? 'Protecting PDF…' : 'Protect PDF'}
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
        Download protected PDF
      </button>
    {/if}

    <aside
      class="mt-7 rounded-lg border border-line bg-surface-muted p-4 text-xs leading-5 text-muted"
    >
      <strong class="text-ink">Please note:</strong> The file uses standard PDF AES-256 encryption. Some
      older PDF readers may not support this encryption revision. PDF permission flags are not a substitute
      for controlling access to the password or the original document. Protecting a signed PDF can invalidate
      its existing digital signatures; the original signed file is never modified.
    </aside>
  </section>
</main>
