<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { Check, Copy, Pause, Play } from 'lucide-vue-next'
import { toast } from '../../utils/toast'

const nowMs = ref(Date.now())
const isPaused = ref(false)
const clockUnit = ref<'s' | 'ms'>('s')
let timer: ReturnType<typeof setInterval> | null = null

const tsInput = ref(String(Math.floor(Date.now() / 1000)))
const tsUnit = ref<'auto' | 's' | 'ms'>('auto')
const dateTz = ref<'local' | 'utc'>('local')
const copiedKey = ref<string | null>(null)

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function formatDateLocal(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
}

function formatDateUtc(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`
}

function toDatetimeLocalValue(d: Date, tz: 'local' | 'utc'): string {
  if (tz === 'utc') {
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`
  }
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
}

const dateInput = ref(toDatetimeLocalValue(new Date(), 'local'))

const liveDisplay = computed(() =>
  clockUnit.value === 's' ? String(Math.floor(nowMs.value / 1000)) : String(nowMs.value),
)

const liveLocalFormatted = computed(() => formatDateLocal(new Date(nowMs.value)))

const parsedTs = computed(() => {
  const raw = tsInput.value.trim()
  if (!/^-?\d+$/.test(raw)) return null
  const num = Number(raw)
  if (!Number.isFinite(num)) return null

  const isMs = tsUnit.value === 'ms' || (tsUnit.value === 'auto' && Math.abs(num) >= 1e11)
  const ms = isMs ? num : num * 1000
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return null

  const diffSec = Math.round((ms - nowMs.value) / 1000)
  const abs = Math.abs(diffSec)
  const fmtRel = (val: number, unit: string) => (diffSec >= 0 ? `in ${val}${unit}` : `${val}${unit} ago`)
  let rel = ''
  if (abs < 60) rel = fmtRel(abs, 's')
  else if (abs < 3600) rel = fmtRel(Math.round(abs / 60), 'm')
  else if (abs < 86400) rel = fmtRel(Math.round(abs / 3600), 'h')
  else rel = fmtRel(Math.round(abs / 86400), 'd')

  return {
    unitLabel: isMs ? 'Milliseconds (13 digits)' : 'Seconds (10 digits)',
    local: formatDateLocal(d),
    utc: formatDateUtc(d),
    iso: d.toISOString(),
    rel,
  }
})

const convertedFromDate = computed(() => {
  const val = dateInput.value.trim()
  if (!val) return null
  const m = val.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/)
  if (!m) return null
  const [, yy, mm, dd, hh, mi, ss = '00'] = m
  const ms =
    dateTz.value === 'utc'
      ? Date.UTC(Number(yy), Number(mm) - 1, Number(dd), Number(hh), Number(mi), Number(ss))
      : new Date(Number(yy), Number(mm) - 1, Number(dd), Number(hh), Number(mi), Number(ss)).getTime()
  if (!Number.isFinite(ms)) return null
  return {
    sec: String(Math.floor(ms / 1000)),
    ms: String(ms),
  }
})

function setQuickDate(kind: 'now' | 'today' | 'month') {
  const d = new Date()
  if (kind === 'today') d.setHours(0, 0, 0, 0)
  else if (kind === 'month') {
    d.setDate(1)
    d.setHours(0, 0, 0, 0)
  }
  dateInput.value = toDatetimeLocalValue(d, dateTz.value)
}

function togglePause() {
  isPaused.value = !isPaused.value
}

async function copyVal(key: string, text: string) {
  try {
    await navigator.clipboard.writeText(text)
    copiedKey.value = key
    toast('Copied', 'success')
    setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = null
    }, 1400)
  } catch {
    toast('Copy failed', 'error')
  }
}

onMounted(() => {
  timer = setInterval(() => {
    if (!isPaused.value) nowMs.value = Date.now()
  }, 100)
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
})
</script>

<template>
  <div class="ts-wrap">
    <!-- Hero Live Clock -->
    <section class="ts-clock-card">
      <div class="ts-clock-top">
        <span class="ts-clock-sub">{{ liveLocalFormatted }}</span>
        <div class="ts-clock-controls">
          <div class="ts-seg">
            <button type="button" :class="{ active: clockUnit === 's' }" @click="clockUnit = 's'">Sec</button>
            <button type="button" :class="{ active: clockUnit === 'ms' }" @click="clockUnit = 'ms'">ms</button>
          </div>
          <button type="button" class="ts-icon-btn" @click="togglePause">
            <Play v-if="isPaused" :size="14" />
            <Pause v-else :size="14" />
            <span>{{ isPaused ? 'Resume' : 'Pause' }}</span>
          </button>
          <button type="button" class="ts-copy-pri" @click="copyVal('live', liveDisplay)">
            <Check v-if="copiedKey === 'live'" :size="14" />
            <Copy v-else :size="14" />
            <span>Copy</span>
          </button>
        </div>
      </div>

      <div class="ts-live-num">{{ liveDisplay }}</div>
    </section>

    <!-- Bidirectional Converters -->
    <div class="ts-grid">
      <!-- Timestamp -> Date -->
      <section class="ts-panel">
        <div class="ts-panel-head">
          <h3>Timestamp → Date</h3>
          <div class="ts-seg">
            <button type="button" :class="{ active: tsUnit === 'auto' }" @click="tsUnit = 'auto'">Auto</button>
            <button type="button" :class="{ active: tsUnit === 's' }" @click="tsUnit = 's'">Sec</button>
            <button type="button" :class="{ active: tsUnit === 'ms' }" @click="tsUnit = 'ms'">ms</button>
          </div>
        </div>

        <div class="ts-input-row">
          <input v-model="tsInput" type="text" placeholder="1797080000" />
          <button type="button" class="ts-fill-btn" @click="tsInput = String(Math.floor(nowMs / 1000))">Now</button>
        </div>

        <div v-if="parsedTs" class="ts-kv-list">
          <div class="ts-kv-row">
            <span>Detected</span>
            <strong>{{ parsedTs.unitLabel }} · {{ parsedTs.rel }}</strong>
          </div>
          <button type="button" class="ts-kv-row clickable" @click="copyVal('local', parsedTs.local)">
            <span>Local Time</span>
            <strong>{{ parsedTs.local }}</strong>
          </button>
          <button type="button" class="ts-kv-row clickable" @click="copyVal('utc', parsedTs.utc)">
            <span>UTC</span>
            <strong>{{ parsedTs.utc }}</strong>
          </button>
          <button type="button" class="ts-kv-row clickable" @click="copyVal('iso', parsedTs.iso)">
            <span>ISO 8601</span>
            <strong>{{ parsedTs.iso }}</strong>
          </button>
        </div>
        <div v-else class="ts-err">Please enter a valid integer timestamp</div>
      </section>

      <!-- Date -> Timestamp -->
      <section class="ts-panel">
        <div class="ts-panel-head">
          <h3>Date → Timestamp</h3>
          <div class="ts-seg">
            <button type="button" :class="{ active: dateTz === 'local' }" @click="dateTz = 'local'">Local</button>
            <button type="button" :class="{ active: dateTz === 'utc' }" @click="dateTz = 'utc'">UTC</button>
          </div>
        </div>

        <input v-model="dateInput" type="datetime-local" step="1" class="ts-datetime-input" />

        <div class="ts-quick-chips">
          <button type="button" @click="setQuickDate('now')">Now</button>
          <button type="button" @click="setQuickDate('today')">Today 00:00</button>
          <button type="button" @click="setQuickDate('month')">1st of Month</button>
        </div>

        <div v-if="convertedFromDate" class="ts-kv-list">
          <button type="button" class="ts-kv-row clickable" @click="copyVal('out-s', convertedFromDate.sec)">
            <span>Seconds (10-digit)</span>
            <strong>{{ convertedFromDate.sec }}</strong>
          </button>
          <button type="button" class="ts-kv-row clickable" @click="copyVal('out-ms', convertedFromDate.ms)">
            <span>Milliseconds (13-digit)</span>
            <strong>{{ convertedFromDate.ms }}</strong>
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.ts-wrap {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.ts-clock-card {
  background: #0b1120;
  color: #ffffff;
  border-radius: 18px;
  padding: 1.25rem 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.ts-clock-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.ts-clock-sub {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.86rem;
  color: rgba(255, 255, 255, 0.72);
  font-variant-numeric: tabular-nums;
}

.ts-clock-controls {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.ts-seg {
  display: inline-flex;
  gap: 0.2rem;
  padding: 0.22rem;
  border-radius: 9px;
  background: rgba(148, 163, 184, 0.16);
}

.ts-seg button {
  height: 26px;
  padding: 0 0.62rem;
  border-radius: 6px;
  border: 0;
  background: transparent;
  color: inherit;
  opacity: 0.72;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}

.ts-seg button.active {
  background: #ffffff;
  color: #0b1120;
  opacity: 1;
}

.ts-panel .ts-seg {
  background: #f1f5f9;
  color: #475569;
}

.ts-panel .ts-seg button.active {
  background: #0b1120;
  color: #ffffff;
}

.ts-icon-btn,
.ts-copy-pri {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  height: 30px;
  padding: 0 0.75rem;
  border-radius: 9px;
  border: 0;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
}

.ts-icon-btn {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}

.ts-copy-pri {
  background: #3b82f6;
  color: #ffffff;
}

.ts-live-num {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: clamp(2rem, 5vw, 3rem);
  font-weight: 800;
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;
}

.ts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
}

.ts-panel {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  padding: 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.ts-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.ts-panel-head h3 {
  margin: 0;
  font-size: 0.92rem;
  font-weight: 700;
}

.ts-input-row {
  display: flex;
  gap: 0.45rem;
}

.ts-input-row input,
.ts-datetime-input {
  flex: 1;
  width: 100%;
  box-sizing: border-box;
  height: 40px;
  padding: 0 0.8rem;
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #f8fafc;
  color: #0f172a;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.92rem;
  font-weight: 600;
}

.ts-fill-btn {
  height: 40px;
  padding: 0 0.9rem;
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.ts-quick-chips {
  display: flex;
  gap: 0.4rem;
}

.ts-quick-chips button {
  height: 28px;
  padding: 0 0.7rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #475569;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
}

.ts-kv-list {
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
}

.ts-kv-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.6rem 0.8rem;
  border-radius: 10px;
  border: 0;
  background: #f8fafc;
  font: inherit;
  font-size: 0.82rem;
  color: #475569;
  text-align: left;
  font-variant-numeric: tabular-nums;
}

.ts-kv-row.clickable {
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.ts-kv-row.clickable:hover {
  background: #eff6ff;
}

.ts-kv-row strong {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #0f172a;
  font-size: 0.84rem;
}

.ts-err {
  padding: 0.75rem;
  border-radius: 10px;
  background: #fef2f2;
  color: #dc2626;
  font-size: 0.8rem;
  font-weight: 600;
}

@media (max-width: 820px) {
  .ts-grid {
    grid-template-columns: 1fr;
  }
}
</style>
