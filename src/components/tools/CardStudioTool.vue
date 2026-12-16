<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import html2canvas from 'html2canvas'
import {
  ArrowDownUp,
  BadgeCheck,
  Check,
  Copy,
  Download,
  Heart,
  ImagePlus,
  MessageSquare,
  Moon,
  Plus,
  Repeat2,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-vue-next'
import { toast } from '../../utils/toast'

type CardTemplate = 'quote' | 'social' | 'cover' | 'dialogue'
type AspectMode = 'auto' | '3:4' | '1:1' | '16:9'
type CardSurface = 'light' | 'dark'

interface BgPreset {
  id: string
  name: string
  css: string
  swatch: string
}

interface DialogueMessage {
  id: number
  role: 'left' | 'right'
  sender: string
  text: string
}

const BG_PRESETS: BgPreset[] = [
  {
    id: 'obsidian',
    name: 'Obsidian Night',
    css: 'radial-gradient(circle at 18% 15%, rgba(59, 130, 246, 0.34), transparent 52%), radial-gradient(circle at 85% 82%, rgba(99, 102, 241, 0.28), transparent 50%), linear-gradient(135deg, #0b1120 0%, #111827 55%, #090d16 100%)',
    swatch: 'linear-gradient(135deg, #0b1120, #1d4ed8)',
  },
  {
    id: 'cobalt',
    name: 'Cobalt Mesh',
    css: 'radial-gradient(circle at 20% 20%, rgba(96, 165, 250, 0.55), transparent 50%), linear-gradient(135deg, #1d4ed8 0%, #2563eb 48%, #4f46e5 100%)',
    swatch: 'linear-gradient(135deg, #1d4ed8, #4f46e5)',
  },
  {
    id: 'paper',
    name: 'Warm Paper',
    css: 'radial-gradient(circle at 82% 18%, rgba(251, 191, 36, 0.16), transparent 50%), linear-gradient(145deg, #faf7f2 0%, #f1ebe1 100%)',
    swatch: 'linear-gradient(135deg, #faf7f2, #e7dfd1)',
  },
  {
    id: 'emerald',
    name: 'Forest Emerald',
    css: 'radial-gradient(circle at 15% 80%, rgba(16, 185, 129, 0.3), transparent 55%), linear-gradient(135deg, #064e3b 0%, #0f766e 52%, #0f172a 100%)',
    swatch: 'linear-gradient(135deg, #065f46, #0f172a)',
  },
  {
    id: 'sunset',
    name: 'Sunset Silk',
    css: 'radial-gradient(circle at 18% 22%, rgba(251, 146, 60, 0.45), transparent 52%), linear-gradient(135deg, #fb7185 0%, #f97316 55%, #f59e0b 100%)',
    swatch: 'linear-gradient(135deg, #fb7185, #f59e0b)',
  },
  {
    id: 'titanium',
    name: 'Titanium Minimal',
    css: 'radial-gradient(circle at 80% 15%, rgba(59, 130, 246, 0.12), transparent 52%), linear-gradient(145deg, #f8fafc 0%, #e2e8f0 100%)',
    swatch: 'linear-gradient(135deg, #f8fafc, #cbd5e1)',
  },
  {
    id: 'indigo',
    name: 'Deep Nebula',
    css: 'radial-gradient(circle at 25% 25%, rgba(168, 85, 247, 0.35), transparent 50%), radial-gradient(circle at 80% 75%, rgba(56, 189, 248, 0.25), transparent 50%), linear-gradient(135deg, #1e1b4b 0%, #0f172a 100%)',
    swatch: 'linear-gradient(135deg, #312e81, #0f172a)',
  },
  {
    id: 'white',
    name: 'Pure Canvas',
    css: '#f1f5f9',
    swatch: '#f1f5f9',
  },
]

const TEMPLATE_OPTIONS: Array<{ id: CardTemplate; label: string }> = [
  { id: 'quote', label: 'Quote' },
  { id: 'social', label: 'Social' },
  { id: 'cover', label: 'Cover' },
  { id: 'dialogue', label: 'Chat' },
]

const ASPECT_OPTIONS: Array<{ id: AspectMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: '3:4', label: '3:4' },
  { id: '1:1', label: '1:1' },
  { id: '16:9', label: '16:9' },
]

const stageRef = ref<HTMLElement | null>(null)
const isExporting = ref(false)
const isCopying = ref(false)
const copiedSuccess = ref(false)

const state = reactive({
  template: 'quote' as CardTemplate,
  bgId: 'obsidian',
  cardSurface: 'light' as CardSurface,
  aspect: 'auto' as AspectMode,
  padding: 40,
  radius: 22,
  fontScale: 100,
  showWatermark: true,

  kicker: 'PRODUCT DESIGN',
  title: 'Keep complexity in the engine. Keep the interface effortless.',
  body: 'Instant startup, live visual feedback, and predictable output are what make tools worth bookmarking.',
  author: 'NEXTIFY Studio',
  source: 'nextifyos.com',
  dateText: 'Dec 12, 2026',

  socialName: 'NEXTIFY',
  socialHandle: '@nextifyos',
  socialVerified: true,
  socialAvatarData: '',
  socialTime: '9:30 PM · Dec 12, 2026',
  socialLikes: '1,284',
  socialReposts: '236',
  socialReplies: '48',

  dialogueHeader: 'NEXTIFY Assistant',
  messages: [
    { id: 1, role: 'right', sender: 'Maker', text: 'What makes a browser tool feel genuinely fast?' },
    { id: 2, role: 'left', sender: 'Assistant', text: '1) Zero round-trips—process everything locally via Canvas & WebCrypto; 2) Live preview on every keystroke.' },
    { id: 3, role: 'right', sender: 'Maker', text: 'Clean and private by architecture.' },
  ] as DialogueMessage[],
})

let nextMsgId = 10

const activeBg = computed(() => BG_PRESETS.find((b) => b.id === state.bgId) || BG_PRESETS[0])

const stageStyle = computed(() => {
  const aspectMap: Record<AspectMode, string | undefined> = {
    auto: undefined,
    '3:4': '3 / 4',
    '1:1': '1 / 1',
    '16:9': '16 / 9',
  }
  return {
    background: activeBg.value.css,
    padding: `${state.padding}px`,
    aspectRatio: aspectMap[state.aspect],
  }
})

const cardStyle = computed(() => ({
  borderRadius: `${state.radius}px`,
  fontSize: `${state.fontScale}%`,
}))

const avatarInitial = computed(() => (state.socialName.trim()[0] || 'N').toUpperCase())

function handleAvatarUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (file.size > 3 * 1024 * 1024) {
    toast('Avatar must be under 3 MB', 'error')
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result === 'string') {
      state.socialAvatarData = reader.result
    }
  }
  reader.readAsDataURL(file)
  input.value = ''
}

function addDialogueMessage() {
  const last = state.messages[state.messages.length - 1]
  const nextRole: 'left' | 'right' = last?.role === 'right' ? 'left' : 'right'
  state.messages.push({
    id: nextMsgId++,
    role: nextRole,
    sender: nextRole === 'right' ? 'Maker' : 'Assistant',
    text: 'Enter message text...',
  })
}

function toggleMessageSide(msg: DialogueMessage) {
  msg.role = msg.role === 'left' ? 'right' : 'left'
}

function removeDialogueMessage(id: number) {
  if (state.messages.length <= 1) return
  state.messages = state.messages.filter((m) => m.id !== id)
}

function applyTemplatePreset(tpl: CardTemplate) {
  state.template = tpl
  if (tpl === 'cover') {
    state.aspect = '3:4'
    state.bgId = 'cobalt'
    state.cardSurface = 'dark'
    state.kicker = 'FINANCE MATH'
    state.title = 'Why a 30% Drop Requires a +42.9% Gain to Break Even'
    state.body = 'Exploring asymmetric drawdown math and Quarter-Kelly position sizing.'
  } else if (tpl === 'social') {
    state.aspect = 'auto'
    state.bgId = 'titanium'
    state.cardSurface = 'light'
    state.body = 'Running everyday utilities client-side means sensitive files and images never leave your browser. Privacy by architecture.'
  } else if (tpl === 'dialogue') {
    state.aspect = 'auto'
    state.bgId = 'indigo'
    state.cardSurface = 'light'
  } else {
    state.aspect = 'auto'
    state.bgId = 'obsidian'
    state.cardSurface = 'light'
    state.kicker = 'PRODUCT DESIGN'
    state.title = 'Keep complexity in the engine. Keep the interface effortless.'
    state.body = 'Instant startup, live visual feedback, and predictable output are what make tools worth bookmarking.'
  }
}

function resetDemo() {
  state.padding = 40
  state.radius = 22
  state.fontScale = 100
  state.showWatermark = true
  state.author = 'NEXTIFY Studio'
  state.source = 'nextifyos.com'
  state.dateText = 'Dec 12, 2026'
  state.socialAvatarData = ''
  applyTemplatePreset(state.template)
  toast('Reset to default sample', 'info')
}

async function renderStageCanvas(): Promise<HTMLCanvasElement> {
  if (!stageRef.value) throw new Error('Preview stage not ready')
  return html2canvas(stageRef.value, {
    scale: 2,
    useCORS: true,
    allowTaint: false,
    backgroundColor: null,
    logging: false,
  })
}

async function exportPng() {
  if (isExporting.value) return
  isExporting.value = true
  try {
    const canvas = await renderStageCanvas()
    const link = document.createElement('a')
    link.href = canvas.toDataURL('image/png')
    link.download = `nextify-card-${state.template}-${Date.now()}.png`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    toast('Exported 2× Retina PNG', 'success')
  } catch {
    toast('Export failed. Please try again.', 'error')
  } finally {
    isExporting.value = false
  }
}

async function copyImageToClipboard() {
  if (isCopying.value) return
  isCopying.value = true
  try {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
      toast('Clipboard image copy is not supported in this browser. Please export PNG instead.', 'info')
      return
    }
    const canvas = await renderStageCanvas()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('Canvas toBlob failed')
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    copiedSuccess.value = true
    toast('Copied to clipboard', 'success')
    setTimeout(() => {
      copiedSuccess.value = false
    }, 1800)
  } catch {
    toast('Clipboard access blocked. Please export PNG instead.', 'info')
  } finally {
    isCopying.value = false
  }
}
</script>

<template>
  <div class="cs-studio">
    <!-- Left: Wide Dot-Grid Artboard + Floating Dock -->
    <div class="cs-stage-col">
      <div class="cs-artboard">
        <div class="cs-artboard-inner">
          <div ref="stageRef" class="cs-export-stage" :style="stageStyle">
            <article
              class="cs-card"
              :class="[`surface-${state.cardSurface}`, `tpl-${state.template}`]"
              :style="cardStyle"
            >
              <!-- Quote -->
              <template v-if="state.template === 'quote'">
                <div class="cs-quote-top">
                  <span class="cs-kicker-pill">{{ state.kicker || 'NOTE' }}</span>
                  <span class="cs-quote-mark" aria-hidden="true">“</span>
                </div>
                <h2 class="cs-quote-title">{{ state.title }}</h2>
                <p v-if="state.body.trim()" class="cs-quote-body">{{ state.body }}</p>
                <div class="cs-quote-footer">
                  <div class="cs-author-block">
                    <span class="cs-author-dot"></span>
                    <div>
                      <strong>{{ state.author }}</strong>
                      <span>{{ state.source }}</span>
                    </div>
                  </div>
                  <span class="cs-date-stamp">{{ state.dateText }}</span>
                </div>
              </template>

              <!-- Social -->
              <template v-else-if="state.template === 'social'">
                <div class="cs-social-head">
                  <div class="cs-social-user">
                    <img v-if="state.socialAvatarData" :src="state.socialAvatarData" alt="Avatar" class="cs-avatar-img" />
                    <div v-else class="cs-avatar-monogram">{{ avatarInitial }}</div>
                    <div class="cs-social-identity">
                      <div class="cs-social-name-row">
                        <strong>{{ state.socialName }}</strong>
                        <BadgeCheck v-if="state.socialVerified" :size="15" class="cs-verified-icon" />
                      </div>
                      <span>{{ state.socialHandle }}</span>
                    </div>
                  </div>
                </div>
                <p class="cs-social-body">{{ state.body }}</p>
                <div class="cs-social-time">{{ state.socialTime }}</div>
                <div class="cs-social-metrics">
                  <span><MessageSquare :size="14" /> {{ state.socialReplies }}</span>
                  <span><Repeat2 :size="14" /> {{ state.socialReposts }}</span>
                  <span><Heart :size="14" /> {{ state.socialLikes }}</span>
                </div>
              </template>

              <!-- Cover -->
              <template v-else-if="state.template === 'cover'">
                <div class="cs-cover-inner">
                  <div class="cs-cover-top">
                    <span class="cs-cover-pill">{{ state.kicker || 'GUIDE' }}</span>
                    <span class="cs-cover-date">{{ state.dateText }}</span>
                  </div>
                  <div>
                    <div class="cs-cover-accent-line"></div>
                    <h2 class="cs-cover-title">{{ state.title }}</h2>
                    <p v-if="state.body.trim()" class="cs-cover-sub">{{ state.body }}</p>
                  </div>
                  <div class="cs-cover-bottom">
                    <span>{{ state.author }}</span>
                    <span class="cs-cover-source">{{ state.source }}</span>
                  </div>
                </div>
              </template>

              <!-- Dialogue -->
              <template v-else>
                <div class="cs-dlg-header">
                  <div class="cs-dlg-dots" aria-hidden="true">
                    <span></span><span></span><span></span>
                  </div>
                  <strong>{{ state.dialogueHeader }}</strong>
                </div>
                <div class="cs-dlg-list">
                  <div
                    v-for="msg in state.messages"
                    :key="msg.id"
                    class="cs-dlg-row"
                    :class="`side-${msg.role}`"
                  >
                    <span class="cs-dlg-sender">{{ msg.sender }}</span>
                    <div class="cs-dlg-bubble">{{ msg.text }}</div>
                  </div>
                </div>
              </template>
            </article>

            <div
              v-if="state.showWatermark"
              class="cs-stage-watermark"
              :class="{ 'is-light-bg': state.bgId === 'paper' || state.bgId === 'titanium' || state.bgId === 'white' }"
            >
              <Sparkles :size="11" />
              <span>nextifyos.com</span>
            </div>
          </div>
        </div>

        <!-- Floating Pill Action Dock -->
        <div class="cs-floating-dock">
          <button type="button" class="cs-dock-btn" :disabled="isCopying" @click="copyImageToClipboard">
            <Check v-if="copiedSuccess" :size="15" />
            <Copy v-else :size="15" />
            <span>{{ copiedSuccess ? 'Copied' : 'Copy' }}</span>
          </button>
          <button type="button" class="cs-dock-btn primary" :disabled="isExporting" @click="exportPng">
            <Download :size="15" />
            <span>{{ isExporting ? 'Exporting...' : 'Export PNG' }}</span>
          </button>
          <button type="button" class="cs-dock-icon" title="Reset sample" @click="resetDemo">
            <RotateCcw :size="15" />
          </button>
        </div>
      </div>
    </div>

    <!-- Right: Compact 340px Inspector -->
    <aside class="cs-inspector">
      <!-- 4-item Segmented Tab Strip -->
      <div class="cs-tpl-tabs" role="tablist" aria-label="Card templates">
        <button
          v-for="tpl in TEMPLATE_OPTIONS"
          :key="tpl.id"
          type="button"
          class="cs-tpl-tab"
          :class="{ active: state.template === tpl.id }"
          @click="applyTemplatePreset(tpl.id)"
        >{{ tpl.label }}</button>
      </div>

      <!-- Content Inputs -->
      <div class="cs-block">
        <template v-if="state.template === 'quote' || state.template === 'cover'">
          <div class="cs-row-2">
            <input v-model="state.kicker" type="text" placeholder="Kicker badge" maxlength="40" />
            <input v-model="state.dateText" type="text" placeholder="Date" maxlength="24" />
          </div>
          <textarea v-model="state.title" rows="3" placeholder="Headline or quote..." />
          <textarea v-model="state.body" rows="2" placeholder="Subtitle or supporting note..." />
          <div class="cs-row-2">
            <input v-model="state.author" type="text" placeholder="Author" maxlength="30" />
            <input v-model="state.source" type="text" placeholder="Source" maxlength="40" />
          </div>
        </template>

        <template v-else-if="state.template === 'social'">
          <div class="cs-row-2">
            <input v-model="state.socialName" type="text" placeholder="Display name" maxlength="30" />
            <input v-model="state.socialHandle" type="text" placeholder="@handle" maxlength="30" />
          </div>
          <div class="cs-inline-tools">
            <label class="cs-pill-action">
              <ImagePlus :size="14" />
              <span>{{ state.socialAvatarData ? 'Change Avatar' : 'Upload Avatar' }}</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" hidden @change="handleAvatarUpload" />
            </label>
            <button v-if="state.socialAvatarData" type="button" class="cs-pill-action" @click="state.socialAvatarData = ''">Clear</button>
            <label class="cs-check-pill">
              <input v-model="state.socialVerified" type="checkbox" />
              <span>Verified</span>
            </label>
          </div>
          <textarea v-model="state.body" rows="4" placeholder="Post text..." />
          <div class="cs-row-3">
            <input v-model="state.socialReplies" type="text" placeholder="Replies" />
            <input v-model="state.socialReposts" type="text" placeholder="Reposts" />
            <input v-model="state.socialLikes" type="text" placeholder="Likes" />
          </div>
          <input v-model="state.socialTime" type="text" placeholder="Timestamp label" />
        </template>

        <template v-else>
          <input v-model="state.dialogueHeader" type="text" placeholder="Window title" />
          <div class="cs-dlg-items">
            <div v-for="msg in state.messages" :key="msg.id" class="cs-dlg-item">
              <div class="cs-dlg-item-head">
                <input v-model="msg.sender" type="text" placeholder="Sender" />
                <button type="button" class="cs-mini-icon" title="Flip side" @click="toggleMessageSide(msg)">
                  <ArrowDownUp :size="13" />
                </button>
                <button type="button" class="cs-mini-icon danger" title="Remove" @click="removeDialogueMessage(msg.id)">
                  <Trash2 :size="13" />
                </button>
              </div>
              <textarea v-model="msg.text" rows="2" placeholder="Message text..." />
            </div>
          </div>
          <button type="button" class="cs-add-btn" @click="addDialogueMessage">
            <Plus :size="14" />
            <span>Add Message</span>
          </button>
        </template>
      </div>

      <!-- Appearance Block -->
      <div class="cs-block">
        <!-- 8 Circular Color Orbs (no text labels) -->
        <div class="cs-orbs-row">
          <button
            v-for="bg in BG_PRESETS"
            :key="bg.id"
            type="button"
            class="cs-orb"
            :class="{ active: state.bgId === bg.id }"
            :style="{ background: bg.swatch }"
            :title="bg.name"
            :aria-label="bg.name"
            @click="state.bgId = bg.id"
          ></button>
        </div>

        <!-- Aspect + Light/Dark Surface -->
        <div class="cs-aspect-theme-row">
          <div class="cs-aspect-pills">
            <button
              v-for="opt in ASPECT_OPTIONS"
              :key="opt.id"
              type="button"
              class="cs-chip"
              :class="{ active: state.aspect === opt.id }"
              @click="state.aspect = opt.id"
            >{{ opt.label }}</button>
          </div>

          <div class="cs-surface-toggle" role="group" aria-label="Card surface theme">
            <button
              type="button"
              class="cs-icon-seg"
              :class="{ active: state.cardSurface === 'light' }"
              title="Light surface"
              @click="state.cardSurface = 'light'"
            >
              <Sun :size="14" />
            </button>
            <button
              type="button"
              class="cs-icon-seg"
              :class="{ active: state.cardSurface === 'dark' }"
              title="Dark surface"
              @click="state.cardSurface = 'dark'"
            >
              <Moon :size="14" />
            </button>
          </div>
        </div>

        <!-- Compact Sliders -->
        <div class="cs-sliders">
          <label class="cs-slider-row">
            <span>Padding</span>
            <input v-model.number="state.padding" type="range" min="16" max="72" step="2" />
            <em>{{ state.padding }}</em>
          </label>
          <label class="cs-slider-row">
            <span>Radius</span>
            <input v-model.number="state.radius" type="range" min="8" max="36" step="2" />
            <em>{{ state.radius }}</em>
          </label>
          <label class="cs-slider-row">
            <span>Scale</span>
            <input v-model.number="state.fontScale" type="range" min="85" max="115" step="5" />
            <em>{{ state.fontScale }}%</em>
          </label>
        </div>

        <label class="cs-toggle-row">
          <span>Watermark</span>
          <input v-model="state.showWatermark" type="checkbox" />
        </label>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.cs-studio {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) 340px;
  gap: 1.25rem;
  align-items: start;
}

.cs-stage-col {
  position: sticky;
  top: 84px;
}

.cs-artboard {
  position: relative;
  min-height: 440px;
  padding: 1.75rem 1.5rem 4.25rem;
  border-radius: 20px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background-color: #f1f5f9;
  background-image: radial-gradient(#cbd5e1 1px, transparent 1px);
  background-size: 16px 16px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.cs-artboard-inner {
  width: 100%;
  max-width: 580px;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 24px 56px rgba(15, 23, 42, 0.14);
}

.cs-export-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  box-sizing: border-box;
  transition: padding 0.15s ease;
}

.cs-floating-dock {
  position: absolute;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  padding: 0.35rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.12);
}

.cs-dock-btn,
.cs-dock-icon {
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
  transition: background-color 0.15s ease, color 0.15s ease;
}

.cs-dock-btn {
  padding: 0 0.95rem;
}

.cs-dock-btn:hover,
.cs-dock-icon:hover {
  background: #f1f5f9;
  color: #0f172a;
}

.cs-dock-btn.primary {
  background: #0b1120;
  color: #ffffff;
}

.cs-dock-btn.primary:hover:not(:disabled) {
  background: #1d4ed8;
}

.cs-dock-icon {
  width: 34px;
  padding: 0;
}

/* Card Templates */
.cs-card {
  width: 100%;
  padding: 1.75rem;
  box-sizing: border-box;
  transition: border-radius 0.15s ease;
}

.cs-card.surface-light {
  background: #ffffff;
  color: #0f172a;
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 22px 48px rgba(15, 23, 42, 0.18);
}

.cs-card.surface-dark {
  background: #111827;
  color: #f8fafc;
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 24px 52px rgba(2, 6, 23, 0.45);
}

.cs-quote-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.8rem;
}

.cs-kicker-pill {
  padding: 0.22rem 0.62rem;
  border-radius: 999px;
  font-size: 0.7em;
  font-weight: 700;
  letter-spacing: 0.08em;
  background: rgba(59, 130, 246, 0.12);
  color: #2563eb;
}

.surface-dark .cs-kicker-pill {
  background: rgba(59, 130, 246, 0.22);
  color: #93c5fd;
}

.cs-quote-mark {
  font-family: Georgia, serif;
  font-size: 2.5em;
  line-height: 0.7;
  color: #3b82f6;
  opacity: 0.65;
}

.cs-quote-title {
  margin: 0 0 0.75rem;
  font-size: 1.42em;
  font-weight: 800;
  line-height: 1.38;
  letter-spacing: -0.02em;
  white-space: pre-wrap;
}

.cs-quote-body {
  margin: 0 0 1.3rem;
  font-size: 0.94em;
  line-height: 1.68;
  opacity: 0.76;
  white-space: pre-wrap;
}

.cs-quote-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-top: 0.9rem;
  border-top: 1px solid rgba(148, 163, 184, 0.22);
}

.cs-author-block {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.cs-author-dot {
  width: 9px;
  height: 9px;
  border-radius: 999px;
  background: #3b82f6;
}

.cs-author-block strong {
  display: block;
  font-size: 0.86em;
  font-weight: 700;
}

.cs-author-block span {
  display: block;
  font-size: 0.72em;
  opacity: 0.62;
}

.cs-date-stamp {
  font-size: 0.74em;
  font-variant-numeric: tabular-nums;
  opacity: 0.58;
}

.cs-social-head {
  margin-bottom: 0.9rem;
}

.cs-social-user {
  display: flex;
  align-items: center;
  gap: 0.72rem;
}

.cs-avatar-img,
.cs-avatar-monogram {
  width: 42px;
  height: 42px;
  border-radius: 999px;
  object-fit: cover;
  flex-shrink: 0;
}

.cs-avatar-monogram {
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #0b1120, #2563eb);
  color: #ffffff;
  font-weight: 800;
}

.cs-social-name-row {
  display: flex;
  align-items: center;
  gap: 0.28rem;
}

.cs-social-identity strong {
  font-size: 0.95em;
  font-weight: 700;
}

.cs-social-identity span {
  display: block;
  font-size: 0.76em;
  opacity: 0.6;
}

.cs-verified-icon {
  color: #3b82f6;
}

.cs-social-body {
  margin: 0 0 0.9rem;
  font-size: 1.02em;
  line-height: 1.65;
  white-space: pre-wrap;
}

.cs-social-time {
  font-size: 0.76em;
  opacity: 0.56;
  margin-bottom: 0.75rem;
  font-variant-numeric: tabular-nums;
}

.cs-social-metrics {
  display: flex;
  gap: 1.25rem;
  padding-top: 0.75rem;
  border-top: 1px solid rgba(148, 163, 184, 0.22);
  font-size: 0.8em;
  font-variant-numeric: tabular-nums;
  opacity: 0.74;
}

.cs-social-metrics span {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.cs-cover-inner {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 300px;
  gap: 1.15rem;
}

.cs-cover-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.cs-cover-pill {
  padding: 0.22rem 0.6rem;
  border-radius: 8px;
  font-size: 0.7em;
  font-weight: 700;
  letter-spacing: 0.08em;
  background: rgba(59, 130, 246, 0.16);
  color: #3b82f6;
}

.surface-dark .cs-cover-pill {
  color: #93c5fd;
}

.cs-cover-date {
  font-size: 0.75em;
  opacity: 0.6;
  font-variant-numeric: tabular-nums;
}

.cs-cover-accent-line {
  width: 40px;
  height: 4px;
  border-radius: 999px;
  background: #3b82f6;
  margin-bottom: 0.85rem;
}

.cs-cover-title {
  margin: 0 0 0.7rem;
  font-size: 1.5em;
  font-weight: 800;
  line-height: 1.32;
}

.cs-cover-sub {
  margin: 0;
  font-size: 0.9em;
  line-height: 1.62;
  opacity: 0.74;
}

.cs-cover-bottom {
  display: flex;
  justify-content: space-between;
  padding-top: 0.85rem;
  border-top: 1px solid rgba(148, 163, 184, 0.22);
  font-size: 0.8em;
  font-weight: 600;
}

.cs-cover-source {
  opacity: 0.62;
  font-weight: 500;
}

.cs-dlg-header {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding-bottom: 0.8rem;
  margin-bottom: 0.9rem;
  border-bottom: 1px solid rgba(148, 163, 184, 0.22);
}

.cs-dlg-header strong {
  font-size: 0.88em;
}

.cs-dlg-dots {
  display: flex;
  gap: 5px;
}

.cs-dlg-dots span {
  width: 9px;
  height: 9px;
  border-radius: 999px;
}

.cs-dlg-dots span:first-child { background: #ef4444; }
.cs-dlg-dots span:nth-child(2) { background: #f59e0b; }
.cs-dlg-dots span:nth-child(3) { background: #10b981; }

.cs-dlg-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.cs-dlg-row {
  display: flex;
  flex-direction: column;
  max-width: 85%;
}

.cs-dlg-row.side-left {
  align-self: flex-start;
  align-items: flex-start;
}

.cs-dlg-row.side-right {
  align-self: flex-end;
  align-items: flex-end;
}

.cs-dlg-sender {
  font-size: 0.68em;
  opacity: 0.58;
  margin-bottom: 0.2rem;
}

.cs-dlg-bubble {
  padding: 0.6rem 0.85rem;
  border-radius: 13px;
  font-size: 0.86em;
  line-height: 1.5;
  white-space: pre-wrap;
}

.side-left .cs-dlg-bubble {
  background: #f1f5f9;
  color: #0f172a;
}

.surface-dark .side-left .cs-dlg-bubble {
  background: #1e293b;
  color: #f8fafc;
}

.side-right .cs-dlg-bubble {
  background: #2563eb;
  color: #ffffff;
}

.cs-stage-watermark {
  position: absolute;
  right: 16px;
  bottom: 12px;
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  font-size: 0.7rem;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.68);
}

.cs-stage-watermark.is-light-bg {
  color: rgba(15, 23, 42, 0.52);
}

/* Right Compact Inspector */
.cs-inspector {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.cs-tpl-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.3rem;
  padding: 0.3rem;
  border-radius: 13px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
}

.cs-tpl-tab {
  height: 34px;
  border-radius: 9px;
  border: 0;
  background: transparent;
  color: #64748b;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
}

.cs-tpl-tab.active {
  background: #0b1120;
  color: #ffffff;
}

.cs-block {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  padding: 0.95rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.cs-block input[type="text"],
.cs-block textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 10px;
  padding: 0.5rem 0.7rem;
  font: inherit;
  font-size: 0.84rem;
  color: #0f172a;
  background: #f8fafc;
}

.cs-block input[type="text"]:focus,
.cs-block textarea:focus {
  outline: none;
  border-color: #3b82f6;
  background: #ffffff;
}

.cs-row-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}

.cs-row-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
}

.cs-inline-tools {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.cs-pill-action,
.cs-check-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  height: 30px;
  padding: 0 0.65rem;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #334155;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
}

.cs-check-pill {
  margin-left: auto;
}

.cs-dlg-items {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.cs-dlg-item {
  padding: 0.5rem;
  border-radius: 10px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.08);
  display: flex;
  flex-direction: column;
  gap: 0.38rem;
}

.cs-dlg-item-head {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.cs-dlg-item-head input {
  flex: 1;
  min-width: 0;
  padding: 0.28rem 0.5rem;
  font-size: 0.78rem;
  background: #ffffff;
}

.cs-mini-icon {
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

.cs-mini-icon.danger:hover {
  color: #dc2626;
}

.cs-add-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  height: 34px;
  border-radius: 9px;
  border: 1px dashed rgba(15, 23, 42, 0.18);
  background: #f8fafc;
  color: #334155;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

/* 8 Circular Orbs in 1 Row */
.cs-orbs-row {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 0.4rem;
}

.cs-orb {
  width: 28px;
  height: 28px;
  border-radius: 999px;
  border: 2px solid rgba(15, 23, 42, 0.12);
  cursor: pointer;
  justify-self: center;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.cs-orb:hover {
  transform: scale(1.08);
}

.cs-orb.active {
  border-color: #ffffff;
  box-shadow: 0 0 0 2px #2563eb;
}

.cs-aspect-theme-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.cs-aspect-pills {
  display: flex;
  gap: 0.3rem;
}

.cs-chip {
  height: 28px;
  padding: 0 0.55rem;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #475569;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}

.cs-chip.active {
  background: #0b1120;
  border-color: #0b1120;
  color: #ffffff;
}

.cs-surface-toggle {
  display: inline-flex;
  padding: 2px;
  border-radius: 9px;
  background: #f1f5f9;
}

.cs-icon-seg {
  width: 28px;
  height: 26px;
  border-radius: 7px;
  border: 0;
  background: transparent;
  color: #64748b;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.cs-icon-seg.active {
  background: #ffffff;
  color: #0f172a;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08);
}

.cs-sliders {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.cs-slider-row {
  display: grid;
  grid-template-columns: 36px 1fr 34px;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.76rem;
  color: #64748b;
}

.cs-slider-row input[type="range"] {
  width: 100%;
  accent-color: #2563eb;
}

.cs-slider-row em {
  font-style: normal;
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: #334155;
}

.cs-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 0.45rem;
  border-top: 1px solid rgba(15, 23, 42, 0.06);
  font-size: 0.78rem;
  color: #475569;
  font-weight: 600;
}

@media (max-width: 960px) {
  .cs-studio {
    grid-template-columns: 1fr;
  }

  .cs-stage-col {
    position: static;
  }
}
</style>
