<script setup lang="ts">
import { computed, ref } from 'vue'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { ArrowDown, ArrowUp, Download, FileText, Sparkles, Trash2, Upload } from 'lucide-vue-next'
import { toast } from '../../utils/toast'

type PdfMode = 'merge' | 'split'

interface PdfItem {
  id: number
  name: string
  sizeBytes: number
  pageCount: number
  bytes: Uint8Array
}

let nextPdfId = 1
const mode = ref<PdfMode>('merge')
const mergeList = ref<PdfItem[]>([])
const splitDoc = ref<PdfItem | null>(null)
const selectedPages = ref<number[]>([])
const rangeInput = ref('')
const isProcessing = ref(false)
const isDragging = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function triggerPdfDownload(bytes: Uint8Array, filename: string) {
  const blob = new Blob([new Uint8Array(bytes).buffer], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function parsePdfFile(file: File): Promise<PdfItem | null> {
  try {
    const ab = await file.arrayBuffer()
    const bytes = new Uint8Array(ab)
    const doc = await PDFDocument.load(bytes)
    return {
      id: nextPdfId++,
      name: file.name,
      sizeBytes: file.size,
      pageCount: doc.getPageCount(),
      bytes,
    }
  } catch {
    toast(`Could not read ${file.name} (it may be encrypted or corrupted)`, 'error')
    return null
  }
}

async function handleFiles(fileList: FileList | File[]) {
  const arr = Array.from(fileList).filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
  if (!arr.length) {
    toast('Please select a .pdf file', 'info')
    return
  }

  if (mode.value === 'merge') {
    for (const f of arr) {
      const parsed = await parsePdfFile(f)
      if (parsed) mergeList.value.push(parsed)
    }
  } else {
    const parsed = await parsePdfFile(arr[0])
    if (parsed) {
      splitDoc.value = parsed
      selectedPages.value = Array.from({ length: parsed.pageCount }, (_, i) => i + 1)
      rangeInput.value = parsed.pageCount > 1 ? `1-${parsed.pageCount}` : '1'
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

async function createSamplePdfBytes(title: string, pages: number, accent: [number, number, number]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.HelveticaBold)
  for (let p = 1; p <= pages; p++) {
    const page = doc.addPage([595, 842])
    page.drawRectangle({ x: 48, y: 740, width: 499, height: 48, color: rgb(...accent) })
    page.drawText(`${title} - Page ${p}`, { x: 64, y: 756, size: 18, font, color: rgb(1, 1, 1) })
    page.drawText('Generated locally by NEXTIFY PDF Studio', { x: 64, y: 690, size: 12, font, color: rgb(0.2, 0.25, 0.35) })
  }
  return doc.save()
}

async function loadDemoPdfs() {
  if (mode.value === 'merge') {
    const b1 = await createSamplePdfBytes('NEXTIFY Report A', 2, [0.05, 0.09, 0.18])
    const b2 = await createSamplePdfBytes('NEXTIFY Appendix B', 3, [0.15, 0.39, 0.92])
    mergeList.value = [
      { id: nextPdfId++, name: 'Report_A.pdf', sizeBytes: b1.byteLength, pageCount: 2, bytes: b1 },
      { id: nextPdfId++, name: 'Appendix_B.pdf', sizeBytes: b2.byteLength, pageCount: 3, bytes: b2 },
    ]
    toast('Generated 2 sample PDFs', 'info')
  } else {
    const b = await createSamplePdfBytes('NEXTIFY Multi-Page Doc', 6, [0.15, 0.39, 0.92])
    splitDoc.value = { id: nextPdfId++, name: 'Sample_6Pages.pdf', sizeBytes: b.byteLength, pageCount: 6, bytes: b }
    selectedPages.value = [1, 2, 3]
    rangeInput.value = '1-3'
    toast('Loaded 6-page sample PDF', 'info')
  }
}

function moveMergeItem(idx: number, delta: number) {
  const target = idx + delta
  if (target < 0 || target >= mergeList.value.length) return
  const arr = [...mergeList.value]
  const [item] = arr.splice(idx, 1)
  arr.splice(target, 0, item)
  mergeList.value = arr
}

function removeMergeItem(id: number) {
  mergeList.value = mergeList.value.filter((item) => item.id !== id)
}

const totalMergePages = computed(() => mergeList.value.reduce((acc, item) => acc + item.pageCount, 0))

async function exportMergedPdf() {
  if (mergeList.value.length < 2 || isProcessing.value) return
  isProcessing.value = true
  try {
    const outDoc = await PDFDocument.create()
    for (const item of mergeList.value) {
      const src = await PDFDocument.load(item.bytes)
      const pages = await outDoc.copyPages(src, src.getPageIndices())
      pages.forEach((p) => outDoc.addPage(p))
    }
    const bytes = await outDoc.save()
    triggerPdfDownload(bytes, `nextify-merged-${Date.now()}.pdf`)
    toast(`Merged ${totalMergePages.value} pages and exported`, 'success')
  } catch {
    toast('Merge failed. Please verify the PDF files.', 'error')
  } finally {
    isProcessing.value = false
  }
}

function togglePage(p: number) {
  if (selectedPages.value.includes(p)) {
    selectedPages.value = selectedPages.value.filter((x) => x !== p)
  } else {
    selectedPages.value = [...selectedPages.value, p].sort((a, b) => a - b)
  }
  rangeInput.value = formatPageRanges(selectedPages.value)
}

function formatPageRanges(pages: number[]): string {
  if (!pages.length) return ''
  const sorted = [...pages].sort((a, b) => a - b)
  const parts: string[] = []
  let start = sorted[0]
  let prev = sorted[0]
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i]
    } else {
      parts.push(start === prev ? `${start}` : `${start}-${prev}`)
      start = prev = sorted[i]
    }
  }
  parts.push(start === prev ? `${start}` : `${start}-${prev}`)
  return parts.join(', ')
}

function applyRangeInput() {
  if (!splitDoc.value) return
  const max = splitDoc.value.pageCount
  const set = new Set<number>()
  for (const part of rangeInput.value.split(/[,，\s]+/)) {
    const seg = part.trim()
    if (!seg) continue
    const range = seg.match(/^(\d+)-(\d+)$/)
    if (range) {
      const a = Math.max(1, Math.min(max, Number(range[1])))
      const b = Math.max(1, Math.min(max, Number(range[2])))
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) set.add(i)
    } else if (/^\d+$/.test(seg)) {
      const n = Number(seg)
      if (n >= 1 && n <= max) set.add(n)
    }
  }
  selectedPages.value = Array.from(set).sort((a, b) => a - b)
}

function quickSelectPages(kind: 'all' | 'odd' | 'even' | 'none') {
  if (!splitDoc.value) return
  const total = splitDoc.value.pageCount
  if (kind === 'none') {
    selectedPages.value = []
  } else {
    const arr: number[] = []
    for (let i = 1; i <= total; i++) {
      if (kind === 'all' || (kind === 'odd' && i % 2 === 1) || (kind === 'even' && i % 2 === 0)) {
        arr.push(i)
      }
    }
    selectedPages.value = arr
  }
  rangeInput.value = formatPageRanges(selectedPages.value)
}

async function exportSplitPdf() {
  if (!splitDoc.value || !selectedPages.value.length || isProcessing.value) return
  isProcessing.value = true
  try {
    const src = await PDFDocument.load(splitDoc.value.bytes)
    const outDoc = await PDFDocument.create()
    const indices = selectedPages.value.map((p) => p - 1)
    const copied = await outDoc.copyPages(src, indices)
    copied.forEach((p) => outDoc.addPage(p))
    const bytes = await outDoc.save()
    triggerPdfDownload(bytes, `nextify-split-${Date.now()}.pdf`)
    toast(`Extracted ${selectedPages.value.length} page${selectedPages.value.length > 1 ? 's' : ''}`, 'success')
  } catch {
    toast('Failed to extract pages', 'error')
  } finally {
    isProcessing.value = false
  }
}
</script>

<template>
  <div class="ps-wrap">
    <!-- Top Mode Switcher -->
    <div class="ps-topbar">
      <div class="ps-tabs" role="tablist" aria-label="PDF mode">
        <button type="button" class="ps-tab" :class="{ active: mode === 'merge' }" @click="mode = 'merge'">Merge PDF</button>
        <button type="button" class="ps-tab" :class="{ active: mode === 'split' }" @click="mode = 'split'">Split / Extract</button>
      </div>

      <button type="button" class="ps-demo-btn" @click="loadDemoPdfs">
        <Sparkles :size="14" />
        <span>Load Sample PDFs</span>
      </button>
    </div>

    <!-- Dropzone -->
    <div
      class="ps-dropzone"
      :class="{ dragging: isDragging }"
      @dragover.prevent="isDragging = true"
      @dragleave="isDragging = false"
      @drop.prevent="onDrop"
      @click="fileInputRef?.click()"
    >
      <input ref="fileInputRef" type="file" :multiple="mode === 'merge'" accept=".pdf,application/pdf" hidden @change="onFileChange" />
      <Upload :size="24" class="ps-upload-ico" />
      <div class="ps-drop-text">
        <strong>{{ mode === 'merge' ? 'Drop multiple PDFs to reorder and merge' : 'Drop a PDF to select and extract pages' }}</strong>
        <span>Lossless client-side processing · Documents are never uploaded</span>
      </div>
    </div>

    <!-- Merge Workspace -->
    <section v-if="mode === 'merge' && mergeList.length" class="ps-panel">
      <div class="ps-panel-head">
        <span>{{ mergeList.length }} file{{ mergeList.length > 1 ? 's' : '' }} · {{ totalMergePages }} pages</span>
        <div class="ps-head-actions">
          <button type="button" class="ps-btn-ghost" @click="mergeList = []">Clear</button>
          <button type="button" class="ps-btn-pri" :disabled="mergeList.length < 2 || isProcessing" @click="exportMergedPdf">
            <Download :size="14" />
            <span>{{ isProcessing ? 'Merging...' : 'Merge & Download PDF' }}</span>
          </button>
        </div>
      </div>

      <div class="ps-list">
        <div v-for="(item, idx) in mergeList" :key="item.id" class="ps-item">
          <FileText :size="16" class="ps-file-ico" />
          <div class="ps-item-meta">
            <strong>{{ item.name }}</strong>
            <span>{{ item.pageCount }} pages · {{ formatSize(item.sizeBytes) }}</span>
          </div>
          <div class="ps-item-ops">
            <button type="button" :disabled="idx === 0" title="Move up" @click="moveMergeItem(idx, -1)"><ArrowUp :size="13" /></button>
            <button type="button" :disabled="idx === mergeList.length - 1" title="Move down" @click="moveMergeItem(idx, 1)"><ArrowDown :size="13" /></button>
            <button type="button" class="danger" title="Remove" @click="removeMergeItem(item.id)"><Trash2 :size="13" /></button>
          </div>
        </div>
      </div>
    </section>

    <!-- Split Workspace -->
    <section v-if="mode === 'split' && splitDoc" class="ps-panel">
      <div class="ps-panel-head">
        <span>{{ splitDoc.name }} ({{ splitDoc.pageCount }} pages · {{ selectedPages.length }} selected)</span>
        <div class="ps-head-actions">
          <button type="button" class="ps-btn-pri" :disabled="!selectedPages.length || isProcessing" @click="exportSplitPdf">
            <Download :size="14" />
            <span>{{ isProcessing ? 'Extracting...' : 'Extract Selected Pages' }}</span>
          </button>
        </div>
      </div>

      <div class="ps-split-controls">
        <input
          v-model="rangeInput"
          type="text"
          placeholder="Enter page ranges, e.g. 1-3, 5"
          @input="applyRangeInput"
        />
        <div class="ps-quick-pills">
          <button type="button" @click="quickSelectPages('all')">All</button>
          <button type="button" @click="quickSelectPages('odd')">Odd</button>
          <button type="button" @click="quickSelectPages('even')">Even</button>
          <button type="button" @click="quickSelectPages('none')">Clear</button>
        </div>
      </div>

      <div class="ps-pages-grid">
        <button
          v-for="p in splitDoc.pageCount"
          :key="p"
          type="button"
          class="ps-page-chip"
          :class="{ active: selectedPages.includes(p) }"
          @click="togglePage(p)"
        >P{{ p }}</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.ps-wrap {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.ps-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.ps-tabs {
  display: inline-flex;
  gap: 0.3rem;
  padding: 0.3rem;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
}

.ps-tab {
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

.ps-tab.active {
  background: #0b1120;
  color: #ffffff;
}

.ps-demo-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  height: 34px;
  padding: 0 0.9rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #0f172a;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.ps-dropzone {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1.5rem 1.75rem;
  border-radius: 18px;
  border: 2px dashed rgba(15, 23, 42, 0.14);
  background: #ffffff;
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease;
}

.ps-dropzone:hover,
.ps-dropzone.dragging {
  border-color: #ef4444;
  background: rgba(239, 68, 68, 0.03);
}

.ps-upload-ico {
  color: #ef4444;
  flex-shrink: 0;
}

.ps-drop-text strong {
  display: block;
  font-size: 0.96rem;
  color: #0f172a;
}

.ps-drop-text span {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.8rem;
  color: #64748b;
}

.ps-panel {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 18px;
  padding: 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.ps-panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: 0.84rem;
  font-weight: 700;
  color: #334155;
  font-variant-numeric: tabular-nums;
}

.ps-head-actions {
  display: flex;
  gap: 0.45rem;
}

.ps-btn-ghost,
.ps-btn-pri {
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

.ps-btn-ghost {
  border: 0;
  background: transparent;
  color: #64748b;
}

.ps-btn-pri {
  border: 0;
  background: #0b1120;
  color: #ffffff;
}

.ps-btn-pri:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.ps-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.ps-item {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.65rem 0.85rem;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.06);
}

.ps-file-ico {
  color: #ef4444;
  flex-shrink: 0;
}

.ps-item-meta {
  flex: 1;
  min-width: 0;
}

.ps-item-meta strong {
  display: block;
  font-size: 0.86rem;
  color: #0f172a;
}

.ps-item-meta span {
  font-size: 0.74rem;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.ps-item-ops {
  display: flex;
  gap: 0.25rem;
}

.ps-item-ops button {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #475569;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.ps-item-ops button.danger:hover {
  color: #dc2626;
}

.ps-split-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
}

.ps-split-controls input {
  flex: 1;
  min-width: 180px;
  height: 36px;
  padding: 0 0.8rem;
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #f8fafc;
  font: inherit;
  font-size: 0.84rem;
}

.ps-quick-pills {
  display: flex;
  gap: 0.35rem;
}

.ps-quick-pills button {
  height: 32px;
  padding: 0 0.72rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #475569;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
}

.ps-pages-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(60px, 1fr));
  gap: 0.5rem;
}

.ps-page-chip {
  height: 44px;
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #475569;
  font-size: 0.84rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.ps-page-chip.active {
  background: #2563eb;
  border-color: #2563eb;
  color: #ffffff;
}
</style>
