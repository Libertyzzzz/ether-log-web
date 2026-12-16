<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import QRCode, { type QRCodeErrorCorrectionLevel } from 'qrcode'
import { Download, ImagePlus, RotateCcw } from 'lucide-vue-next'
import { toast } from '../../utils/toast'

type PayloadMode = 'url' | 'text' | 'wifi' | 'vcard'
type DotShape = 'square' | 'dots' | 'rounded'
type CenterBadgeMode = 'none' | 'nextify' | 'text' | 'image'

interface ColorPreset {
  id: string
  name: string
  fgStart: string
  fgEnd: string
  bg: string
}

const COLOR_PRESETS: ColorPreset[] = [
  { id: 'obsidian', name: 'Obsidian', fgStart: '#0b1120', fgEnd: '#0b1120', bg: '#ffffff' },
  { id: 'cobalt', name: 'Cobalt Gradient', fgStart: '#0f172a', fgEnd: '#2563eb', bg: '#ffffff' },
  { id: 'emerald', name: 'Emerald', fgStart: '#064e3b', fgEnd: '#10b981', bg: '#ffffff' },
  { id: 'indigo', name: 'Nebula Indigo', fgStart: '#312e81', fgEnd: '#7c3aed', bg: '#ffffff' },
  { id: 'warm', name: 'Amber Orange', fgStart: '#7c2d12', fgEnd: '#ea580c', bg: '#fffbf7' },
  { id: 'dark', name: 'Night Neon', fgStart: '#f8fafc', fgEnd: '#60a5fa', bg: '#0b1120' },
]

const canvasRef = ref<HTMLCanvasElement | null>(null)
const errorMessage = ref('')

const state = reactive({
  payloadMode: 'url' as PayloadMode,
  urlValue: 'https://nextifyos.com',
  textValue: 'Hello from NEXTIFY Tools',
  wifiSsid: 'NEXTIFY-Studio',
  wifiPassword: '',
  wifiEncryption: 'WPA' as 'WPA' | 'WEP' | 'nopass',
  vcardName: 'NEXTIFY Studio',
  vcardOrg: 'NEXTIFY Studio',
  vcardPhone: '',
  vcardEmail: 'hello@nextifyos.com',
  vcardUrl: 'https://nextifyos.com',

  dotShape: 'rounded' as DotShape,
  colorPresetId: 'cobalt',
  fgStart: '#0f172a',
  fgEnd: '#2563eb',
  bgColor: '#ffffff',
  badgeMode: 'nextify' as CenterBadgeMode,
  badgeText: 'NX',
  badgeImageData: '',
  caption: 'NEXTIFYOS.COM',
})

const effectiveEcc = computed<QRCodeErrorCorrectionLevel>(() =>
  state.badgeMode !== 'none' ? 'H' : 'M',
)

const encodedPayload = computed(() => {
  if (state.payloadMode === 'url') {
    return state.urlValue.trim() || 'https://nextifyos.com'
  }
  if (state.payloadMode === 'text') {
    return state.textValue.trim() || 'NEXTIFY'
  }
  if (state.payloadMode === 'wifi') {
    const esc = (v: string) => v.replace(/([\\;,:])/g, '\\$1')
    const pass = state.wifiEncryption === 'nopass' ? '' : esc(state.wifiPassword)
    return `WIFI:T:${state.wifiEncryption};S:${esc(state.wifiSsid || 'WiFi')};P:${pass};;`
  }
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${state.vcardName.trim() || 'NEXTIFY Studio'}`,
    state.vcardOrg.trim() ? `ORG:${state.vcardOrg.trim()}` : '',
    state.vcardPhone.trim() ? `TEL:${state.vcardPhone.trim()}` : '',
    state.vcardEmail.trim() ? `EMAIL:${state.vcardEmail.trim()}` : '',
    state.vcardUrl.trim() ? `URL:${state.vcardUrl.trim()}` : '',
    'END:VCARD',
  ]
    .filter(Boolean)
    .join('\n')
})

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function isInsideCenterExclusion(row: number, col: number, count: number): boolean {
  if (state.badgeMode === 'none') return false
  const center = (count - 1) / 2
  const halfSpan = Math.max(2.6, count * 0.13)
  return Math.abs(row - center) <= halfSpan && Math.abs(col - center) <= halfSpan
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

async function renderCanvas() {
  const canvas = canvasRef.value
  if (!canvas) return
  errorMessage.value = ''

  let qr: ReturnType<typeof QRCode.create>
  try {
    qr = QRCode.create(encodedPayload.value, { errorCorrectionLevel: effectiveEcc.value })
  } catch {
    errorMessage.value = 'Content is too long for QR capacity. Please shorten it.'
    return
  }

  const size = 1024
  const captionText = state.caption.trim()
  const totalHeight = captionText ? size + 104 : size
  canvas.width = size
  canvas.height = totalHeight

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.fillStyle = state.bgColor
  ctx.fillRect(0, 0, size, totalHeight)

  const count = qr.modules.size
  const quietMargin = 76
  const cell = (size - quietMargin * 2) / count

  const grad = ctx.createLinearGradient(quietMargin, quietMargin, size - quietMargin, size - quietMargin)
  grad.addColorStop(0, state.fgStart)
  grad.addColorStop(1, state.fgEnd)
  ctx.fillStyle = grad

  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (!qr.modules.get(r, c)) continue
      if (isInsideCenterExclusion(r, c, count)) continue

      const x = quietMargin + c * cell
      const y = quietMargin + r * cell

      if (state.dotShape === 'dots') {
        ctx.beginPath()
        ctx.arc(x + cell / 2, y + cell / 2, cell * 0.42, 0, Math.PI * 2)
        ctx.fill()
      } else if (state.dotShape === 'rounded') {
        drawRoundedRectPath(ctx, x + cell * 0.06, y + cell * 0.06, cell * 0.88, cell * 0.88, cell * 0.28)
        ctx.fill()
      } else {
        ctx.fillRect(x, y, Math.ceil(cell), Math.ceil(cell))
      }
    }
  }

  if (state.badgeMode !== 'none') {
    const plateSize = size * 0.22
    const px = (size - plateSize) / 2
    const py = (size - plateSize) / 2

    ctx.fillStyle = state.bgColor
    drawRoundedRectPath(ctx, px - 12, py - 12, plateSize + 24, plateSize + 24, 34)
    ctx.fill()

    if (state.badgeMode === 'nextify') {
      ctx.fillStyle = '#0b1120'
      drawRoundedRectPath(ctx, px, py, plateSize, plateSize, 28)
      ctx.fill()

      ctx.lineCap = 'round'
      ctx.lineWidth = plateSize * 0.11
      const pad = plateSize * 0.28
      ctx.strokeStyle = '#ffffff'
      ctx.beginPath()
      ctx.moveTo(px + pad, py + pad)
      ctx.lineTo(px + plateSize - pad, py + plateSize - pad)
      ctx.stroke()

      ctx.strokeStyle = '#3b82f6'
      ctx.beginPath()
      ctx.moveTo(px + plateSize - pad, py + pad)
      ctx.lineTo(px + pad, py + plateSize - pad)
      ctx.stroke()

      ctx.fillStyle = '#0b1120'
      ctx.beginPath()
      ctx.arc(px + plateSize / 2, py + plateSize / 2, plateSize * 0.055, 0, Math.PI * 2)
      ctx.fill()
    } else if (state.badgeMode === 'text') {
      ctx.fillStyle = '#0b1120'
      drawRoundedRectPath(ctx, px, py, plateSize, plateSize, 28)
      ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.font = `800 ${Math.round(plateSize * 0.34)}px Inter, system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText((state.badgeText.trim() || 'NX').slice(0, 4), px + plateSize / 2, py + plateSize / 2 + 2)
    } else if (state.badgeMode === 'image' && state.badgeImageData) {
      try {
        const img = await loadImageElement(state.badgeImageData)
        ctx.save()
        drawRoundedRectPath(ctx, px, py, plateSize, plateSize, 24)
        ctx.clip()
        ctx.drawImage(img, px, py, plateSize, plateSize)
        ctx.restore()
      } catch {
        // ignore broken image
      }
    }
  }

  if (captionText) {
    ctx.fillStyle = state.fgStart
    ctx.font = '700 32px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(captionText.slice(0, 32), size / 2, size + 32)
  }
}

function buildSvgMarkup(): string {
  const qr = QRCode.create(encodedPayload.value, { errorCorrectionLevel: effectiveEcc.value })
  const count = qr.modules.size
  const size = 1024
  const captionText = state.caption.trim()
  const totalHeight = captionText ? size + 104 : size
  const quietMargin = 76
  const cell = (size - quietMargin * 2) / count

  const shapes: string[] = []
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (!qr.modules.get(r, c)) continue
      if (isInsideCenterExclusion(r, c, count)) continue
      const x = quietMargin + c * cell
      const y = quietMargin + r * cell
      if (state.dotShape === 'dots') {
        shapes.push(`<circle cx="${(x + cell / 2).toFixed(2)}" cy="${(y + cell / 2).toFixed(2)}" r="${(cell * 0.42).toFixed(2)}" />`)
      } else if (state.dotShape === 'rounded') {
        shapes.push(`<rect x="${(x + cell * 0.06).toFixed(2)}" y="${(y + cell * 0.06).toFixed(2)}" width="${(cell * 0.88).toFixed(2)}" height="${(cell * 0.88).toFixed(2)}" rx="${(cell * 0.28).toFixed(2)}" />`)
      } else {
        shapes.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${(cell + 0.35).toFixed(2)}" height="${(cell + 0.35).toFixed(2)}" />`)
      }
    }
  }

  let badgeSvg = ''
  if (state.badgeMode !== 'none') {
    const plateSize = size * 0.22
    const px = (size - plateSize) / 2
    const py = (size - plateSize) / 2
    badgeSvg += `<rect x="${(px - 12).toFixed(1)}" y="${(py - 12).toFixed(1)}" width="${(plateSize + 24).toFixed(1)}" height="${(plateSize + 24).toFixed(1)}" rx="34" fill="${state.bgColor}" />`

    if (state.badgeMode === 'nextify') {
      const pad = plateSize * 0.28
      const sw = (plateSize * 0.11).toFixed(1)
      badgeSvg += `<rect x="${px.toFixed(1)}" y="${py.toFixed(1)}" width="${plateSize.toFixed(1)}" height="${plateSize.toFixed(1)}" rx="28" fill="#0b1120" />`
      badgeSvg += `<line x1="${(px + pad).toFixed(1)}" y1="${(py + pad).toFixed(1)}" x2="${(px + plateSize - pad).toFixed(1)}" y2="${(py + plateSize - pad).toFixed(1)}" stroke="#ffffff" stroke-width="${sw}" stroke-linecap="round" />`
      badgeSvg += `<line x1="${(px + plateSize - pad).toFixed(1)}" y1="${(py + pad).toFixed(1)}" x2="${(px + pad).toFixed(1)}" y2="${(py + plateSize - pad).toFixed(1)}" stroke="#3b82f6" stroke-width="${sw}" stroke-linecap="round" />`
      badgeSvg += `<circle cx="${(px + plateSize / 2).toFixed(1)}" cy="${(py + plateSize / 2).toFixed(1)}" r="${(plateSize * 0.055).toFixed(1)}" fill="#0b1120" />`
    } else if (state.badgeMode === 'text') {
      const safeTxt = (state.badgeText.trim() || 'NX').slice(0, 4).replace(/[<>&"]/g, '')
      badgeSvg += `<rect x="${px.toFixed(1)}" y="${py.toFixed(1)}" width="${plateSize.toFixed(1)}" height="${plateSize.toFixed(1)}" rx="28" fill="#0b1120" />`
      badgeSvg += `<text x="${(px + plateSize / 2).toFixed(1)}" y="${(py + plateSize / 2 + 12).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="Inter, sans-serif" font-weight="800" font-size="${Math.round(plateSize * 0.34)}">${safeTxt}</text>`
    } else if (state.badgeMode === 'image' && state.badgeImageData) {
      badgeSvg += `<clipPath id="nxLogoClip"><rect x="${px.toFixed(1)}" y="${py.toFixed(1)}" width="${plateSize.toFixed(1)}" height="${plateSize.toFixed(1)}" rx="24" /></clipPath>`
      badgeSvg += `<image href="${state.badgeImageData}" x="${px.toFixed(1)}" y="${py.toFixed(1)}" width="${plateSize.toFixed(1)}" height="${plateSize.toFixed(1)}" clip-path="url(#nxLogoClip)" preserveAspectRatio="xMidYMid slice" />`
    }
  }

  const captionSvg = captionText
    ? `<text x="${size / 2}" y="${size + 40}" text-anchor="middle" fill="${state.fgStart}" font-family="Inter, sans-serif" font-weight="700" font-size="32">${captionText.slice(0, 32).replace(/[<>&"]/g, '')}</text>`
    : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${totalHeight}" width="${size}" height="${totalHeight}">
  <defs>
    <linearGradient id="qrGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${state.fgStart}" />
      <stop offset="100%" stop-color="${state.fgEnd}" />
    </linearGradient>
  </defs>
  <rect width="${size}" height="${totalHeight}" fill="${state.bgColor}" />
  <g fill="url(#qrGrad)">
    ${shapes.join('\n    ')}
  </g>
  ${badgeSvg}
  ${captionSvg}
</svg>`
}

function selectColorPreset(preset: ColorPreset) {
  state.colorPresetId = preset.id
  state.fgStart = preset.fgStart
  state.fgEnd = preset.fgEnd
  state.bgColor = preset.bg
}

function handleLogoUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (file.size > 3 * 1024 * 1024) {
    toast('Logo must be under 3 MB', 'error')
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result === 'string') {
      state.badgeImageData = reader.result
      state.badgeMode = 'image'
    }
  }
  reader.readAsDataURL(file)
  input.value = ''
}

function downloadPng() {
  if (!canvasRef.value || errorMessage.value) return
  const a = document.createElement('a')
  a.href = canvasRef.value.toDataURL('image/png')
  a.download = `nextify-qr-${Date.now()}.png`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  toast('Downloaded 1024px PNG', 'success')
}

function downloadSvg() {
  if (errorMessage.value) return
  try {
    const svg = buildSvgMarkup()
    const a = document.createElement('a')
    a.href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
    a.download = `nextify-qr-${Date.now()}.svg`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    toast('Downloaded vector SVG', 'success')
  } catch {
    toast('SVG export failed', 'error')
  }
}

function resetQrDefaults() {
  state.payloadMode = 'url'
  state.urlValue = 'https://nextifyos.com'
  state.dotShape = 'rounded'
  selectColorPreset(COLOR_PRESETS[1])
  state.badgeMode = 'nextify'
  state.caption = 'NEXTIFYOS.COM'
}

watch(
  () => [
    encodedPayload.value,
    state.dotShape,
    state.fgStart,
    state.fgEnd,
    state.bgColor,
    effectiveEcc.value,
    state.badgeMode,
    state.badgeText,
    state.badgeImageData,
    state.caption,
  ],
  () => {
    renderCanvas()
  },
)

onMounted(async () => {
  await nextTick()
  renderCanvas()
})
</script>

<template>
  <div class="qr-studio">
    <!-- Left Sticky Dot-Grid Podium + Floating Dock -->
    <div class="qr-stage-col">
      <div class="qr-artboard">
        <span class="qr-ecc-pill">ECC Level {{ effectiveEcc }}</span>

        <div class="qr-canvas-plate">
          <canvas ref="canvasRef" class="qr-canvas" />
          <p v-if="errorMessage" class="qr-err">{{ errorMessage }}</p>
        </div>

        <div class="qr-dock">
          <button type="button" class="qr-dock-btn primary" :disabled="Boolean(errorMessage)" @click="downloadPng">
            <Download :size="15" />
            <span>Download PNG</span>
          </button>
          <button type="button" class="qr-dock-btn" :disabled="Boolean(errorMessage)" @click="downloadSvg">
            <Download :size="15" />
            <span>Download SVG</span>
          </button>
          <button type="button" class="qr-dock-icon" title="Reset defaults" @click="resetQrDefaults">
            <RotateCcw :size="15" />
          </button>
        </div>
      </div>
    </div>

    <!-- Right Compact 360px Inspector -->
    <aside class="qr-inspector">
      <!-- Type Switcher -->
      <div class="qr-tabs" role="tablist" aria-label="QR payload type">
        <button type="button" class="qr-tab" :class="{ active: state.payloadMode === 'url' }" @click="state.payloadMode = 'url'">URL</button>
        <button type="button" class="qr-tab" :class="{ active: state.payloadMode === 'text' }" @click="state.payloadMode = 'text'">Text</button>
        <button type="button" class="qr-tab" :class="{ active: state.payloadMode === 'wifi' }" @click="state.payloadMode = 'wifi'">Wi-Fi</button>
        <button type="button" class="qr-tab" :class="{ active: state.payloadMode === 'vcard' }" @click="state.payloadMode = 'vcard'">vCard</button>
      </div>

      <!-- Content Block -->
      <div class="qr-block">
        <input v-if="state.payloadMode === 'url'" v-model="state.urlValue" type="url" placeholder="https://nextifyos.com" />

        <textarea v-else-if="state.payloadMode === 'text'" v-model="state.textValue" rows="3" placeholder="Enter text payload..." />

        <div v-else-if="state.payloadMode === 'wifi'" class="qr-form-grid">
          <input v-model="state.wifiSsid" type="text" placeholder="Wi-Fi SSID" />
          <select v-model="state.wifiEncryption">
            <option value="WPA">WPA/WPA2</option>
            <option value="WEP">WEP</option>
            <option value="nopass">Open (No Pass)</option>
          </select>
          <input
            v-if="state.wifiEncryption !== 'nopass'"
            v-model="state.wifiPassword"
            type="text"
            class="qr-span2"
            placeholder="Wi-Fi Password"
          />
        </div>

        <div v-else class="qr-form-grid">
          <input v-model="state.vcardName" type="text" placeholder="Full Name" />
          <input v-model="state.vcardOrg" type="text" placeholder="Organization / Studio" />
          <input v-model="state.vcardPhone" type="text" placeholder="Phone" />
          <input v-model="state.vcardEmail" type="email" placeholder="Email" />
          <input v-model="state.vcardUrl" type="url" class="qr-span2" placeholder="Website URL" />
        </div>
      </div>

      <!-- Visual Block -->
      <div class="qr-block">
        <!-- 6 Color Orbs + Custom Swatches -->
        <div class="qr-color-row">
          <button
            v-for="preset in COLOR_PRESETS"
            :key="preset.id"
            type="button"
            class="qr-orb"
            :class="{ active: state.colorPresetId === preset.id }"
            :style="{ background: `linear-gradient(135deg, ${preset.fgStart}, ${preset.fgEnd})` }"
            :title="preset.name"
            :aria-label="preset.name"
            @click="selectColorPreset(preset)"
          ></button>

          <div class="qr-custom-swatches" title="Custom palette">
            <input v-model="state.fgStart" type="color" aria-label="Start color" @input="state.colorPresetId = 'custom'" />
            <input v-model="state.fgEnd" type="color" aria-label="End color" @input="state.colorPresetId = 'custom'" />
            <input v-model="state.bgColor" type="color" aria-label="Background color" @input="state.colorPresetId = 'custom'" />
          </div>
        </div>

        <!-- Shape Pills -->
        <div class="qr-seg">
          <button type="button" class="qr-seg-btn" :class="{ active: state.dotShape === 'square' }" @click="state.dotShape = 'square'">Square</button>
          <button type="button" class="qr-seg-btn" :class="{ active: state.dotShape === 'rounded' }" @click="state.dotShape = 'rounded'">Rounded</button>
          <button type="button" class="qr-seg-btn" :class="{ active: state.dotShape === 'dots' }" @click="state.dotShape = 'dots'">Dots</button>
        </div>

        <!-- Center Mark Pills -->
        <div class="qr-seg">
          <button type="button" class="qr-seg-btn" :class="{ active: state.badgeMode === 'none' }" @click="state.badgeMode = 'none'">None</button>
          <button type="button" class="qr-seg-btn" :class="{ active: state.badgeMode === 'nextify' }" @click="state.badgeMode = 'nextify'">Prism</button>
          <button type="button" class="qr-seg-btn" :class="{ active: state.badgeMode === 'text' }" @click="state.badgeMode = 'text'">Text</button>
          <label class="qr-seg-btn" :class="{ active: state.badgeMode === 'image' }">
            <ImagePlus :size="13" />
            <span>Logo</span>
            <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden @change="handleLogoUpload" />
          </label>
        </div>

        <input v-if="state.badgeMode === 'text'" v-model="state.badgeText" type="text" maxlength="4" placeholder="Center badge text (1–3 chars)" />
        <input v-model="state.caption" type="text" maxlength="32" placeholder="Bottom caption (leave blank to hide)" />
      </div>
    </aside>
  </div>
</template>

<style scoped>
.qr-studio {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) 360px;
  gap: 1.25rem;
  align-items: start;
}

.qr-stage-col {
  position: sticky;
  top: 84px;
}

.qr-artboard {
  position: relative;
  min-height: 440px;
  padding: 2.25rem 1.5rem 4.25rem;
  border-radius: 20px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background-color: #f1f5f9;
  background-image: radial-gradient(#cbd5e1 1px, transparent 1px);
  background-size: 16px 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.qr-ecc-pill {
  position: absolute;
  top: 14px;
  right: 16px;
  padding: 0.22rem 0.6rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.88);
  border: 1px solid rgba(15, 23, 42, 0.08);
  font-size: 0.72rem;
  font-weight: 600;
  color: #475569;
}

.qr-canvas-plate {
  padding: 0.65rem;
  border-radius: 20px;
  background: #ffffff;
  box-shadow: 0 22px 48px rgba(15, 23, 42, 0.12);
}

.qr-canvas {
  display: block;
  width: 280px;
  max-width: 100%;
  height: auto;
  border-radius: 14px;
}

.qr-err {
  margin: 0.5rem 0 0;
  font-size: 0.8rem;
  font-weight: 600;
  color: #dc2626;
  text-align: center;
}

.qr-dock {
  position: absolute;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.12);
}

.qr-dock-btn,
.qr-dock-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.36rem;
  height: 34px;
  border-radius: 999px;
  border: 0;
  background: transparent;
  color: #334155;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
}

.qr-dock-btn {
  padding: 0 0.9rem;
}

.qr-dock-btn:hover,
.qr-dock-icon:hover {
  background: #f1f5f9;
}

.qr-dock-btn.primary {
  background: #0b1120;
  color: #ffffff;
}

.qr-dock-btn.primary:hover:not(:disabled) {
  background: #1d4ed8;
}

.qr-dock-icon {
  width: 34px;
}

.qr-inspector {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.qr-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.3rem;
  padding: 0.3rem;
  border-radius: 13px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
}

.qr-tab {
  height: 34px;
  border-radius: 9px;
  border: 0;
  background: transparent;
  color: #64748b;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
}

.qr-tab.active {
  background: #0b1120;
  color: #ffffff;
}

.qr-block {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  padding: 0.95rem;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.qr-block input[type="text"],
.qr-block input[type="url"],
.qr-block input[type="email"],
.qr-block select,
.qr-block textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 10px;
  padding: 0.5rem 0.7rem;
  font: inherit;
  font-size: 0.85rem;
  color: #0f172a;
  background: #f8fafc;
}

.qr-block input:focus,
.qr-block select:focus,
.qr-block textarea:focus {
  outline: none;
  border-color: #3b82f6;
  background: #ffffff;
}

.qr-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}

.qr-span2 {
  grid-column: span 2;
}

.qr-color-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.qr-orb {
  width: 28px;
  height: 28px;
  border-radius: 999px;
  border: 2px solid rgba(15, 23, 42, 0.12);
  cursor: pointer;
  flex-shrink: 0;
  transition: transform 0.15s ease;
}

.qr-orb:hover {
  transform: scale(1.08);
}

.qr-orb.active {
  border-color: #ffffff;
  box-shadow: 0 0 0 2px #2563eb;
}

.qr-custom-swatches {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-left: auto;
  padding-left: 0.45rem;
  border-left: 1px solid rgba(15, 23, 42, 0.08);
}

.qr-custom-swatches input[type="color"] {
  width: 24px;
  height: 24px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  border-radius: 999px;
  padding: 0;
  background: transparent;
  cursor: pointer;
}

.qr-seg {
  display: flex;
  gap: 0.35rem;
}

.qr-seg-btn {
  flex: 1;
  height: 32px;
  border-radius: 9px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #475569;
  font-size: 0.78rem;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.28rem;
  cursor: pointer;
}

.qr-seg-btn.active {
  background: #0b1120;
  border-color: #0b1120;
  color: #ffffff;
}

@media (max-width: 960px) {
  .qr-studio {
    grid-template-columns: 1fr;
  }

  .qr-stage-col {
    position: static;
  }
}
</style>
