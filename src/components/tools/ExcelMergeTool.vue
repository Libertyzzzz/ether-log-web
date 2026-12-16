<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import * as XLSX from 'xlsx'
import { ArrowDown, ArrowUp, Download, FileSpreadsheet, Sparkles, Trash2, Upload } from 'lucide-vue-next'
import { toast } from '../../utils/toast'

interface ParsedExcelFile {
  id: number
  name: string
  sheetNames: string[]
  selectedSheet: string
  sheetsData: Record<string, string[][]>
}

let nextFileId = 1
const files = ref<ParsedExcelFile[]>([])
const isDragging = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)

const options = reactive({
  alignByHeader: true,
  deduplicate: true,
  dropEmptyRows: true,
  addSourceCol: false,
})

function normalizeSheetRows(ws: XLSX.WorkSheet): string[][] {
  const raw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }) as unknown[][]
  return raw.map((row) => row.map((cell) => (cell == null ? '' : String(cell).trim())))
}

async function handleFiles(fileList: FileList | File[]) {
  const arr = Array.from(fileList)
  let added = 0
  for (const file of arr) {
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      toast(`Skipped unsupported file: ${file.name}`, 'info')
      continue
    }
    try {
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(buf, { type: 'array' })
      const sheetsData: Record<string, string[][]> = {}
      for (const name of wb.SheetNames) {
        sheetsData[name] = normalizeSheetRows(wb.Sheets[name])
      }
      if (!wb.SheetNames.length) continue
      files.value.push({
        id: nextFileId++,
        name: file.name,
        sheetNames: wb.SheetNames,
        selectedSheet: wb.SheetNames[0],
        sheetsData,
      })
      added += 1
    } catch {
      toast(`Failed to parse: ${file.name}`, 'error')
    }
  }
  if (added > 0) {
    toast(`Loaded ${added} spreadsheet${added > 1 ? 's' : ''}`, 'success')
  }
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files?.length) {
    void handleFiles(input.files)
  }
  input.value = ''
}

function onDrop(event: DragEvent) {
  isDragging.value = false
  if (event.dataTransfer?.files?.length) {
    void handleFiles(event.dataTransfer.files)
  }
}

function loadDemoTables() {
  files.value = [
    {
      id: nextFileId++,
      name: 'East_Q4_Orders.xlsx',
      sheetNames: ['Sheet1'],
      selectedSheet: 'Sheet1',
      sheetsData: {
        Sheet1: [
          ['Order ID', 'Channel', 'Amount', 'Status'],
          ['NX-1001', 'Direct Web', '2980', 'Paid'],
          ['NX-1002', 'Organic Search', '1590', 'Paid'],
          ['NX-1003', 'Referral', '4200', 'Pending'],
        ],
      },
    },
    {
      id: nextFileId++,
      name: 'West_Q4_Orders.xlsx',
      sheetNames: ['Sheet1'],
      selectedSheet: 'Sheet1',
      sheetsData: {
        Sheet1: [
          ['Order ID', 'Amount', 'Channel', 'Notes'],
          ['NX-1002', '1590', 'Organic Search', 'Duplicate row test'],
          ['NX-1004', '6800', 'Google SEO', 'New customer'],
          ['', '', '', ''],
          ['NX-1005', '3100', 'Newsletter', 'Team plan'],
        ],
      },
    },
  ]
  toast('Loaded 2 sample sheets (with reordered headers, duplicates & blank rows)', 'info')
}

function moveFile(index: number, delta: number) {
  const target = index + delta
  if (target < 0 || target >= files.value.length) return
  const list = [...files.value]
  const [item] = list.splice(index, 1)
  list.splice(target, 0, item)
  files.value = list
}

function removeFile(id: number) {
  files.value = files.value.filter((f) => f.id !== id)
}

function getFileRowCount(file: ParsedExcelFile): number {
  const rows = file.sheetsData[file.selectedSheet] || []
  return Math.max(0, rows.length - 1)
}

const mergedResult = computed(() => {
  if (!files.value.length) {
    return { headers: [] as string[], rows: [] as string[][], removedDuplicates: 0, removedEmpty: 0 }
  }

  let headers: string[] = []
  const bodyRows: string[][] = []
  let removedEmpty = 0

  if (options.alignByHeader) {
    const headerSet: string[] = []
    for (const f of files.value) {
      const sheetRows = f.sheetsData[f.selectedSheet] || []
      const fileHeaders = sheetRows[0] || []
      fileHeaders.forEach((h, idx) => {
        const key = h || `Col ${idx + 1}`
        if (!headerSet.includes(key)) headerSet.push(key)
      })
    }
    headers = options.addSourceCol ? [...headerSet, 'Source File'] : headerSet

    for (const f of files.value) {
      const sheetRows = f.sheetsData[f.selectedSheet] || []
      const fileHeaders = (sheetRows[0] || []).map((h, idx) => h || `Col ${idx + 1}`)
      for (let r = 1; r < sheetRows.length; r++) {
        const rawRow = sheetRows[r] || []
        const isEmpty = rawRow.every((c) => !c)
        if (options.dropEmptyRows && isEmpty) {
          removedEmpty += 1
          continue
        }
        const aligned = headerSet.map((targetH) => {
          const idx = fileHeaders.indexOf(targetH)
          return idx >= 0 ? rawRow[idx] ?? '' : ''
        })
        if (options.addSourceCol) aligned.push(f.name)
        bodyRows.push(aligned)
      }
    }
  } else {
    let maxCols = 0
    for (const f of files.value) {
      const sheetRows = f.sheetsData[f.selectedSheet] || []
      for (const row of sheetRows) {
        if (row.length > maxCols) maxCols = row.length
      }
    }
    const firstHeaders = files.value[0]?.sheetsData[files.value[0].selectedSheet]?.[0] || []
    const baseHeaders = Array.from({ length: maxCols }, (_, i) => firstHeaders[i] || `Col ${i + 1}`)
    headers = options.addSourceCol ? [...baseHeaders, 'Source File'] : baseHeaders

    for (let fIdx = 0; fIdx < files.value.length; fIdx++) {
      const f = files.value[fIdx]
      const sheetRows = f.sheetsData[f.selectedSheet] || []
      const startRow = fIdx === 0 ? 1 : sheetRows[0]?.join('|') === firstHeaders.join('|') ? 1 : 0
      for (let r = startRow; r < sheetRows.length; r++) {
        const rawRow = sheetRows[r] || []
        const isEmpty = rawRow.every((c) => !c)
        if (options.dropEmptyRows && isEmpty) {
          removedEmpty += 1
          continue
        }
        const padded = Array.from({ length: maxCols }, (_, i) => rawRow[i] ?? '')
        if (options.addSourceCol) padded.push(f.name)
        bodyRows.push(padded)
      }
    }
  }

  let finalRows = bodyRows
  let removedDuplicates = 0
  if (options.deduplicate) {
    const seen = new Set<string>()
    finalRows = []
    const compareCols = options.addSourceCol ? headers.length - 1 : headers.length
    for (const row of bodyRows) {
      const sig = JSON.stringify(row.slice(0, compareCols))
      if (seen.has(sig)) {
        removedDuplicates += 1
        continue
      }
      seen.add(sig)
      finalRows.push(row)
    }
  }

  return { headers, rows: finalRows, removedDuplicates, removedEmpty }
})

const previewRows = computed(() => mergedResult.value.rows.slice(0, 50))

function exportXlsx() {
  if (!mergedResult.value.headers.length) return
  const aoa = [mergedResult.value.headers, ...mergedResult.value.rows]
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Merged')
  XLSX.writeFile(wb, `nextify-merged-${Date.now()}.xlsx`)
  toast(`Exported ${mergedResult.value.rows.length} rows to Excel`, 'success')
}

function exportCsv() {
  if (!mergedResult.value.headers.length) return
  const aoa = [mergedResult.value.headers, ...mergedResult.value.rows]
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  const csv = XLSX.utils.sheet_to_csv(ws)
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `nextify-merged-${Date.now()}.csv`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
  toast('Exported UTF-8 CSV', 'success')
}
</script>

<template>
  <div class="em-wrap">
    <!-- Top Dropzone + Quick Demo -->
    <div
      class="em-dropzone"
      :class="{ dragging: isDragging }"
      @dragover.prevent="isDragging = true"
      @dragleave="isDragging = false"
      @drop.prevent="onDrop"
      @click="fileInputRef?.click()"
    >
      <input
        ref="fileInputRef"
        type="file"
        multiple
        accept=".xlsx,.xls,.csv"
        hidden
        @change="onFileChange"
      />
      <Upload :size="24" class="em-upload-icon" />
      <div class="em-drop-text">
        <strong>Drop multiple .xlsx / .xls / .csv spreadsheets, or click to select</strong>
        <span>Parsed and merged locally in your browser · Files never leave your device</span>
      </div>
      <button type="button" class="em-demo-btn" @click.stop="loadDemoTables">
        <Sparkles :size="14" />
        <span>Load Sample Sheets</span>
      </button>
    </div>

    <template v-if="files.length">
      <!-- Cleaning Options & Export Bar -->
      <div class="em-toolbar">
        <div class="em-toggles">
          <button type="button" class="em-toggle" :class="{ active: options.alignByHeader }" @click="options.alignByHeader = !options.alignByHeader">Align Headers</button>
          <button type="button" class="em-toggle" :class="{ active: options.deduplicate }" @click="options.deduplicate = !options.deduplicate">Deduplicate</button>
          <button type="button" class="em-toggle" :class="{ active: options.dropEmptyRows }" @click="options.dropEmptyRows = !options.dropEmptyRows">Drop Blanks</button>
          <button type="button" class="em-toggle" :class="{ active: options.addSourceCol }" @click="options.addSourceCol = !options.addSourceCol">Add Source Col</button>
        </div>

        <div class="em-actions">
          <button type="button" class="em-btn-ghost" @click="files = []">Clear</button>
          <button type="button" class="em-btn-sec" @click="exportCsv">
            <Download :size="14" />
            <span>Export CSV</span>
          </button>
          <button type="button" class="em-btn-pri" @click="exportXlsx">
            <Download :size="14" />
            <span>Export Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      <!-- Queue + Preview Grid -->
      <div class="em-split">
        <aside class="em-queue-card">
          <div class="em-card-head">
            <span>Merge Queue ({{ files.length }})</span>
          </div>
          <div class="em-file-list">
            <div v-for="(file, idx) in files" :key="file.id" class="em-file-item">
              <FileSpreadsheet :size="16" class="em-file-ico" />
              <div class="em-file-meta">
                <strong :title="file.name">{{ file.name }}</strong>
                <div class="em-file-sub">
                  <span>{{ getFileRowCount(file) }} rows</span>
                  <select v-if="file.sheetNames.length > 1" v-model="file.selectedSheet">
                    <option v-for="s in file.sheetNames" :key="s" :value="s">{{ s }}</option>
                  </select>
                </div>
              </div>
              <div class="em-file-ops">
                <button type="button" :disabled="idx === 0" title="Move up" @click="moveFile(idx, -1)">
                  <ArrowUp :size="13" />
                </button>
                <button type="button" :disabled="idx === files.length - 1" title="Move down" @click="moveFile(idx, 1)">
                  <ArrowDown :size="13" />
                </button>
                <button type="button" class="danger" title="Remove" @click="removeFile(file.id)">
                  <Trash2 :size="13" />
                </button>
              </div>
            </div>
          </div>
        </aside>

        <section class="em-preview-card">
          <div class="em-stats-strip">
            <span>Merged: <b>{{ mergedResult.rows.length }}</b> rows × <b>{{ mergedResult.headers.length }}</b> cols</span>
            <span v-if="mergedResult.removedDuplicates" class="em-clean-badge">{{ mergedResult.removedDuplicates }} duplicates removed</span>
            <span v-if="mergedResult.removedEmpty" class="em-clean-badge">{{ mergedResult.removedEmpty }} blank rows dropped</span>
          </div>

          <div class="em-table-scroll">
            <table class="em-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th v-for="(h, hi) in mergedResult.headers" :key="hi">{{ h }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, ri) in previewRows" :key="ri">
                  <td class="em-row-idx">{{ ri + 1 }}</td>
                  <td v-for="(cell, ci) in row" :key="ci">{{ cell }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.em-wrap {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.em-dropzone {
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
  transition: border-color 0.16s ease, background-color 0.16s ease;
}

.em-dropzone:hover,
.em-dropzone.dragging {
  border-color: #10b981;
  background: rgba(16, 185, 129, 0.04);
}

.em-upload-icon {
  color: #10b981;
  flex-shrink: 0;
}

.em-drop-text {
  flex: 1;
  min-width: 200px;
}

.em-drop-text strong {
  display: block;
  font-size: 0.96rem;
  color: #0f172a;
}

.em-drop-text span {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.8rem;
  color: #64748b;
}

.em-demo-btn {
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

.em-demo-btn:hover {
  background: #f1f5f9;
}

.em-toolbar {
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

.em-toggles {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.em-toggle {
  height: 32px;
  padding: 0 0.78rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #64748b;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
}

.em-toggle.active {
  background: #0b1120;
  border-color: #0b1120;
  color: #ffffff;
}

.em-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.em-btn-ghost,
.em-btn-sec,
.em-btn-pri {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  height: 34px;
  padding: 0 0.9rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.em-btn-ghost {
  border: 0;
  background: transparent;
  color: #64748b;
}

.em-btn-sec {
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #f8fafc;
  color: #0f172a;
}

.em-btn-pri {
  border: 0;
  background: #10b981;
  color: #ffffff;
}

.em-split {
  display: grid;
  grid-template-columns: 310px minmax(0, 1fr);
  gap: 1rem;
  align-items: start;
}

.em-queue-card,
.em-preview-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  padding: 1rem;
}

.em-card-head {
  font-size: 0.82rem;
  font-weight: 700;
  color: #334155;
  margin-bottom: 0.75rem;
}

.em-file-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.em-file-item {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.55rem 0.65rem;
  border-radius: 11px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.06);
}

.em-file-ico {
  color: #10b981;
  flex-shrink: 0;
}

.em-file-meta {
  flex: 1;
  min-width: 0;
}

.em-file-meta strong {
  display: block;
  font-size: 0.8rem;
  color: #0f172a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.em-file-sub {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.15rem;
  font-size: 0.72rem;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.em-file-sub select {
  font-size: 0.7rem;
  border-radius: 6px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
}

.em-file-ops {
  display: flex;
  gap: 0.2rem;
}

.em-file-ops button {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background: #ffffff;
  color: #475569;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.em-file-ops button:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.em-file-ops button.danger:hover {
  color: #dc2626;
}

.em-stats-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin-bottom: 0.75rem;
  font-size: 0.82rem;
  color: #475569;
  font-variant-numeric: tabular-nums;
}

.em-clean-badge {
  padding: 0.16rem 0.55rem;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.1);
  color: #059669;
  font-size: 0.72rem;
  font-weight: 600;
}

.em-table-scroll {
  overflow: auto;
  max-height: 420px;
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.06);
}

.em-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
}

.em-table th,
.em-table td {
  padding: 0.52rem 0.7rem;
  text-align: left;
  border-bottom: 1px solid rgba(15, 23, 42, 0.05);
  white-space: nowrap;
}

.em-table th {
  position: sticky;
  top: 0;
  background: #f8fafc;
  font-weight: 700;
  color: #334155;
}

.em-row-idx {
  color: #94a3b8;
  width: 32px;
}

@media (max-width: 900px) {
  .em-split {
    grid-template-columns: 1fr;
  }
}
</style>
