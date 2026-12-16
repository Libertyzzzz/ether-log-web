<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, Copy } from 'lucide-vue-next'
import { CRON_PRESETS, getNextCronRuns, parseCronExpression, type CronMode } from './cronEngine'
import { toast } from '../../utils/toast'

const expression = ref('30 9 * * 1-5')
const mode = ref<CronMode>('auto')
const selectedFieldIndex = ref<number | null>(null)
const copiedType = ref<'raw' | 'spring' | null>(null)

const parseResult = computed(() => parseCronExpression(expression.value, mode.value))
const nextRuns = computed(() => getNextCronRuns(expression.value, mode.value, 10, new Date()))

const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function formatRunDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
}

function formatRelative(d: Date): string {
  const diffSec = Math.max(0, Math.round((d.getTime() - Date.now()) / 1000))
  if (diffSec < 60) return `in ${diffSec}s`
  const diffMin = Math.round(diffSec / 60)
  if (diffMin < 60) return `in ${diffMin}m`
  const diffHour = Math.round(diffMin / 60)
  if (diffHour < 48) return `in ${diffHour}h`
  return `in ${Math.round(diffHour / 24)}d`
}

const springSixExpr = computed(() => {
  if (!parseResult.value.valid) return expression.value.trim()
  if (parseResult.value.resolvedMode === 'spring6') return parseResult.value.expression
  const parts = parseResult.value.expression.split(' ')
  return `0 ${parts[0]} ${parts[1]} ${parts[2]} ${parts[3]} ${parts[4] === '*' ? '?' : parts[4]}`
})

function applyPreset(expr: string) {
  mode.value = 'auto'
  expression.value = expr
  selectedFieldIndex.value = null
}

async function copyText(type: 'raw' | 'spring') {
  const text = type === 'raw' ? expression.value.trim() : `@Scheduled(cron = "${springSixExpr.value}")`
  try {
    await navigator.clipboard.writeText(text)
    copiedType.value = type
    toast(type === 'raw' ? 'Copied' : 'Copied @Scheduled', 'success')
    setTimeout(() => {
      if (copiedType.value === type) copiedType.value = null
    }, 1600)
  } catch {
    toast('Copy failed', 'error')
  }
}

const activeFieldTip = computed(() => {
  const idx = selectedFieldIndex.value
  if (idx === null || !parseResult.value.fields[idx]) return null
  return parseResult.value.fields[idx]
})
</script>

<template>
  <div class="cp-wrap">
    <!-- Crontab.guru-inspired Minimalist Centerpiece -->
    <section class="cp-stage-card">
      <div class="cp-top-bar">
        <div class="cp-modes" role="tablist" aria-label="Cron format mode">
          <button type="button" class="cp-mode" :class="{ active: mode === 'auto' }" @click="mode = 'auto'">Auto</button>
          <button type="button" class="cp-mode" :class="{ active: mode === 'unix5' }" @click="mode = 'unix5'">5-field</button>
          <button type="button" class="cp-mode" :class="{ active: mode === 'spring6' }" @click="mode = 'spring6'">6-field</button>
        </div>

        <div class="cp-actions">
          <button type="button" class="cp-act" @click="copyText('raw')">
            <Check v-if="copiedType === 'raw'" :size="13" />
            <Copy v-else :size="13" />
            <span>Copy</span>
          </button>
          <button type="button" class="cp-act primary" @click="copyText('spring')">
            <Check v-if="copiedType === 'spring'" :size="13" />
            <Copy v-else :size="13" />
            <span>@Scheduled</span>
          </button>
        </div>
      </div>

      <!-- Bold Centered Translation -->
      <h2 v-if="parseResult.valid" class="cp-human-hero">“{{ parseResult.summaryText }}”</h2>
      <h2 v-else class="cp-human-hero err">{{ parseResult.error }}</h2>

      <!-- Giant Monospace Input -->
      <div class="cp-input-box" :class="{ invalid: !parseResult.valid }">
        <span class="cp-status-dot" :class="parseResult.valid ? 'ok' : 'err'"></span>
        <input
          v-model="expression"
          type="text"
          spellcheck="false"
          autocomplete="off"
          aria-label="Cron expression"
          placeholder="30 9 * * 1-5"
        />
        <span class="cp-mode-badge">{{ parseResult.resolvedMode === 'spring6' ? '6-field' : '5-field' }}</span>
      </div>

      <!-- Horizontal Interactive Field Tokens -->
      <div v-if="parseResult.fields.length" class="cp-tokens-row">
        <button
          v-for="(field, idx) in parseResult.fields"
          :key="field.key"
          type="button"
          class="cp-token-pill"
          :class="{ selected: selectedFieldIndex === idx, invalid: !field.valid }"
          @click="selectedFieldIndex = selectedFieldIndex === idx ? null : idx"
        >
          <code>{{ field.raw }}</code>
          <span>{{ field.label }}</span>
        </button>
      </div>

      <p v-if="activeFieldTip" class="cp-inline-hint">
        {{ activeFieldTip.label }}: {{ activeFieldTip.humanText }} (Range: {{ activeFieldTip.rangeText }})
      </p>
    </section>

    <!-- Bottom 2 Columns: Quick Presets & Next 10 Executions -->
    <div class="cp-bottom-grid">
      <section class="cp-panel">
        <h3>Common Presets</h3>
        <div class="cp-presets-grid">
          <button
            v-for="preset in CRON_PRESETS"
            :key="preset.expression"
            type="button"
            class="cp-preset-item"
            :class="{ active: expression.trim() === preset.expression }"
            @click="applyPreset(preset.expression)"
          >
            <span>{{ preset.label }}</span>
            <code>{{ preset.expression }}</code>
          </button>
        </div>
      </section>

      <section class="cp-panel">
        <h3>Next 10 Scheduled Runs</h3>
        <ol v-if="nextRuns.length" class="cp-runs">
          <li v-for="(runDate, idx) in nextRuns" :key="runDate.getTime()">
            <span class="cp-idx">{{ String(idx + 1).padStart(2, '0') }}</span>
            <span class="cp-time">{{ formatRunDate(runDate) }}</span>
            <span class="cp-wd">{{ WEEKDAYS_EN[runDate.getDay()] }}</span>
            <span class="cp-rel">{{ formatRelative(runDate) }}</span>
          </li>
        </ol>
        <div v-else class="cp-empty">No matching upcoming runs</div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.cp-wrap {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.cp-stage-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 20px;
  padding: 1.25rem 1.5rem 1.75rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.1rem;
}

.cp-top-bar {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.cp-modes {
  display: inline-flex;
  gap: 0.25rem;
  padding: 0.25rem;
  border-radius: 10px;
  background: #f8fafc;
}

.cp-mode {
  height: 30px;
  padding: 0 0.75rem;
  border-radius: 7px;
  border: 0;
  background: transparent;
  color: #64748b;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
}

.cp-mode.active {
  background: #0b1120;
  color: #ffffff;
}

.cp-actions {
  display: flex;
  gap: 0.4rem;
}

.cp-act {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  height: 32px;
  padding: 0 0.78rem;
  border-radius: 9px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #0f172a;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
}

.cp-act.primary {
  background: #2563eb;
  border-color: #2563eb;
  color: #ffffff;
}

.cp-human-hero {
  margin: 0.35rem 0 0;
  font-size: clamp(1.25rem, 2.5vw, 1.65rem);
  font-weight: 800;
  text-align: center;
  color: #0f172a;
  letter-spacing: -0.02em;
}

.cp-human-hero.err {
  color: #dc2626;
  font-size: 1rem;
}

.cp-input-box {
  width: 100%;
  max-width: 620px;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  border-radius: 16px;
  background: #0b1120;
  border: 2px solid transparent;
}

.cp-input-box.invalid {
  border-color: #ef4444;
}

.cp-status-dot {
  width: 9px;
  height: 9px;
  border-radius: 999px;
  flex-shrink: 0;
}

.cp-status-dot.ok { background: #10b981; }
.cp-status-dot.err { background: #ef4444; }

.cp-input-box input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: 0;
  color: #ffffff;
  text-align: center;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: clamp(1.25rem, 3vw, 1.75rem);
  font-weight: 700;
  letter-spacing: 0.08em;
  outline: none;
}

.cp-mode-badge {
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  color: rgba(255, 255, 255, 0.78);
  font-size: 0.72rem;
  font-weight: 600;
}

.cp-tokens-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.45rem;
}

.cp-token-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.34rem 0.7rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  cursor: pointer;
}

.cp-token-pill code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.84rem;
  font-weight: 700;
  color: #0f172a;
}

.cp-token-pill span {
  font-size: 0.74rem;
  color: #64748b;
}

.cp-token-pill.selected {
  border-color: #2563eb;
  background: #eff6ff;
}

.cp-token-pill.invalid {
  border-color: #ef4444;
  background: #fef2f2;
}

.cp-inline-hint {
  margin: 0;
  font-size: 0.8rem;
  color: #2563eb;
  font-weight: 600;
}

.cp-bottom-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: 1.15rem;
  align-items: start;
}

.cp-panel {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 18px;
  padding: 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.cp-panel h3 {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 700;
  color: #0f172a;
}

.cp-presets-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}

.cp-preset-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.22rem;
  padding: 0.62rem 0.75rem;
  border-radius: 11px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background: #f8fafc;
  cursor: pointer;
  text-align: left;
  transition: all 0.15s ease;
}

.cp-preset-item span {
  font-size: 0.8rem;
  font-weight: 600;
  color: #0f172a;
}

.cp-preset-item code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.74rem;
  color: #64748b;
}

.cp-preset-item.active {
  border-color: #2563eb;
  background: #eff6ff;
}

.cp-runs {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.cp-runs li {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.6rem;
  padding: 0.52rem 0.72rem;
  border-radius: 9px;
  background: #f8fafc;
  font-variant-numeric: tabular-nums;
}

.cp-idx {
  font-size: 0.72rem;
  color: #94a3b8;
  font-weight: 700;
}

.cp-time {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.84rem;
  font-weight: 600;
  color: #0f172a;
}

.cp-wd {
  font-size: 0.74rem;
  color: #64748b;
}

.cp-rel {
  font-size: 0.72rem;
  font-weight: 600;
  color: #2563eb;
}

.cp-empty {
  padding: 1.5rem;
  text-align: center;
  color: #94a3b8;
  font-size: 0.84rem;
}

@media (max-width: 900px) {
  .cp-bottom-grid,
  .cp-presets-grid {
    grid-template-columns: 1fr;
  }
}
</style>
