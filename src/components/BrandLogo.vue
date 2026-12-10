<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'wordmark' | 'mark'
    size?: 'sm' | 'md' | 'lg'
    dark?: boolean
  }>(),
  {
    variant: 'wordmark',
    size: 'md',
    dark: false,
  },
)
</script>

<template>
  <span
    class="brand-logo"
    :class="[`is-${variant}`, `is-${size}`, { 'is-dark': dark }]"
  >
    <svg
      class="brand-mark-svg"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="8.5"
        :fill="dark ? '#f8fafc' : '#0b1120'"
        :stroke="dark ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.08)'"
        stroke-width="1"
      />
      <!-- Primary diagonal slash (\) -->
      <path
        d="M9.5 8.5L22.5 23.5"
        :stroke="dark ? '#0b1120' : '#ffffff'"
        stroke-width="3.2"
        stroke-linecap="round"
      />
      <!-- Secondary intersecting prism slash (/) -->
      <path
        d="M22.5 8.5L9.5 23.5"
        :stroke="dark ? '#2563eb' : '#3b82f6'"
        stroke-width="3.2"
        stroke-linecap="round"
      />
      <circle
        cx="16"
        cy="16"
        r="1.45"
        :fill="dark ? '#f8fafc' : '#0b1120'"
      />
    </svg>

    <span v-if="variant === 'wordmark'" class="brand-wordmark" aria-label="NEXTIFY">
      <span>NE</span>
      <svg class="wordmark-x" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <path
          d="M2.2 2.2L11.8 11.8"
          stroke="currentColor"
          stroke-width="2.3"
          stroke-linecap="round"
        />
        <path
          d="M11.8 2.2L2.2 11.8"
          :stroke="dark ? '#60a5fa' : '#2563eb'"
          stroke-width="2.3"
          stroke-linecap="round"
        />
      </svg>
      <span>TIFY</span>
    </span>
  </span>
</template>

<style scoped>
.brand-logo {
  display: inline-flex;
  align-items: center;
  gap: 0.56rem;
  color: #0f172a;
  user-select: none;
  flex-shrink: 0;
}

.brand-logo.is-dark {
  color: #f8fafc;
}

.brand-mark-svg {
  display: block;
  flex-shrink: 0;
}

.brand-logo.is-sm .brand-mark-svg {
  width: 26px;
  height: 26px;
}

.brand-logo.is-md .brand-mark-svg {
  width: 30px;
  height: 30px;
}

.brand-logo.is-lg .brand-mark-svg {
  width: 48px;
  height: 48px;
}

.brand-wordmark {
  display: inline-flex;
  align-items: center;
  gap: 0.04em;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
  font-weight: 850;
  letter-spacing: 0.14em;
  line-height: 1;
}

.brand-logo.is-sm .brand-wordmark {
  font-size: 0.82rem;
}

.brand-logo.is-md .brand-wordmark {
  font-size: 0.94rem;
}

.brand-logo.is-lg .brand-wordmark {
  font-size: 1.15rem;
}

.wordmark-x {
  width: 0.82em;
  height: 0.82em;
  margin-right: 0.1em;
  margin-left: -0.02em;
  flex-shrink: 0;
}
</style>
