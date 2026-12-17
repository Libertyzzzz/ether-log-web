<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  Check,
  RotateCcw,
  Scissors,
  Share2,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-vue-next'
import {
  playShredSound,
  playSmashSound,
  playStardustSound,
  playUiClick,
  triggerHaptic,
} from './shredAudio'

type ShredMode = 'shred' | 'smash' | 'stardust'
type GamePhase = 'idle' | 'destroying' | 'done'

interface ShredRibbon {
  sx: number
  sw: number
  x: number
  y: number
  vy: number
  vx: number
  phaseOffset: number
  curl: number
  delayMs: number
}

interface SmashShard {
  sx: number
  sy: number
  sw: number
  sh: number
  x: number
  y: number
  w: number
  h: number
  vx: number
  vy: number
  angle: number
  vAngle: number
  bounces: number
  alpha: number
}

interface DustParticle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  delayMs: number
  alpha: number
  swayFreq: number
  swayPhase: number
}

const emit = defineEmits<{
  navigate: [section: string]
}>()

const STORAGE_COUNT_KEY = 'nextify_shred_count'
const STORAGE_MUTE_KEY = 'nextify_shred_muted'
const MAX_CHARS = 220

const PRESETS = [
  'Friday prod deploy',
  'Endless meetings',
  'Unread inbox (142)',
  'Overthinking at 2 AM',
  'Scope creep',
  'Deadline tomorrow',
]

const CALM_LINES = [
  'Gone. Take a slow breath.',
  'Officially reduced to nothing.',
  'One less thing living rent-free in your head.',
  'All clear. Lighter already.',
  'Not your problem anymore—even for a minute.',
]

const MODES: Array<{ key: ShredMode; label: string; hint: string }> = [
  { key: 'shred', label: 'Shred', hint: 'Strip-cut paper feed' },
  { key: 'smash', label: 'Smash', hint: 'Gravity shatter & bounce' },
  { key: 'stardust', label: 'Stardust', hint: 'Dissolve into drifting glow' },
]

const mode = ref<ShredMode>('shred')
const phase = ref<GamePhase>('idle')
const stressText = ref('')
const shredCount = ref(0)
const isMuted = ref(false)
const copiedLink = ref(false)
const calmLineIndex = ref(0)
const isShaking = ref(false)
const textareaEl = ref<HTMLTextAreaElement | null>(null)
const stageCanvasEl = ref<HTMLCanvasElement | null>(null)

let rafId: number | null = null
let activeSmashShards: SmashShard[] = []
let copyResetTimer: ReturnType<typeof setTimeout> | null = null
let shakeTimer: ReturnType<typeof setTimeout> | null = null

const slipCode = computed(() => `SLIP #${String(shredCount.value + 1).padStart(3, '0')}`)
const todayLabel = computed(() =>
  new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
)
const trimmedText = computed(() => stressText.value.trim())
const canDestroy = computed(() => trimmedText.value.length > 0 && phase.value === 'idle')
const activeModeHint = computed(() => MODES.find((m) => m.key === mode.value)?.hint ?? '')
const actionButtonLabel = computed(() => {
  if (mode.value === 'shred') return 'Shred It'
  if (mode.value === 'smash') return 'Smash It'
  return 'Turn to Stardust'
})

onMounted(() => {
  try {
    const savedCount = Number(localStorage.getItem(STORAGE_COUNT_KEY) || '0')
    if (Number.isFinite(savedCount) && savedCount >= 0) {
      shredCount.value = savedCount
    }
    isMuted.value = localStorage.getItem(STORAGE_MUTE_KEY) === '1'
  } catch {
    // Ignore storage access errors
  }
})

onBeforeUnmount(() => {
  stopAnimation()
  if (copyResetTimer) clearTimeout(copyResetTimer)
  if (shakeTimer) clearTimeout(shakeTimer)
})

function stopAnimation() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
  activeSmashShards = []
  isShaking.value = false
}

function selectMode(nextMode: ShredMode) {
  if (phase.value === 'destroying') return
  mode.value = nextMode
  playUiClick(isMuted.value)
}

function toggleMute() {
  isMuted.value = !isMuted.value
  try {
    localStorage.setItem(STORAGE_MUTE_KEY, isMuted.value ? '1' : '0')
  } catch {
    // Ignore storage access errors
  }
  if (!isMuted.value) {
    playUiClick(false)
  }
}

function applyPreset(preset: string) {
  if (phase.value !== 'idle') return
  stressText.value = preset
  playUiClick(isMuted.value)
  nextTick(() => {
    textareaEl.value?.focus()
  })
}

function incrementShredCount() {
  shredCount.value += 1
  calmLineIndex.value = (shredCount.value - 1) % CALM_LINES.length
  try {
    localStorage.setItem(STORAGE_COUNT_KEY, String(shredCount.value))
  } catch {
    // Ignore storage access errors
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n')
  const lines: string[] = []

  for (const para of paragraphs) {
    if (!para) {
      lines.push('')
      continue
    }
    let current = ''
    for (const ch of para) {
      const candidate = current + ch
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate
        continue
      }
      // Prefer breaking on the last space for Latin text when available
      const lastSpace = current.lastIndexOf(' ')
      if (lastSpace > 2 && ch !== ' ') {
        lines.push(current.slice(0, lastSpace))
        current = current.slice(lastSpace + 1) + ch
      } else {
        if (current) lines.push(current)
        current = ch === ' ' ? '' : ch
      }
      if (lines.length >= maxLines) break
    }
    if (lines.length >= maxLines) break
    if (current) lines.push(current)
    if (lines.length >= maxLines) break
  }

  if (lines.length > maxLines) {
    lines.length = maxLines
  }
  return lines
}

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
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function buildPaperOffscreenCanvas(
  cardW: number,
  cardH: number,
  dpr: number,
  text: string,
): HTMLCanvasElement {
  const offscreen = document.createElement('canvas')
  offscreen.width = Math.round(cardW * dpr)
  offscreen.height = Math.round(cardH * dpr)
  const octx = offscreen.getContext('2d')
  if (!octx) return offscreen

  octx.scale(dpr, dpr)

  // Subtle paper body
  drawRoundedRectPath(octx, 0, 0, cardW, cardH, 14)
  octx.fillStyle = '#fffdf8'
  octx.fill()
  octx.lineWidth = 1.25
  octx.strokeStyle = '#e2e8f0'
  octx.stroke()

  // Top perforated strip accent
  octx.save()
  drawRoundedRectPath(octx, 0, 0, cardW, cardH, 14)
  octx.clip()
  octx.fillStyle = '#f8fafc'
  octx.fillRect(0, 0, cardW, 38)
  octx.strokeStyle = '#e2e8f0'
  octx.lineWidth = 1
  octx.setLineDash([4, 4])
  octx.beginPath()
  octx.moveTo(16, 38)
  octx.lineTo(cardW - 16, 38)
  octx.stroke()
  octx.setLineDash([])

  // Horizontal notebook rules
  octx.strokeStyle = 'rgba(148, 163, 184, 0.16)'
  for (let y = 74; y < cardH - 18; y += 28) {
    octx.beginPath()
    octx.moveTo(20, y)
    octx.lineTo(cardW - 20, y)
    octx.stroke()
  }
  octx.restore()

  // Slip metadata
  octx.fillStyle = '#94a3b8'
  octx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
  octx.fillText(slipCode.value, 20, 23)
  const dateWidth = octx.measureText(todayLabel.value).width
  octx.fillText(todayLabel.value, cardW - 20 - dateWidth, 23)

  // User stress note text
  const fontSize = cardW < 340 ? 16 : 18
  const lineHeight = 28
  octx.fillStyle = '#0f172a'
  octx.font = `500 ${fontSize}px Inter, -apple-system, BlinkMacSystemFont, system-ui, sans-serif`
  const lines = wrapTextLines(octx, text, cardW - 44, 5)
  lines.forEach((line, idx) => {
    octx.fillText(line, 22, 66 + idx * lineHeight)
  })

  return offscreen
}

function drawShredderSlot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  pulse: number,
) {
  const h = 22
  drawRoundedRectPath(ctx, x - 14, y - h / 2, w + 28, h, 10)
  const grad = ctx.createLinearGradient(x, y - h / 2, x, y + h / 2)
  grad.addColorStop(0, '#1e293b')
  grad.addColorStop(0.5, '#0f172a')
  grad.addColorStop(1, '#334155')
  ctx.fillStyle = grad
  ctx.fill()

  // Dark mouth slit
  ctx.fillStyle = '#020617'
  ctx.fillRect(x - 4, y - 3, w + 8, 6)

  // Status LED
  ctx.beginPath()
  ctx.arc(x + w + 2, y, 3.2, 0, Math.PI * 2)
  ctx.fillStyle = pulse > 0.5 ? '#ef4444' : '#f97316'
  ctx.fill()
}

async function handleDestroy() {
  if (!canDestroy.value) return
  const note = trimmedText.value
  const currentMode = mode.value
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  stopAnimation()
  phase.value = 'destroying'
  await nextTick()

  const canvas = stageCanvasEl.value
  if (!canvas) {
    finishDestruction()
    return
  }

  const stageWidth = Math.min(canvas.parentElement?.clientWidth || 560, 560)
  const stageHeight = currentMode === 'smash' ? 400 : 380
  const dpr = Math.min(window.devicePixelRatio || 1, 2)

  canvas.width = Math.round(stageWidth * dpr)
  canvas.height = Math.round(stageHeight * dpr)
  canvas.style.width = `${stageWidth}px`
  canvas.style.height = `${stageHeight}px`

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    finishDestruction()
    return
  }

  const cardW = Math.min(stageWidth - 40, 440)
  const cardH = 200
  const cardX = (stageWidth - cardW) / 2
  const offscreen = buildPaperOffscreenCanvas(cardW, cardH, dpr, note)

  if (currentMode === 'shred') {
    playShredSound(isMuted.value)
    triggerHaptic([25, 30, 25, 30, 40])
  } else if (currentMode === 'smash') {
    playSmashSound(isMuted.value)
    triggerHaptic([65, 25, 35])
    if (!reducedMotion) {
      isShaking.value = true
      shakeTimer = setTimeout(() => {
        isShaking.value = false
      }, 150)
    }
  } else {
    playStardustSound(isMuted.value)
    triggerHaptic([18, 40, 18])
  }

  if (reducedMotion) {
    // Simple respectful fade for users who prefer reduced motion
    const start = performance.now()
    const cardY = 30
    const stepFade = (now: number) => {
      const progress = Math.min(1, (now - start) / 450)
      ctx.save()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, stageWidth, stageHeight)
      ctx.globalAlpha = 1 - progress
      ctx.drawImage(offscreen, 0, 0, offscreen.width, offscreen.height, cardX, cardY, cardW, cardH)
      ctx.restore()
      if (progress < 1) {
        rafId = requestAnimationFrame(stepFade)
      } else {
        finishDestruction()
      }
    }
    rafId = requestAnimationFrame(stepFade)
    return
  }

  if (currentMode === 'shred') {
    runShredAnimation(ctx, offscreen, stageWidth, stageHeight, cardX, cardW, cardH, dpr)
  } else if (currentMode === 'smash') {
    runSmashAnimation(ctx, offscreen, stageWidth, stageHeight, cardX, cardW, cardH, dpr)
  } else {
    runStardustAnimation(ctx, offscreen, stageWidth, stageHeight, cardX, cardW, cardH, dpr)
  }
}

function runShredAnimation(
  ctx: CanvasRenderingContext2D,
  offscreen: HTMLCanvasElement,
  stageW: number,
  stageH: number,
  cardX: number,
  cardW: number,
  cardH: number,
  dpr: number,
) {
  const slotY = 205
  const initialCardY = slotY - cardH - 6
  const stripCount = 24
  const stripW = cardW / stripCount
  const srcStripW = offscreen.width / stripCount

  const ribbons: ShredRibbon[] = Array.from({ length: stripCount }, (_, i) => ({
    sx: i * srcStripW,
    sw: srcStripW,
    x: cardX + i * stripW,
    y: slotY + 2,
    vy: 145 + (i % 3) * 18 + Math.random() * 28,
    vx: (Math.random() - 0.5) * 18,
    phaseOffset: i * 0.55 + Math.random() * 0.4,
    curl: (Math.random() - 0.5) * 0.24,
    delayMs: Math.random() * 75,
  }))

  const feedDurationMs = 1280
  const settleDurationMs = 900
  const startTime = performance.now()
  let lastTime = startTime

  const frame = (now: number) => {
    const elapsed = now - startTime
    const dt = Math.min(0.032, (now - lastTime) / 1000)
    lastTime = now

    const feedProgress = Math.min(1, elapsed / feedDurationMs)
    const cardTopY = initialCardY + feedProgress * (cardH + 14)
    const fedHeight = Math.max(0, Math.min(cardH, cardTopY + cardH - slotY))

    ctx.save()
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, stageW, stageH)

    // Draw remaining unshredded upper half clipped above the shredder mouth
    if (cardTopY < slotY) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, stageW, slotY)
      ctx.clip()
      ctx.drawImage(
        offscreen,
        0,
        0,
        offscreen.width,
        offscreen.height,
        cardX,
        cardTopY,
        cardW,
        cardH,
      )
      ctx.restore()
    }

    // Draw shredded paper ribbons emerging beneath the slot
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, slotY, stageW, stageH - slotY)
    ctx.clip()

    const afterFeed = Math.max(0, elapsed - feedDurationMs)
    const globalFade = afterFeed > 0 ? Math.max(0, 1 - afterFeed / settleDurationMs) : 1

    for (let i = 0; i < ribbons.length; i += 1) {
      const r = ribbons[i]
      if (fedHeight <= 2) continue

      const ribbonLen = Math.min(cardH, fedHeight)
      const syStart = Math.max(0, offscreen.height - (ribbonLen / cardH) * offscreen.height)
      const syHeight = offscreen.height - syStart

      if (feedProgress >= 1) {
        r.vy += 290 * dt
        r.y += r.vy * dt
        r.x += r.vx * dt
      } else {
        r.y = slotY + 2
      }

      const flutterX = Math.sin(elapsed * 0.011 + r.phaseOffset) * (feedProgress < 1 ? 3.5 : 6)
      const rot = r.curl * Math.min(1, fedHeight / 90) + Math.sin(elapsed * 0.009 + r.phaseOffset) * 0.06
      const fadeByY = Math.max(0, Math.min(1, 1 - (r.y - (stageH - 65)) / 70))

      ctx.save()
      ctx.globalAlpha = globalFade * fadeByY
      ctx.translate(r.x + stripW / 2 + flutterX, r.y)
      ctx.rotate(rot)
      ctx.drawImage(
        offscreen,
        r.sx,
        syStart,
        r.sw,
        syHeight,
        -stripW / 2,
        0,
        stripW - 1.3,
        ribbonLen,
      )
      ctx.restore()
    }
    ctx.restore()

    // Draw metallic shredder mouth on top of seam
    const ledPulse = feedProgress < 1 ? (Math.sin(elapsed * 0.03) + 1) / 2 : 0
    drawShredderSlot(ctx, cardX, slotY, cardW, ledPulse)

    ctx.restore()

    if (elapsed < feedDurationMs + settleDurationMs) {
      rafId = requestAnimationFrame(frame)
    } else {
      finishDestruction()
    }
  }

  rafId = requestAnimationFrame(frame)
}

function runSmashAnimation(
  ctx: CanvasRenderingContext2D,
  offscreen: HTMLCanvasElement,
  stageW: number,
  stageH: number,
  cardX: number,
  cardW: number,
  cardH: number,
  dpr: number,
) {
  const cardY = 48
  const cols = 7
  const rows = 5
  const cellW = cardW / cols
  const cellH = cardH / rows
  const srcCellW = offscreen.width / cols
  const srcCellH = offscreen.height / rows
  const centerX = cardX + cardW / 2
  const centerY = cardY + cardH / 2

  activeSmashShards = []
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const w = cellW
      const h = cellH
      const x = cardX + col * w
      const y = cardY + row * h
      const cx = x + w / 2
      const cy = y + h / 2
      const dx = cx - centerX + (Math.random() - 0.5) * 18
      const dy = cy - centerY + (Math.random() - 0.5) * 14
      const dist = Math.max(12, Math.hypot(dx, dy))
      const force = 190 + Math.random() * 210

      activeSmashShards.push({
        sx: col * srcCellW,
        sy: row * srcCellH,
        sw: srcCellW,
        sh: srcCellH,
        x,
        y,
        w,
        h,
        vx: (dx / dist) * force + (Math.random() - 0.5) * 80,
        vy: (dy / dist) * force - 140 - Math.random() * 90,
        angle: (Math.random() - 0.5) * 0.2,
        vAngle: (Math.random() - 0.5) * 11,
        bounces: 0,
        alpha: 1,
      })
    }
  }

  const gravity = 1120
  const floorY = stageH - 12
  const totalDurationMs = 1950
  const startTime = performance.now()
  let lastTime = startTime

  const frame = (now: number) => {
    const elapsed = now - startTime
    const dt = Math.min(0.032, (now - lastTime) / 1000)
    lastTime = now

    ctx.save()
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, stageW, stageH)

    // Brief subtle shockwave ring at impact center
    if (elapsed < 280) {
      const t = elapsed / 280
      ctx.beginPath()
      ctx.arc(centerX, centerY, 16 + t * 130, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(37, 99, 235, ${(1 - t) * 0.35})`
      ctx.lineWidth = 2.5
      ctx.stroke()
    }

    const fadeStart = 1280
    for (const s of activeSmashShards) {
      s.vy += gravity * dt
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.angle += s.vAngle * dt

      if (s.x < 4) {
        s.x = 4
        s.vx = Math.abs(s.vx) * 0.65
      } else if (s.x + s.w > stageW - 4) {
        s.x = stageW - 4 - s.w
        s.vx = -Math.abs(s.vx) * 0.65
      }

      if (s.y + s.h >= floorY) {
        s.y = floorY - s.h
        if (s.bounces < 2 && Math.abs(s.vy) > 90) {
          s.vy = -Math.abs(s.vy) * 0.42
          s.vx *= 0.82
          s.vAngle *= 0.68
          s.bounces += 1
        } else {
          s.vy = 0
          s.vx *= 0.88
          s.vAngle *= 0.72
        }
      }

      if (elapsed > fadeStart) {
        s.alpha = Math.max(0, 1 - (elapsed - fadeStart) / (totalDurationMs - fadeStart))
      }

      ctx.save()
      ctx.globalAlpha = s.alpha
      ctx.translate(s.x + s.w / 2, s.y + s.h / 2)
      ctx.rotate(s.angle)
      ctx.drawImage(offscreen, s.sx, s.sy, s.sw, s.sh, -s.w / 2, -s.h / 2, s.w, s.h)
      ctx.restore()
    }

    ctx.restore()

    if (elapsed < totalDurationMs) {
      rafId = requestAnimationFrame(frame)
    } else {
      finishDestruction()
    }
  }

  rafId = requestAnimationFrame(frame)
}

function handleCanvasPointerDown(event: PointerEvent) {
  if (phase.value !== 'destroying' || mode.value !== 'smash' || !stageCanvasEl.value) return
  const rect = stageCanvasEl.value.getBoundingClientRect()
  const px = event.clientX - rect.left
  const py = event.clientY - rect.top
  for (const s of activeSmashShards) {
    const dx = s.x + s.w / 2 - px
    const dy = s.y + s.h / 2 - py
    const dist = Math.max(24, Math.hypot(dx, dy))
    if (dist < 170) {
      const kick = (1 - dist / 170) * 320
      s.vx += (dx / dist) * kick
      s.vy -= 180 + kick * 0.8
      s.vAngle += (Math.random() - 0.5) * 9
    }
  }
  playUiClick(isMuted.value)
}

function runStardustAnimation(
  ctx: CanvasRenderingContext2D,
  offscreen: HTMLCanvasElement,
  stageW: number,
  stageH: number,
  cardX: number,
  cardW: number,
  cardH: number,
  dpr: number,
) {
  const cardY = 85
  const octx = offscreen.getContext('2d')
  const particles: DustParticle[] = []
  const stepCss = 5
  const stepPx = Math.max(4, Math.round(stepCss * dpr))
  const sparklePalette = ['#38bdf8', '#a855f7', '#fbbf24', '#60a5fa']

  if (octx) {
    const imgData = octx.getImageData(0, 0, offscreen.width, offscreen.height).data
    for (let py = 0; py < offscreen.height; py += stepPx) {
      for (let px = 0; px < offscreen.width; px += stepPx) {
        const idx = (py * offscreen.width + px) * 4
        const alpha = imgData[idx + 3]
        if (alpha < 40) continue

        const r = imgData[idx]
        const g = imgData[idx + 1]
        const b = imgData[idx + 2]
        const isInk = r < 140 && g < 140 && b < 140
        // Keep all ink pixels and sample ~42% of paper body pixels for smooth ~450-particle performance
        if (!isInk && Math.random() > 0.42) continue

        const cssX = cardX + px / dpr
        const cssY = cardY + py / dpr
        const progressNorm = px / offscreen.width * 0.65 + (1 - py / offscreen.height) * 0.35
        const color =
          isInk || Math.random() > 0.32
            ? sparklePalette[Math.floor(Math.random() * sparklePalette.length)]
            : `rgb(${r}, ${g}, ${b})`

        particles.push({
          x: cssX,
          y: cssY,
          vx: 18 + Math.random() * 44,
          vy: -(42 + Math.random() * 78),
          size: isInk ? 2.8 : 2.1,
          color,
          delayMs: Math.max(0, (1 - progressNorm) * 620 + Math.random() * 140),
          alpha: 1,
          swayFreq: 2 + Math.random() * 3,
          swayPhase: Math.random() * Math.PI * 2,
        })
      }
    }
  }

  const totalDurationMs = 2050
  const startTime = performance.now()
  let lastTime = startTime

  const frame = (now: number) => {
    const elapsed = now - startTime
    const dt = Math.min(0.032, (now - lastTime) / 1000)
    lastTime = now

    ctx.save()
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, stageW, stageH)

    // Gently fade solid card underneath as dust lifts off
    const baseCardAlpha = Math.max(0, 1 - elapsed / 650)
    if (baseCardAlpha > 0.01) {
      ctx.save()
      ctx.globalAlpha = baseCardAlpha
      ctx.drawImage(offscreen, 0, 0, offscreen.width, offscreen.height, cardX, cardY, cardW, cardH)
      ctx.restore()
    }

    for (const p of particles) {
      if (elapsed < p.delayMs) continue
      const activeMs = elapsed - p.delayMs
      p.x += (p.vx + Math.cos(elapsed * 0.004 * p.swayFreq + p.swayPhase) * 16) * dt
      p.y += p.vy * dt
      p.vy -= 12 * dt
      p.alpha = Math.max(0, 1 - activeMs / 1280)

      if (p.alpha <= 0.01) continue
      ctx.globalAlpha = p.alpha
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.restore()

    if (elapsed < totalDurationMs) {
      rafId = requestAnimationFrame(frame)
    } else {
      finishDestruction()
    }
  }

  rafId = requestAnimationFrame(frame)
}

function finishDestruction() {
  stopAnimation()
  stressText.value = ''
  incrementShredCount()
  phase.value = 'done'
}

function resetShredder() {
  stopAnimation()
  stressText.value = ''
  phase.value = 'idle'
  playUiClick(isMuted.value)
  nextTick(() => {
    textareaEl.value?.focus()
  })
}

async function copyShareLink() {
  const shareUrl = 'https://nextifyos.com/shred'
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(shareUrl)
    } else {
      const input = document.createElement('input')
      input.value = shareUrl
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy')
      document.body.removeChild(input)
    }
    copiedLink.value = true
    playUiClick(isMuted.value)
    if (copyResetTimer) clearTimeout(copyResetTimer)
    copyResetTimer = setTimeout(() => {
      copiedLink.value = false
    }, 2200)
  } catch {
    // Ignore clipboard error
  }
}

function handleKeydown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && canDestroy.value) {
    event.preventDefault()
    void handleDestroy()
  }
}
</script>

<template>
  <main class="sh-page">
    <div class="sh-ambient" aria-hidden="true"></div>

    <div class="sh-container">
      <header class="sh-hero">
        <span class="sh-kicker">
          <ShieldCheck :size="13" />
          <span>100% LOCAL · NOTHING LEAVES YOUR BROWSER</span>
        </span>
        <h1>Stress Shredder</h1>
        <p class="sh-sub">
          Write down whatever is weighing on you, pick a destruction mode, and watch it vanish.
        </p>

        <div class="sh-status-bar">
          <span class="sh-counter-pill">
            <strong>{{ shredCount }}</strong> shredded locally
          </span>
          <button
            type="button"
            class="sh-sound-btn"
            :aria-pressed="!isMuted"
            :title="isMuted ? 'Unmute sound effects' : 'Mute sound effects'"
            @click="toggleMute"
          >
            <VolumeX v-if="isMuted" :size="14" />
            <Volume2 v-else :size="14" />
            <span>{{ isMuted ? 'Sound Off' : 'Sound On' }}</span>
          </button>
        </div>

        <div class="sh-mode-row" role="tablist" aria-label="Destruction mode">
          <button
            v-for="item in MODES"
            :key="item.key"
            type="button"
            class="sh-mode-pill"
            :class="{ active: mode === item.key }"
            :disabled="phase === 'destroying'"
            @click="selectMode(item.key)"
          >
            <Scissors v-if="item.key === 'shred'" :size="14" />
            <Zap v-else-if="item.key === 'smash'" :size="14" />
            <Sparkles v-else :size="14" />
            <span>{{ item.label }}</span>
          </button>
        </div>
        <p class="sh-mode-hint">{{ activeModeHint }}</p>
      </header>

      <!-- Idle / Typing Stage -->
      <section v-if="phase === 'idle'" class="sh-stage" aria-label="Write what stresses you">
        <div class="sh-paper-card" :class="`mode-${mode}`">
          <div class="sh-paper-head">
            <span class="sh-slip-id">{{ slipCode }}</span>
            <span class="sh-slip-date">{{ todayLabel }}</span>
          </div>

          <textarea
            ref="textareaEl"
            v-model="stressText"
            class="sh-textarea"
            :maxlength="MAX_CHARS"
            rows="4"
            placeholder="What's stressing you out right now? (Friday prod deploy, unread emails, rude feedback...)"
            aria-label="What is stressing you out"
            @keydown="handleKeydown"
          ></textarea>

          <div class="sh-paper-foot">
            <span class="sh-shortcut">⌘/Ctrl + Enter to destroy</span>
            <span class="sh-char-count">{{ stressText.length }} / {{ MAX_CHARS }}</span>
          </div>
        </div>

        <!-- Mechanical shredder throat preview when Shred mode is selected -->
        <div v-if="mode === 'shred'" class="sh-slot-preview" aria-hidden="true">
          <div class="sh-slot-slit"></div>
          <span class="sh-slot-led"></span>
        </div>

        <div class="sh-presets" aria-label="Quick stress prompts">
          <span class="sh-presets-label">Quick fill:</span>
          <button
            v-for="preset in PRESETS"
            :key="preset"
            type="button"
            class="sh-preset-chip"
            @click="applyPreset(preset)"
          >
            {{ preset }}
          </button>
        </div>

        <div class="sh-actions">
          <button
            type="button"
            class="sh-destroy-btn"
            :class="`btn-${mode}`"
            :disabled="!canDestroy"
            @click="handleDestroy"
          >
            <Scissors v-if="mode === 'shred'" :size="16" />
            <Zap v-else-if="mode === 'smash'" :size="16" />
            <Sparkles v-else :size="16" />
            <span>{{ actionButtonLabel }}</span>
          </button>
        </div>
      </section>

      <!-- Active Destruction Canvas Stage -->
      <section
        v-else-if="phase === 'destroying'"
        class="sh-stage sh-canvas-stage"
        :class="{ 'is-shaking': isShaking }"
        aria-live="polite"
      >
        <canvas
          ref="stageCanvasEl"
          class="sh-canvas"
          @pointerdown="handleCanvasPointerDown"
        ></canvas>
        <p v-if="mode === 'smash'" class="sh-canvas-tip">Tip: tap anywhere to kick the shards again</p>
      </section>

      <!-- Calm Post-Destruction Stage -->
      <section v-else class="sh-stage sh-done-card" aria-live="polite">
        <div class="sh-done-badge">
          <Sparkles :size="20" />
        </div>
        <h2>{{ CALM_LINES[calmLineIndex] }}</h2>
        <p>
          Nothing was saved or uploaded—only cleared from your screen.
        </p>

        <div class="sh-done-actions">
          <button type="button" class="sh-destroy-btn btn-shred" @click="resetShredder">
            <RotateCcw :size="15" />
            <span>Shred Another</span>
          </button>
          <button type="button" class="sh-share-btn" @click="copyShareLink">
            <Check v-if="copiedLink" :size="15" />
            <Share2 v-else :size="15" />
            <span>{{ copiedLink ? 'Copied link!' : 'Share Stress Shredder' }}</span>
          </button>
        </div>
      </section>

      <footer class="sh-bottom-strip">
        <a href="/tools" @click.prevent="emit('navigate', 'tools')">NEXTIFY Tools ↗</a>
        <span class="sh-dot" aria-hidden="true">·</span>
        <a href="/trip" @click.prevent="emit('navigate', 'trip')">NEXTIFY Trip ↗</a>
        <span class="sh-dot" aria-hidden="true">·</span>
        <a href="/resources" @click.prevent="emit('navigate', 'resources')">Resources ↗</a>
      </footer>
    </div>
  </main>
</template>

<style scoped>
.sh-page {
  position: relative;
  min-height: 82vh;
  background: #ffffff;
  padding: calc(64px + 2.5rem) 1.25rem 4rem;
  color: #0f172a;
  overflow: hidden;
}

.sh-ambient {
  position: absolute;
  top: -120px;
  left: 50%;
  transform: translateX(-50%);
  width: 720px;
  height: 360px;
  background: radial-gradient(circle, rgba(59, 130, 246, 0.1) 0%, rgba(168, 85, 247, 0.05) 45%, transparent 70%);
  pointer-events: none;
}

.sh-container {
  position: relative;
  max-width: 820px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 1.85rem;
}

.sh-hero {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.7rem;
}

.sh-kicker {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.75rem;
  border-radius: 999px;
  background: #f1f5f9;
  color: #2563eb;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.sh-hero h1 {
  margin: 0;
  font-size: clamp(1.95rem, 3.8vw, 2.65rem);
  font-weight: 800;
  letter-spacing: -0.03em;
  color: #0b1120;
}

.sh-sub {
  margin: 0;
  max-width: 520px;
  font-size: 0.94rem;
  line-height: 1.6;
  color: #64748b;
}

.sh-status-bar {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  margin-top: 0.15rem;
}

.sh-counter-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.3rem 0.75rem;
  border-radius: 999px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  color: #475569;
  font-size: 0.76rem;
  font-weight: 500;
}

.sh-counter-pill strong {
  color: #0f172a;
  font-weight: 700;
}

.sh-sound-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  padding: 0.3rem 0.75rem;
  border-radius: 999px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
}

.sh-sound-btn:hover {
  border-color: #cbd5e1;
  color: #0f172a;
  background: #f8fafc;
}

.sh-mode-row {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.4rem;
  margin-top: 0.3rem;
  padding: 0.3rem;
  border-radius: 999px;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
}

.sh-mode-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  padding: 0.44rem 0.95rem;
  border-radius: 999px;
  border: 0;
  background: transparent;
  color: #475569;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease, box-shadow 0.18s ease;
}

.sh-mode-pill:hover:not(:disabled) {
  color: #0f172a;
}

.sh-mode-pill.active {
  background: #0f172a;
  color: #ffffff;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.14);
}

.sh-mode-pill:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.sh-mode-hint {
  margin: 0;
  font-size: 0.76rem;
  color: #94a3b8;
}

.sh-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  width: 100%;
}

.sh-paper-card {
  width: 100%;
  max-width: 480px;
  background: #fffdf8;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.06);
  overflow: hidden;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.sh-paper-card:focus-within {
  border-color: #94a3b8;
  box-shadow: 0 16px 36px rgba(15, 23, 42, 0.09);
}

.sh-paper-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.72rem 1.15rem;
  background: #f8fafc;
  border-bottom: 1px dashed #cbd5e1;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.72rem;
  font-weight: 600;
  color: #94a3b8;
}

.sh-textarea {
  display: block;
  width: 100%;
  box-sizing: border-box;
  padding: 1.05rem 1.2rem;
  border: 0;
  resize: none;
  background-color: transparent;
  background-image: repeating-linear-gradient(
    to bottom,
    transparent,
    transparent 27px,
    rgba(148, 163, 184, 0.14) 27px,
    rgba(148, 163, 184, 0.14) 28px
  );
  background-position: 0 0.9rem;
  color: #0f172a;
  font-family: inherit;
  font-size: 1rem;
  font-weight: 500;
  line-height: 28px;
}

.sh-textarea::placeholder {
  color: #94a3b8;
  font-weight: 400;
}

.sh-textarea:focus {
  outline: none;
}

.sh-paper-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.55rem 1.15rem 0.72rem;
  font-size: 0.72rem;
  color: #94a3b8;
}

.sh-slot-preview {
  position: relative;
  width: 100%;
  max-width: 508px;
  height: 20px;
  border-radius: 10px;
  background: linear-gradient(180deg, #1e293b 0%, #0f172a 55%, #334155 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 18px rgba(15, 23, 42, 0.16);
}

.sh-slot-slit {
  width: calc(100% - 34px);
  height: 5px;
  border-radius: 999px;
  background: #020617;
}

.sh-slot-led {
  position: absolute;
  right: 11px;
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: #22c55e;
  box-shadow: 0 0 8px rgba(34, 197, 94, 0.65);
}

.sh-presets {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 0.4rem;
  max-width: 540px;
  margin-top: 0.15rem;
}

.sh-presets-label {
  font-size: 0.74rem;
  font-weight: 600;
  color: #94a3b8;
  margin-right: 0.15rem;
}

.sh-preset-chip {
  padding: 0.28rem 0.68rem;
  border-radius: 999px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 0.74rem;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
}

.sh-preset-chip:hover {
  border-color: #94a3b8;
  color: #0f172a;
  background: #f8fafc;
}

.sh-actions {
  margin-top: 0.35rem;
}

.sh-destroy-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.78rem 1.8rem;
  border-radius: 999px;
  border: 0;
  color: #ffffff;
  font-size: 0.92rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.16s ease, box-shadow 0.16s ease, opacity 0.16s ease;
}

.sh-destroy-btn.btn-shred {
  background: #0f172a;
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.2);
}

.sh-destroy-btn.btn-smash {
  background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
  box-shadow: 0 8px 20px rgba(37, 99, 235, 0.28);
}

.sh-destroy-btn.btn-stardust {
  background: linear-gradient(135deg, #6366f1 0%, #9333ea 100%);
  box-shadow: 0 8px 20px rgba(124, 58, 237, 0.28);
}

.sh-destroy-btn:hover:not(:disabled) {
  transform: translateY(-2px);
}

.sh-destroy-btn:disabled {
  opacity: 0.38;
  cursor: not-allowed;
  box-shadow: none;
}

.sh-canvas-stage {
  min-height: 390px;
  justify-content: center;
}

.sh-canvas-stage.is-shaking {
  animation: shScreenShake 0.15s ease-in-out;
}

.sh-canvas {
  display: block;
  max-width: 100%;
  touch-action: manipulation;
  cursor: pointer;
}

.sh-canvas-tip {
  margin: 0;
  font-size: 0.76rem;
  color: #94a3b8;
}

.sh-done-card {
  max-width: 480px;
  margin: 0.5rem auto 0;
  padding: 2.3rem 1.5rem;
  border-radius: 18px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  text-align: center;
}

.sh-done-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  border-radius: 14px;
  background: #eff6ff;
  color: #2563eb;
}

.sh-done-card h2 {
  margin: 0.25rem 0 0;
  font-size: 1.35rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: #0f172a;
}

.sh-done-card p {
  margin: 0;
  font-size: 0.88rem;
  color: #64748b;
  max-width: 340px;
}

.sh-done-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.7rem;
  margin-top: 0.65rem;
}

.sh-share-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  padding: 0.76rem 1.35rem;
  border-radius: 999px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #0f172a;
  font-size: 0.86rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.sh-share-btn:hover {
  border-color: #94a3b8;
  background: #f1f5f9;
}

.sh-bottom-strip {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 0.65rem;
  margin-top: 0.75rem;
  padding-top: 1.1rem;
  border-top: 1px solid #f1f5f9;
  font-size: 0.82rem;
}

.sh-bottom-strip a {
  color: #475569;
  text-decoration: none;
  font-weight: 600;
  transition: color 0.15s ease;
}

.sh-bottom-strip a:hover {
  color: #2563eb;
}

.sh-dot {
  color: #cbd5e1;
}

@keyframes shScreenShake {
  0%, 100% { transform: translate(0, 0); }
  25% { transform: translate(-6px, 4px); }
  50% { transform: translate(5px, -4px); }
  75% { transform: translate(-3px, 2px); }
}

@media (max-width: 580px) {
  .sh-page {
    padding: calc(64px + 1.8rem) 1rem 3rem;
  }

  .sh-shortcut {
    display: none;
  }
}
</style>
