<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { Download, Sparkles, Trash2, Upload } from 'lucide-vue-next'
import { toast } from '../../utils/toast'

type OutputFormat = 'image/webp' | 'image/jpeg' | 'image/png'

interface CompressedItem {
  id: number
  name: string
  originalBytes: number
  compressedBytes: number
  origWidth: number
  origHeight: number
  outWidth: number
  outHeight: number
  sourceDataUrl: string
  outputDataUrl: string
}

let nextImgId = 1
const items = ref<CompressedItem[]>([])
const isDragging = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)

const settings = reactive({
  format: 'image/webp' as OutputFormat,
  quality: 82,
  maxWidth: 1920,
})

const MAX_WIDTH_OPTIONS = [
  { label: 'Original', value: 0 },
  { label: '1920px', value: 1920 },
  { label: '1280px', value: 1280 },
  { label: '800px', value: 800 },
]

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

async function compressDataUrl(srcDataUrl: string): Promise<{
  origWidth: number
  origHeight: number
  outWidth: number
  outHeight: number
  compressedBytes: number
  outputDataUrl: string
}> {
  const img = await loadImage(srcDataUrl)
  const origWidth = img.naturalWidth || img.width
  const origHeight = img.naturalHeight || img.height
  let outWidth = origWidth
  let outHeight = origHeight

  if (settings.maxWidth > 0 && origWidth > settings.maxWidth) {
    outWidth = settings.maxWidth
    outHeight = Math.round((origHeight * settings.maxWidth) / origWidth)
  }

  const canvas = document.createElement('canvas')
  canvas.width = outWidth
  canvas.height = outHeight
  const ctx = canvas.getContext('2d')!

  if (settings.format === 'image/jpeg') {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, outWidth, outHeight)
  }
  ctx.drawImage(img, 0, 0, outWidth, outHeight)

  const qualityArg = settings.format === 'image/png' ? undefined : settings.quality / 100
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), settings.format, qualityArg)
  })
  const outputDataUrl = await readAsDataUrl(blob)

  return {
    origWidth,
    origHeight,
    outWidth,
    outHeight,
    compressedBytes: blob.size,
    outputDataUrl,
  }
}

async function handleFiles(fileList: FileList | File[]) {
  const arr = Array.from(fileList).filter((f) => f.type.startsWith('image/'))
  if (!arr.length) {
    toast('Please select PNG, JPEG, or WebP images', 'info')
    return
  }
  for (const file of arr) {
    try {
      const sourceDataUrl = await readAsDataUrl(file)
      const res = await compressDataUrl(sourceDataUrl)
      items.value.push({
        id: nextImgId++,
        name: file.name,
        originalBytes: file.size,
        sourceDataUrl,
        ...res,
      })
    } catch {
      toast(`Failed to process: ${file.name}`, 'error')
    }
  }
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files?.length) void handleFiles(input.files)
  input.value = ''
}

function onDrop(event: DragEvent) {
  isDragging.value = false
  if (event.dataTransfer?.files?.length) void handleFiles(event.dataTransfer.files)
}

async function loadDemoImage() {
  const canvas = document.createElement('canvas')
  canvas.width = 1600
  canvas.height = 1000
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createLinearGradient(0, 0, 1600, 1000)
  grad.addColorStop(0, '#0b1120')
  grad.addColorStop(0.55, '#1d4ed8')
  grad.addColorStop(1, '#38bdf8')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 1600, 1000)

  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.04 + (i % 5) * 0.02})`
    ctx.beginPath()
    ctx.arc((i * 193) % 1600, (i * 137) % 1000, 60 + (i % 4) * 35, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = '#ffffff'
  ctx.font = '800 72px Inter, sans-serif'
  ctx.fillText('NEXTIFY SAMPLE 1600×1000', 120, 520)

  const pngBlob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('demo blob failed'))), 'image/png'),
  )
  const sourceDataUrl = await readAsDataUrl(pngBlob)
  const res = await compressDataUrl(sourceDataUrl)
  items.value.push({
    id: nextImgId++,
    name: 'demo-artwork-1600w.png',
    originalBytes: pngBlob.size,
    sourceDataUrl,
    ...res,
  })
  toast('Generated & compressed sample 1600w image', 'info')
}

async function recompressAll() {
  for (const item of items.value) {
    try {
      const res = await compressDataUrl(item.sourceDataUrl)
      item.compressedBytes = res.compressedBytes
      item.outWidth = res.outWidth
      item.outHeight = res.outHeight
      item.outputDataUrl = res.outputDataUrl
    } catch {
      // ignore
    }
  }
}

function getExt(): string {
  if (settings.format === 'image/webp') return 'webp'
  if (settings.format === 'image/jpeg') return 'jpg'
  return 'png'
}

function downloadItem(item: CompressedItem) {
  const baseName = item.name.replace(/\.[^.]+$/, '')
  const a = document.createElement('a')
  a.href = item.outputDataUrl
  a.download = `${baseName}.${getExt()}`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

function downloadAll() {
  items.value.forEach((item, idx) => {
    setTimeout(() => downloadItem(item), idx * 140)
  })
}

const totalStats = computed(() => {
  const orig = items.value.reduce((s, i) => s + i.originalBytes, 0)
  const comp = items.value.reduce((s, i) => s + i.compressedBytes, 0)
  const pct = orig > 0 ? Math.round(((orig - comp) / orig) * 100) : 0
  return { orig, comp, saved: Math.max(0, orig - comp), pct }
})

watch(() => [settings.format, settings.quality, settings.maxWidth], () => {
  if (items.value.length) void recompressAll()
})
</script>

<template>
  <div class="ic-wrap">
    <!-- Top Compact Controls -->
    <div class="ic-controls-bar">
      <div class="ic-seg">
        <button type="button" :class="{ active: settings.format === 'image/webp' }" @click="settings.format = 'image/webp'">WebP</button>
        <button type="button" :class="{ active: settings.format === 'image/jpeg' }" @click="settings.format = 'image/jpeg'">JPEG</button>
        <button type="button" :class="{ active: settings.format === 'image/png' }" @click="settings.format = 'image/png'">PNG</button>
      </div>

      <label class="ic-quality-slider">
        <span>Quality {{ settings.quality }}%</span>
        <input v-model.number="settings.quality" type="range" min="40" max="96" step="2" :disabled="settings.format === 'image/png'" />
      </label>

      <div class="ic-seg">
        <button
          v-for="opt in MAX_WIDTH_OPTIONS"
          :key="opt.value"
          type="button"
          :class="{ active: settings.maxWidth === opt.value }"
          @click="settings.maxWidth = opt.value"
        >{{ opt.label }}</button>
      </div>
    </div>

    <!-- Dropzone -->
    <div
      class="ic-dropzone"
      :class="{ dragging: isDragging }"
      @dragover.prevent="isDragging = true"
      @dragleave="isDragging = false"
      @drop.prevent="onDrop"
      @click="fileInputRef?.click()"
    >
      <input ref="fileInputRef" type="file" multiple accept="image/png,image/jpeg,image/webp" hidden @change="onFileChange" />
      <Upload :size="24" class="ic-ico" />
      <div class="ic-drop-text">
        <strong>Drop images to batch compress, or click to select</strong>
        <span>Re-encoded locally via browser Canvas · Zero server uploads</span>
      </div>
      <button type="button" class="ic-demo-btn" @click.stop="loadDemoImage">
        <Sparkles :size="14" />
        <span>Try Sample Image</span>
      </button>
    </div>

    <!-- Results List -->
    <section v-if="items.length" class="ic-results">
      <div class="ic-summary-bar">
        <span>
          Processed <b>{{ items.length }}</b> image{{ items.length > 1 ? 's' : '' }} · Saved <b class="saved">{{ formatBytes(totalStats.saved) }}</b> ({{ totalStats.pct }}%)
        </span>
        <div class="ic-summary-actions">
          <button type="button" class="ic-btn-ghost" @click="items = []">Clear</button>
          <button type="button" class="ic-btn-pri" @click="downloadAll">
            <Download :size="14" />
            <span>Download All</span>
          </button>
        </div>
      </div>

      <div class="ic-cards">
        <div v-for="item in items" :key="item.id" class="ic-item">
          <img :src="item.outputDataUrl" :alt="item.name" class="ic-thumb" />
          <div class="ic-meta">
            <strong :title="item.name">{{ item.name }}</strong>
            <div class="ic-nums">
              <span>{{ item.outWidth }}×{{ item.outHeight }}</span>
              <span>{{ formatBytes(item.originalBytes) }} → <b>{{ formatBytes(item.compressedBytes) }}</b></span>
              <span class="ic-save-pill">
                -{{ Math.max(0, Math.round(((item.originalBytes - item.compressedBytes) / item.originalBytes) * 100)) }}%
              </span>
            </div>
          </div>
          <div class="ic-item-ops">
            <button type="button" class="ic-dl-one" @click="downloadItem(item)">
              <Download :size="14" />
            </button>
            <button type="button" class="ic-del-one" @click="items = items.filter((x) => x.id !== item.id)">
              <Trash2 :size="14" />
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.ic-wrap {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.ic-controls-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.65rem 0.9rem;
  border-radius: 14px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
}

.ic-seg {
  display: inline-flex;
  gap: 0.25rem;
  padding: 0.25rem;
  border-radius: 10px;
  background: #f8fafc;
}

.ic-seg button {
  height: 30px;
  padding: 0 0.72rem;
  border-radius: 7px;
  border: 0;
  background: transparent;
  color: #64748b;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
}

.ic-seg button.active {
  background: #0b1120;
  color: #ffffff;
}

.ic-quality-slider {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  font-size: 0.8rem;
  font-weight: 600;
  color: #334155;
  font-variant-numeric: tabular-nums;
}

.ic-quality-slider input {
  width: 120px;
  accent-color: #0ea5e9;
}

.ic-dropzone {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1.5rem 1.75rem;
  border-radius: 18px;
  border: 2px dashed rgba(15, 23, 42, 0.14);
  background: #ffffff;
  cursor: pointer;
}

.ic-dropzone:hover,
.ic-dropzone.dragging {
  border-color: #0ea5e9;
  background: rgba(14, 165, 233, 0.04);
}

.ic-ico {
  color: #0ea5e9;
  flex-shrink: 0;
}

.ic-drop-text {
  flex: 1;
  min-width: 200px;
}

.ic-drop-text strong {
  display: block;
  font-size: 0.96rem;
  color: #0f172a;
}

.ic-drop-text span {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.8rem;
  color: #64748b;
}

.ic-demo-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  height: 36px;
  padding: 0 0.9rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #f8fafc;
  color: #0f172a;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.ic-results {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 18px;
  padding: 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.ic-summary-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: 0.86rem;
  color: #475569;
  font-variant-numeric: tabular-nums;
}

.saved {
  color: #059669;
}

.ic-summary-actions {
  display: flex;
  gap: 0.45rem;
}

.ic-btn-ghost,
.ic-btn-pri {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  height: 34px;
  padding: 0 0.95rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.ic-btn-ghost {
  border: 0;
  background: transparent;
  color: #64748b;
}

.ic-btn-pri {
  border: 0;
  background: #0b1120;
  color: #ffffff;
}

.ic-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

.ic-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.65rem;
  border-radius: 13px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.06);
}

.ic-thumb {
  width: 56px;
  height: 56px;
  border-radius: 9px;
  object-fit: cover;
  background: #e2e8f0;
  flex-shrink: 0;
}

.ic-meta {
  flex: 1;
  min-width: 0;
}

.ic-meta strong {
  display: block;
  font-size: 0.84rem;
  color: #0f172a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ic-nums {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  margin-top: 0.25rem;
  font-size: 0.74rem;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.ic-save-pill {
  padding: 0.12rem 0.45rem;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.12);
  color: #059669;
  font-weight: 700;
}

.ic-item-ops {
  display: flex;
  gap: 0.3rem;
}

.ic-dl-one,
.ic-del-one {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #334155;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.ic-del-one:hover {
  color: #dc2626;
}

@media (max-width: 820px) {
  .ic-cards {
    grid-template-columns: 1fr;
  }
}
</style>
