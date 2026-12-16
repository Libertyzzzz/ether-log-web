<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Check, CheckCircle2, Copy, ShieldAlert, Upload } from 'lucide-vue-next'
import { md5Bytes, md5Text, sha256Bytes } from './md5Engine'
import { toast } from '../../utils/toast'

type HashMode = 'text' | 'file'

const mode = ref<HashMode>('text')
const textInput = ref('nextifyos.com')
const saltInput = ref('')
const textSha256 = ref('')

const fileMeta = ref<{ name: string; size: number } | null>(null)
const fileMd5 = ref('')
const fileSha256 = ref('')
const expectedHash = ref('')
const isDragging = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)
const copiedKey = ref<string | null>(null)

const effectiveText = computed(() => `${textInput.value}${saltInput.value}`)
const md5Lower32 = computed(() => md5Text(effectiveText.value))

watch(
  effectiveText,
  async (val) => {
    textSha256.value = await sha256Bytes(new TextEncoder().encode(val))
  },
  { immediate: true },
)

const textRows = computed(() => [
  { key: 'm32l', label: 'MD5 · 32 lower', value: md5Lower32.value },
  { key: 'm32u', label: 'MD5 · 32 UPPER', value: md5Lower32.value.toUpperCase() },
  { key: 'm16l', label: 'MD5 · 16 lower', value: md5Lower32.value.slice(8, 24) },
  { key: 'm16u', label: 'MD5 · 16 UPPER', value: md5Lower32.value.slice(8, 24).toUpperCase() },
  { key: 'sha256', label: 'SHA-256', value: textSha256.value },
])

async function handleFile(file: File) {
  try {
    const ab = await file.arrayBuffer()
    const bytes = new Uint8Array(ab)
    fileMeta.value = { name: file.name, size: file.size }
    fileMd5.value = md5Bytes(bytes)
    fileSha256.value = await sha256Bytes(bytes)
  } catch {
    toast('Failed to read file', 'error')
  }
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files?.[0]) void handleFile(input.files[0])
  input.value = ''
}

function onDrop(event: DragEvent) {
  isDragging.value = false
  if (event.dataTransfer?.files?.[0]) void handleFile(event.dataTransfer.files[0])
}

const compareStatus = computed(() => {
  const target = expectedHash.value.trim().toLowerCase()
  if (!target || !fileMd5.value) return 'idle'
  if (target === fileMd5.value || target === fileMd5.value.slice(8, 24) || target === fileSha256.value) {
    return 'match'
  }
  return 'mismatch'
})

async function copyHash(key: string, value: string) {
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
    copiedKey.value = key
    toast('Hash copied', 'success')
    setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = null
    }, 1400)
  } catch {
    toast('Copy failed', 'error')
  }
}
</script>

<template>
  <div class="mh-wrap">
    <!-- Top Tabs -->
    <div class="mh-tabs" role="tablist" aria-label="Hash mode">
      <button type="button" :class="{ active: mode === 'text' }" @click="mode = 'text'">Text Hash</button>
      <button type="button" :class="{ active: mode === 'file' }" @click="mode = 'file'">File Checksum</button>
    </div>

    <!-- Text Mode -->
    <section v-if="mode === 'text'" class="mh-card">
      <textarea v-model="textInput" rows="4" placeholder="Enter text to compute MD5 / SHA-256..." />
      <input v-model="saltInput" type="text" placeholder="Optional salt (appended to input text)" class="mh-salt-input" />

      <div class="mh-rows">
        <div v-for="row in textRows" :key="row.key" class="mh-row">
          <span class="mh-lbl">{{ row.label }}</span>
          <code class="mh-val">{{ row.value || '--' }}</code>
          <button type="button" class="mh-copy" @click="copyHash(row.key, row.value)">
            <Check v-if="copiedKey === row.key" :size="14" />
            <Copy v-else :size="14" />
          </button>
        </div>
      </div>
    </section>

    <!-- File Mode -->
    <section v-else class="mh-card">
      <div
        class="mh-dropzone"
        :class="{ dragging: isDragging }"
        @dragover.prevent="isDragging = true"
        @dragleave="isDragging = false"
        @drop.prevent="onDrop"
        @click="fileInputRef?.click()"
      >
        <input ref="fileInputRef" type="file" hidden @change="onFileChange" />
        <Upload :size="22" class="mh-ico" />
        <div>
          <strong>{{ fileMeta ? `${fileMeta.name} (${(fileMeta.size / 1024).toFixed(1)} KB)` : 'Drop any local file here to compute MD5 / SHA-256' }}</strong>
          <span>Files stay strictly inside browser memory — zero uploads</span>
        </div>
      </div>

      <div v-if="fileMd5" class="mh-rows">
        <div class="mh-row">
          <span class="mh-lbl">MD5 (32-char)</span>
          <code class="mh-val">{{ fileMd5 }}</code>
          <button type="button" class="mh-copy" @click="copyHash('fmd5', fileMd5)">
            <Check v-if="copiedKey === 'fmd5'" :size="14" />
            <Copy v-else :size="14" />
          </button>
        </div>
        <div class="mh-row">
          <span class="mh-lbl">SHA-256</span>
          <code class="mh-val">{{ fileSha256 }}</code>
          <button type="button" class="mh-copy" @click="copyHash('fsha', fileSha256)">
            <Check v-if="copiedKey === 'fsha'" :size="14" />
            <Copy v-else :size="14" />
          </button>
        </div>

        <div class="mh-compare-bar">
          <input v-model="expectedHash" type="text" placeholder="Paste expected MD5 / SHA-256 checksum to verify..." />
          <span v-if="compareStatus === 'match'" class="mh-cmp ok">
            <CheckCircle2 :size="14" />
            <span>Match</span>
          </span>
          <span v-else-if="compareStatus === 'mismatch'" class="mh-cmp err">
            <ShieldAlert :size="14" />
            <span>Mismatch</span>
          </span>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.mh-wrap {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.mh-tabs {
  display: inline-flex;
  gap: 0.3rem;
  padding: 0.3rem;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  align-self: flex-start;
}

.mh-tabs button {
  height: 34px;
  padding: 0 1rem;
  border-radius: 9px;
  border: 0;
  background: transparent;
  color: #64748b;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
}

.mh-tabs button.active {
  background: #0b1120;
  color: #ffffff;
}

.mh-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 18px;
  padding: 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.mh-card textarea,
.mh-salt-input,
.mh-compare-bar input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 11px;
  padding: 0.7rem 0.85rem;
  background: #f8fafc;
  color: #0f172a;
  font: inherit;
  font-size: 0.88rem;
}

.mh-card textarea:focus,
.mh-salt-input:focus,
.mh-compare-bar input:focus {
  outline: none;
  border-color: #ec4899;
  background: #ffffff;
}

.mh-rows {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.mh-row {
  display: grid;
  grid-template-columns: 124px minmax(0, 1fr) 34px;
  align-items: center;
  gap: 0.75rem;
  padding: 0.58rem 0.75rem;
  border-radius: 11px;
  background: #f8fafc;
}

.mh-lbl {
  font-size: 0.76rem;
  font-weight: 600;
  color: #64748b;
}

.mh-val {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.82rem;
  font-weight: 600;
  color: #0f172a;
  overflow-x: auto;
  white-space: nowrap;
}

.mh-copy {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #475569;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.mh-dropzone {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  padding: 1.4rem;
  border-radius: 14px;
  border: 2px dashed rgba(15, 23, 42, 0.14);
  background: #f8fafc;
  cursor: pointer;
}

.mh-dropzone.dragging {
  border-color: #ec4899;
}

.mh-ico {
  color: #ec4899;
}

.mh-dropzone strong {
  display: block;
  font-size: 0.9rem;
}

.mh-dropzone span {
  font-size: 0.76rem;
  color: #64748b;
}

.mh-compare-bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.35rem;
}

.mh-cmp {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  padding: 0.35rem 0.75rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 700;
  white-space: nowrap;
}

.mh-cmp.ok { background: rgba(16, 185, 129, 0.12); color: #059669; }
.mh-cmp.err { background: rgba(239, 68, 68, 0.12); color: #dc2626; }

@media (max-width: 720px) {
  .mh-row {
    grid-template-columns: minmax(0, 1fr) 34px;
  }

  .mh-lbl {
    grid-column: span 2;
  }
}
</style>
