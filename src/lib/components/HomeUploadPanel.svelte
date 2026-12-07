<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';

  export let isDragging: boolean;
  export let isValidating: boolean;
  export let fileError: string;
  export let onDragOver: (event: DragEvent) => void;
  export let onDragLeave: () => void;
  export let onDrop: (event: DragEvent) => void;
  export let onPick: (event: Event) => void;
</script>

<section
        class="py-[77px] text-center max-[760px]:pb-[54px] max-[760px]:pt-[61px] max-[480px]:pt-[49px]"
      >
        <div
          class="inline-flex items-center gap-2.5 text-[10px] font-bold uppercase tracking-[1.7px] text-brand-600 max-[480px]:text-[8px] max-[480px]:tracking-[1.2px]"
        >
          <span class="h-px w-[22px] bg-brand-300"></span> A calmer way to work with PDFs
        </div>
        <h1
          class="mx-auto mb-4 mt-5 font-display text-[clamp(42px,5.2vw,66px)] font-extrabold leading-[1.08] tracking-[-3.4px] max-[760px]:tracking-[-2px] max-[480px]:text-[43px]"
        >
          Your documents.<br /><span class="text-brand-600">Handled locally.</span>
        </h1>
        <p
          class="mx-auto max-w-[500px] text-[15px] leading-[1.8] text-muted max-[760px]:max-w-[410px] max-[760px]:text-[13px] max-[480px]:text-[12px]"
        >
          Everything you need to view, organize, and refine PDFs — without sending your files to a
          server.
        </p>

        <div
          class={[
            'relative mx-auto mt-[34px] min-h-[244px] max-w-[590px] rounded-[14px] border border-dashed border-[#c9cbd7] bg-white/80 px-5 pb-[19px] pt-[27px] transition-colors focus-within:outline focus-within:outline-[3px] focus-within:outline-brand-200 focus-within:outline-offset-[3px] max-[760px]:min-h-[230px] max-[480px]:px-[14px] max-[480px]:pb-[17px] max-[480px]:pt-[23px]',
            isDragging && 'border-brand-700 bg-brand-50'
          ]}
          role="region"
          aria-label="Choose a PDF to open"
          ondragover={(event) => {
            event.preventDefault();
            isDragging = true;
          }}
          ondragleave={() => (isDragging = false)}
          ondrop={handleDrop}
        >
          <input
            id="file-input"
            class="sr-only"
            type="file"
            accept="application/pdf,.pdf"
            onchange={handlePick}
            aria-label="Choose a file to open"
          />
          <input
            class="sr-only"
            type="file"
            accept="application/pdf,.pdf"
            aria-label="Choose a PDF to organize"
            bind:this={organizerInput}
            onchange={handleOrganizerPick}
          />
          <div
            class="mx-auto mb-3 grid size-[43px] place-items-center rounded-xl border border-brand-200 bg-brand-50 text-brand-600"
            aria-hidden="true"
          >
            <Icon name="upload" className="size-[22px]" />
          </div>
          {#if isValidating}
            <div class="mb-1.5 text-[15px] font-bold text-ink">Checking your PDF…</div>
            <div class="text-[12px] text-subtle">The file is checked locally on your device.</div>
          {:else}
            <div class="mb-1.5 text-[15px] font-bold text-ink">Drop a PDF to get started</div>
            <div class="text-[12px] text-subtle">
              or <label
                for="file-input"
                class="cursor-pointer font-bold text-brand-700 underline underline-offset-[3px]"
              >
                choose a file
              </label> from your device
            </div>
          {/if}
          {#if fileError}
            <p
              class="mx-auto mt-[14px] max-w-[440px] text-[12px] leading-[1.55] text-danger-600"
              role="alert"
            >
              {fileError}
            </p>
          {/if}
          <div class="mt-[27px] border-t border-[#eef0f3] pt-[15px] text-[10px] text-muted">
            <span class="align-[-1px] text-success-600">
              <Icon name="shield" className="inline size-3.5" />
            </span>
            Private by design
            <span class="mx-2">·</span> No account required
          </div>
        </div>
        <p class="mt-[15px] text-[11px] text-muted">
          PDF viewer and tools are being built in the open. <a
            class="font-semibold text-brand-600 no-underline hover:underline"
            href="https://github.com/leenusdarnal/pdf-utils"
            target="_blank"
            rel="noreferrer"
          >
            View the project on GitHub ↗
          </a>
        </p>
      </section>
