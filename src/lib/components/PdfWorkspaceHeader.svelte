<script lang="ts">
  export let title: string;
  export let description: string;
  export let eyebrow = 'PDF WORKSPACE · QUALITY';
  export let onClose: () => void;
</script>

<header
  class="flex flex-wrap items-center justify-between gap-4 border-b border-line px-6 py-5 max-[600px]:px-4"
>
  <div>
    <p class="mb-1 text-[9px] font-bold uppercase tracking-[1.6px] text-brand-600">{eyebrow}</p>
    <h1 class="m-0 font-display text-[23px] font-bold tracking-[-.7px] text-ink">{title}</h1>
    <p class="mb-0 mt-1 text-[11px] leading-[1.6] text-muted">{description}</p>
  </div>
  <button
    type="button"
    class="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-line bg-surface px-3 text-[11px] font-semibold text-muted hover:border-brand-300 hover:bg-brand-50"
    onclick={onClose}
  >
    ← Back to tools
  </button>
</header>
