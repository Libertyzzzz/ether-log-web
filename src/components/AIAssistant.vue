<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, nextTick } from 'vue'
import type { ComponentPublicInstance } from 'vue'
import { useRouter } from 'vue-router'
import { Bot, Sparkles, X, Check, RefreshCw, Send, MessageSquarePlus, History, Trash2, Lock } from 'lucide-vue-next'
import { useAIAssistant } from '../composables/useAIAssistantGlobal'
import type { AIQuickAction } from '../composables/useAIAssistantGlobal'
import type { AIChatMessage } from '../types/blog'
import { isLoggedIn } from '../composables/useAuth'
import { toast } from '../utils/toast'
import { formatTime } from '../utils/format'

const router = useRouter()

const {
  isOpen,
  messages,
  isLoading,
  currentStyle,
  styles,
  userInput,
  chatContainerRef,
  quickActions,
  context,
  contextLabel,
  open,
  close,
  clearChat,
  sendQuickAction,
  sendFreeChat,
  conversations,
  activeConversationId,
  activeConversation,
  myQuota,
  startNewConversation,
  switchConversation,
  refreshConversations,
  renameConversation,
  deleteConversation,
} = useAIAssistant()
const showSessionPanel = ref(false)

const quotaBadgeText = computed(() => {
  const q = myQuota.value
  if (!q) return ''
  if (!q.globalEnabled) return 'AI paused'
  if (q.disabled) return 'Disabled'
  if (q.unlimited) return 'Unlimited'
  if (q.exhausted) return 'Quota used'
  return `${Math.max(0, 100 - (q.usagePercent || 0))}% left`
})

const quotaBadgeTone = computed(() => {
  const q = myQuota.value
  if (!q) return ''
  if (!q.globalEnabled || q.disabled || q.exhausted) return 'is-danger'
  if (q.unlimited) return 'is-unlimited'
  if ((q.usagePercent || 0) >= 80) return 'is-warn'
  return ''
})

const quotaBadgeTooltip = computed(() => {
  const q = myQuota.value
  if (!q) return ''
  if (!q.globalEnabled) return 'AI service is temporarily paused by administrator'
  if (q.disabled) return 'Your AI quota is currently disabled'
  if (q.unlimited) return `Monthly quota: Unlimited (used ${q.usedTokens.toLocaleString()} tokens)`
  return `Monthly quota: ${q.usedTokens.toLocaleString()} / ${q.quotaTokens.toLocaleString()} tokens used`
})

const copiedId = ref<string | null>(null)
const editingId = ref<string | null>(null)
const editingTitle = ref<string>('')
const chatViewportHeight = ref(0)
let chatResizeObserver: ResizeObserver | null = null

function updateChatViewportHeight(el: HTMLElement | null) {
  chatViewportHeight.value = el ? el.clientHeight : 0
}

function setChatContainerRef(el: Element | ComponentPublicInstance | null) {
  const htmlEl = el as HTMLElement | null
  if (chatResizeObserver) {
    chatResizeObserver.disconnect()
    chatResizeObserver = null
  }
  chatContainerRef.value = htmlEl
  updateChatViewportHeight(htmlEl)
  if (htmlEl && typeof ResizeObserver !== 'undefined') {
    chatResizeObserver = new ResizeObserver(() => {
      updateChatViewportHeight(htmlEl)
    })
    chatResizeObserver.observe(htmlEl)
  }
}

const chatScrollStyle = computed<Record<string, string> | undefined>(() => {
  if (chatViewportHeight.value <= 0) return undefined
  return { '--ai-turn-min-height': `${Math.max(240, chatViewportHeight.value - 28)}px` }
})

const hasConversationTurns = computed(() =>
  isLoading.value ||
  messages.value.some((m) => m.role === 'user' || (!m.id.startsWith('welcome-') && !m.id.startsWith('ctx-'))),
)

const welcomeMessages = computed(() =>
  messages.value.filter((m) => m.id.startsWith('welcome-') || m.id.startsWith('ctx-')),
)

interface ChatTurn {
  id: string
  userMsg: AIChatMessage | null
  assistantMsgs: AIChatMessage[]
  isThinking: boolean
}

const chatTurns = computed<ChatTurn[]>(() => {
  const turns: ChatTurn[] = []
  const visibleMessages = messages.value.filter((m) => !m.id.startsWith('welcome-'))
  for (const msg of visibleMessages) {
    if (msg.role === 'user') {
      turns.push({ id: msg.id, userMsg: msg, assistantMsgs: [], isThinking: false })
    } else {
      const current = turns[turns.length - 1]
      if (current) {
        current.assistantMsgs.push(msg)
      } else {
        turns.push({ id: msg.id, userMsg: null, assistantMsgs: [msg], isThinking: false })
      }
    }
  }
  if (isLoading.value) {
    const last = turns[turns.length - 1]
    if (last && last.assistantMsgs.length === 0) {
      last.isThinking = true
    } else {
      turns.push({ id: 'thinking-turn', userMsg: null, assistantMsgs: [], isThinking: true })
    }
  }
  return turns
})

function triggerLogin() {
  window.dispatchEvent(
    new CustomEvent('auth:need-login', {
      detail: { message: 'Please sign in to use the AI Assistant, or reach out via the Guestbook.' },
    }),
  )
}

function goToContactBlogger() {
  close()
  router.push('/guestbook')
}

function onQuickAction(action: AIQuickAction) {
  if (!isLoggedIn.value) {
    triggerLogin()
    return
  }
  void sendQuickAction(action.key, action.hint)
}

function onSendChat() {
  if (!isLoggedIn.value) {
    triggerLogin()
    return
  }
  if (!userInput.value.trim() || isLoading.value) return
  void sendFreeChat(userInput.value)
}

async function onToggleSessionPanel() {
  showSessionPanel.value = !showSessionPanel.value
  if (showSessionPanel.value) {
    nextTick(() => {
      chatContainerRef.value?.scrollTo({ top: 0, behavior: 'smooth' })
    })
    if (conversations.value.length === 0) {
      await refreshConversations()
    }
  }
}

function onCreateConversation() {
  startNewConversation()
  showSessionPanel.value = false
  toast('Started a new chat. It saves automatically after your first message.', 'info')
}

async function onSwitchConversation(conversationId: string) {
  await switchConversation(conversationId)
  showSessionPanel.value = false
}

function startEdit(item: any) {
  editingId.value = item.id
  editingTitle.value = item.title || ''
  nextTick(() => {
    const el = document.querySelector('.ai-session-edit-input') as HTMLInputElement | null
    el?.focus()
    el?.select()
  })
}

function cancelEdit() {
  editingId.value = null
  editingTitle.value = ''
}

async function finishEdit(item: any) {
  const newTitle = editingTitle.value.trim()
  if (!newTitle || newTitle === (item.title || '')) {
    cancelEdit()
    return
  }
  try {
    await renameConversation(item.id, newTitle)
    toast('Conversation renamed', 'success')
  } catch (e) {
    toast('Rename failed', 'error')
  } finally {
    cancelEdit()
  }
}

async function confirmDelete(item: any) {
  const ok = window.confirm('Delete this conversation? This action cannot be undone.')
  if (!ok) return
  try {
    await deleteConversation(item.id)
    toast('Conversation deleted', 'success')
  } catch (e) {
    toast('Delete failed', 'error')
  }
}

async function copyContent(text: string, id: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
    } else {
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    copiedId.value = id
    toast('Copied', 'success')
    setTimeout(() => {
      copiedId.value = null
    }, 1500)
  } catch {
    toast('Copy failed', 'error')
  }
}

function applyCandidate(text: string) {
  void navigator.clipboard?.writeText(text)
  toast('Copied to clipboard', 'success')
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    onSendChat()
  }
}

function onGlobalKey(e: KeyboardEvent) {
  // Ctrl + J 快捷打开/关闭
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
    e.preventDefault()
    isOpen.value ? close() : open()
  }
  // Esc 关闭
  if (e.key === 'Escape' && isOpen.value) {
    close()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKey)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKey)
  if (chatResizeObserver) {
    chatResizeObserver.disconnect()
    chatResizeObserver = null
  }
})

const summary = computed(() => {
  const chars = (context.value.content || '').length
  if (chars > 0) return `${chars.toLocaleString()} chars`
  if (context.value.title) return context.value.title
  return contextLabel.value
})

const contextIntro = computed(() => {
  const subtitle = context.value.subtitle?.trim()
  if (subtitle) return subtitle
  const map: Record<string, string> = {
    home: 'Explore recent engineering notes, tools, and research across the site.',
    'post-list': 'Filter, discover, and browse notes by topic in the archive.',
    'post-detail': 'Summarize this article, ask technical questions, or check key points.',
    publish: 'Generate titles, summaries, outlines, and editorial suggestions.',
    dashboard: 'Turn console metrics into clear trends, action items, and updates.',
    'quant-lab': 'Interpret market indices, timing signals, and anomaly shifts.',
    'media-hub': 'Draft alt descriptions, tags, naming rules, and asset cleanup tips.',
    'sensitive-word': 'Inspect rule matches, reduce false positives, and refine phrasing.',
    trip: 'Refine day-by-day routes, neighborhood food spots, and packing tips.',
    guestbook: 'Draft thoughtful guestbook replies and discussion notes.',
  }
  return map[context.value.key] || 'Ask questions grounded in the current page context.'
})
</script>

<template>
  <!-- 悬浮入口已移除：AI 助手仅通过页面内按钮（Hero/TOC/sidebar）或 Ctrl+J 打开 -->

  <!-- 右侧抽屉面板（非阻塞浮层，无遮罩） -->
  <transition name="ai-slide">
    <aside
      v-if="isOpen"
      class="ai-drawer"
    >
      <!-- 顶部标题栏 -->
      <header class="ai-header">
        <div class="ai-header-left">
          <span class="ai-badge">
            <Sparkles :size="12" />
            <span>AI Assistant</span>
          </span>
          <span class="ai-subtitle">{{ contextLabel }}</span>
        </div>
        <div class="ai-header-right">
          <button class="ai-icon-btn" @click="onToggleSessionPanel" title="Chat History">
            <History :size="14" />
          </button>
          <button class="ai-icon-btn ai-header-action" @click="clearChat" title="New Conversation">
            <RefreshCw :size="14" />
          </button>
          <button class="ai-icon-btn" @click="close" title="Close (Esc)">
            <X :size="14" />
          </button>
        </div>
      </header>

      <!-- 可滚动内容区：推荐标签 + 对话内容一起滚动 -->
      <div :ref="setChatContainerRef" class="ai-chat-scroll" :style="chatScrollStyle">
        <section v-if="showSessionPanel" class="ai-session-panel">
          <div class="ai-session-head">
            <div class="ai-session-title-wrap">
              <History :size="14" />
              <span>History</span>
            </div>
            <button class="ai-session-new" @click="onCreateConversation">
              <MessageSquarePlus :size="14" />
              New
            </button>
          </div>
          <div class="ai-session-list">
            <template v-if="conversations.length > 0">
              <div v-for="item in conversations" :key="item.id" class="ai-session-item" :class="{ active: activeConversationId === item.id }">
                <div class="ai-session-left" @click="onSwitchConversation(item.id)">
                  <template v-if="editingId === item.id">
                    <input class="ai-session-edit-input" v-model="editingTitle" @blur="finishEdit(item)" @keyup.enter="finishEdit(item)" @keyup.esc="cancelEdit" />
                  </template>
                  <template v-else>
                    <div class="ai-session-title" @dblclick.stop="startEdit(item)">{{ item.title || 'New Chat' }}</div>
                  </template>
                </div>
                <div class="ai-session-right">
                    <div class="ai-session-meta">{{ formatTime(item.updatedAt) }}</div>
                    <button class="ai-session-delete" @click.stop="confirmDelete(item)" title="Delete">
                      <Trash2 :size="14" />
                    </button>
                </div>
              </div>
            </template>
            <div v-else class="ai-session-empty">
              No saved conversations yet.
            </div>
          </div>
        </section>

        <!-- 当前页任务面板（空态显示，开聊后自动收起） -->
        <section v-if="!hasConversationTurns" class="ai-task-panel">
          <div class="ai-task-head">
            <div>
              <p class="ai-task-eyebrow">Current Context</p>
              <h2>{{ contextLabel }}</h2>
            </div>
            <span class="ai-context-pill">{{ summary }}</span>
          </div>
          <p class="ai-task-intro">{{ contextIntro }}</p>
          <div class="ai-actions">
            <button
              v-for="a in quickActions"
              :key="a.label"
              class="ai-action-btn"
              :class="{ disabled: isLoading }"
              :disabled="isLoading"
              @click="onQuickAction(a)"
              :title="a.hint"
            >
              <span class="ai-action-icon">{{ a.icon }}</span>
              <span class="ai-action-copy">
                <span class="ai-action-label">{{ a.label }}</span>
                <span class="ai-action-hint">{{ a.hint }}</span>
              </span>
            </button>
          </div>
        </section>

        <!-- 风格切换 -->
        <div class="ai-style-row">
          <span class="ai-style-label">Tone</span>
          <div class="ai-style-chips">
            <button
              v-for="s in styles"
              :key="s.key"
              class="ai-style-chip"
              :class="{ active: currentStyle === s.key }"
              @click="currentStyle = s.key"
            >
              <span class="ai-style-emoji">{{ s.emoji }}</span>
              <span class="ai-style-text">{{ s.label }}</span>
            </button>
          </div>
        </div>

        <!-- 对话消息 -->
        <div class="ai-chat-messages">
          <template v-if="!hasConversationTurns">
            <div
              v-for="msg in welcomeMessages"
              :key="msg.id"
              class="ai-bubble-wrap ai-assistant-wrap"
            >
              <div class="ai-bubble ai-assistant-bubble">
                <div class="ai-assistant-avatar">
                  <Bot :size="14" />
                </div>
                <div class="ai-assistant-content">
                  <pre class="ai-assistant-text">{{ msg.content }}</pre>

                  <!-- 候选结果列表 -->
                  <div v-if="msg.candidates && msg.candidates.length > 0" class="ai-candidates">
                    <div
                      v-for="(c, idx) in msg.candidates"
                      :key="idx"
                      class="ai-candidate-item"
                    >
                      <span class="ai-candidate-text">{{ c }}</span>
                      <button
                        class="ai-candidate-apply"
                        @click="applyCandidate(c)"
                      >
                        <Check :size="12" />
                        Copy
                      </button>
                    </div>
                  </div>

                  <!-- 操作按钮 -->
                  <div class="ai-bubble-actions">
                    <button class="ai-bubble-btn" @click="copyContent(msg.content, msg.id)">
                      <template v-if="copiedId === msg.id">
                        <Check :size="12" />
                        Copied
                      </template>
                      <template v-else>
                        <span style="font-size:12px;">📋</span>
                        Copy
                      </template>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </template>

          <template v-else>
            <div
              v-for="(turn, idx) in chatTurns"
              :key="turn.id"
              class="ai-turn"
              :class="{ 'is-latest': idx === chatTurns.length - 1 }"
            >
              <!-- 用户消息 -->
              <div v-if="turn.userMsg" class="ai-bubble-wrap ai-user-wrap">
                <div class="ai-bubble ai-user-bubble">
                  <span>{{ turn.userMsg.content }}</span>
                </div>
              </div>

              <!-- AI 消息 -->
              <div
                v-for="msg in turn.assistantMsgs"
                :key="msg.id"
                class="ai-bubble-wrap ai-assistant-wrap"
              >
                <div class="ai-bubble ai-assistant-bubble">
                  <div class="ai-assistant-avatar">
                    <Bot :size="14" />
                  </div>
                  <div class="ai-assistant-content">
                    <pre class="ai-assistant-text">{{ msg.content }}</pre>

                    <!-- 候选结果列表 -->
                    <div v-if="msg.candidates && msg.candidates.length > 0" class="ai-candidates">
                      <div
                        v-for="(c, cIdx) in msg.candidates"
                        :key="cIdx"
                        class="ai-candidate-item"
                      >
                        <span class="ai-candidate-text">{{ c }}</span>
                        <button
                          class="ai-candidate-apply"
                          @click="applyCandidate(c)"
                        >
                          <Check :size="12" />
                          Copy
                        </button>
                      </div>
                    </div>

                    <!-- 操作按钮 -->
                    <div class="ai-bubble-actions">
                      <button class="ai-bubble-btn" @click="copyContent(msg.content, msg.id)">
                        <template v-if="copiedId === msg.id">
                          <Check :size="12" />
                          Copied
                        </template>
                        <template v-else>
                          <span style="font-size:12px;">📋</span>
                          Copy
                        </template>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 加载指示 -->
              <div v-if="turn.isThinking" class="ai-bubble-wrap ai-assistant-wrap">
                <div class="ai-bubble ai-assistant-bubble is-thinking">
                  <div class="ai-assistant-avatar">
                    <Bot :size="14" />
                  </div>
                  <div class="ai-thinking">
                    <span></span>
                    <span></span>
                    <span></span>
                    <em>Thinking…</em>
                  </div>
                </div>
              </div>
            </div>
          </template>
        </div>
      </div>

      <!-- 当前会话归属提示（仅登录态显示，贴靠打字框上方） -->
      <div v-if="isLoggedIn" class="ai-session-status-bar">
        <div class="ai-session-status-left">
          <span class="ai-session-dot" :class="{ active: Boolean(activeConversationId) }"></span>
          <span class="ai-session-status-text">
            <template v-if="activeConversationId">
              Active: <strong>{{ activeConversation?.title || 'Saved Chat' }}</strong>
            </template>
            <template v-else>
              New draft · Saves automatically on first message
            </template>
          </span>
        </div>
        <div class="ai-session-status-right">
          <span
            v-if="myQuota"
            class="ai-quota-pill"
            :class="quotaBadgeTone"
            :title="quotaBadgeTooltip"
          >
            {{ quotaBadgeText }}
          </span>
          <button
            v-if="activeConversationId"
            type="button"
            class="ai-session-status-btn"
            @click="onCreateConversation"
          >
            New Chat
          </button>
          <button
            v-else-if="conversations.length > 0"
            type="button"
            class="ai-session-status-btn"
            @click="onToggleSessionPanel"
          >
            History ({{ conversations.length }})
          </button>
        </div>
      </div>

      <!-- 输入栏 -->
      <footer class="ai-input-area">
        <template v-if="isLoggedIn">
          <textarea
            v-model="userInput"
            class="ai-input"
            placeholder="Ask AI anything… (Enter to send / Shift+Enter for new line)"
            rows="2"
            :disabled="isLoading"
            @keydown="handleKeydown"
          ></textarea>
          <button
            class="ai-send-btn"
            :class="{ active: userInput.trim().length > 0 }"
            :disabled="isLoading || !userInput.trim()"
            @click="onSendChat"
          >
            <Send :size="16" />
          </button>
        </template>
        <div v-else class="ai-auth-bar">
          <div class="ai-auth-bar-left">
            <span class="ai-auth-bar-icon">
              <Lock :size="14" />
            </span>
            <div class="ai-auth-bar-copy">
              <span class="ai-auth-bar-title">Sign in to use AI Assistant</span>
              <button type="button" class="ai-auth-bar-link" @click="goToContactBlogger">
                No account? <span>Contact via Guestbook</span>
              </button>
            </div>
          </div>
          <button type="button" class="ai-auth-bar-cta" @click="triggerLogin">
            Sign In
          </button>
        </div>
      </footer>
    </aside>
  </transition>
</template>

<style scoped>
/* ── 全局悬浮入口（默认圆形，hover 展开胶囊） ── */
.ai-fab {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 9998;

  /* 默认紧凑圆形 */
  width: 52px;
  height: 52px;
  padding: 0;

  display: flex;
  align-items: center;
  justify-content: center;

  background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%);
  color: #ffffff;
  border: 2px solid rgba(255, 255, 255, 0.85);
  border-radius: 50%;
  cursor: pointer;

  box-shadow:
    0 8px 24px rgba(99, 102, 241, 0.4),
    0 2px 6px rgba(0, 0, 0, 0.08);

  transition:
    width 0.35s cubic-bezier(0.16, 1, 0.3, 1),
    height 0.35s cubic-bezier(0.16, 1, 0.3, 1),
    border-radius 0.35s cubic-bezier(0.16, 1, 0.3, 1),
    box-shadow 0.3s ease,
    transform 0.2s ease;

  overflow: hidden;
  animation: aiFabEntrance 0.6s cubic-bezier(0.16, 1, 0.3, 1) 0.2s both;
}

/* 进入页面的"跳一下"动画，锁定视觉 */
@keyframes aiFabEntrance {
  0%   { transform: scale(0.5) translateY(40px); opacity: 0; }
  50%  { transform: scale(1.15) translateY(-4px); opacity: 1; }
  75%  { transform: scale(0.95) translateY(2px); }
  100% { transform: scale(1) translateY(0); opacity: 1; }
}

/* 呼吸光晕 - 持续吸引注意 */
.ai-fab-halo {
  position: absolute;
  inset: -8px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(139, 92, 246, 0.45) 0%, rgba(139, 92, 246, 0) 70%);
  pointer-events: none;
  animation: aiHaloBreathe 3s ease-in-out infinite;
  z-index: -1;
}

@keyframes aiHaloBreathe {
  0%, 100% { transform: scale(1); opacity: 0.55; }
  50%      { transform: scale(1.25); opacity: 0.9; }
}

/* 图标区 */
.ai-fab-icon {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: #ffffff;
}

/* 图标上的微脉冲点 */
.ai-fab-pulse {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #4ade80;
  border: 2px solid #ffffff;
  animation: aiPulseDot 1.8s ease-in-out infinite;
}

@keyframes aiPulseDot {
  0%, 100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(74, 222, 128, 0.6); }
  50%      { transform: scale(1.2); box-shadow: 0 0 0 6px rgba(74, 222, 128, 0); }
}

/* 文字区 - 默认折叠隐藏 */
.ai-fab-text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 1px;
  padding-left: 8px;
  white-space: nowrap;
  opacity: 0;
  max-width: 0;
  transform: translateX(-8px);
  transition:
    opacity 0.25s ease 0.08s,
    max-width 0.35s cubic-bezier(0.16, 1, 0.3, 1),
    transform 0.35s cubic-bezier(0.16, 1, 0.3, 1);
}

.ai-fab-label {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.3px;
  line-height: 1;
}

.ai-fab-hint {
  font-size: 10px;
  opacity: 0.8;
  font-weight: 500;
  letter-spacing: 0.3px;
  line-height: 1;
}

/* ── 展开状态（hover） ── */
.ai-fab:hover,
.ai-fab.is-expanded {
  width: auto;
  height: auto;
  padding: 12px 18px 12px 14px;
  border-radius: 999px;
  transform: translateY(-2px);

  box-shadow:
    0 14px 36px rgba(99, 102, 241, 0.5),
    0 4px 12px rgba(0, 0, 0, 0.12),
    0 0 0 4px rgba(139, 92, 246, 0.15);
}

.ai-fab:hover .ai-fab-text,
.ai-fab.is-expanded .ai-fab-text {
  opacity: 1;
  max-width: 200px;
  transform: translateX(0);
}

.ai-fab:hover .ai-fab-halo,
.ai-fab.is-expanded .ai-fab-halo {
  inset: -6px;
  animation: none;
  opacity: 0.5;
  transform: scale(1.1);
}

/* 暗色模式 */
.ai-fab.is-dark {
  background: linear-gradient(135deg, #818cf8 0%, #a78bfa 100%);
  border-color: rgba(15, 23, 42, 0.5);
  box-shadow:
    0 8px 24px rgba(129, 140, 248, 0.5),
    0 2px 6px rgba(0, 0, 0, 0.25);
}

.ai-fab.is-dark:hover {
  box-shadow:
    0 14px 36px rgba(129, 140, 248, 0.6),
    0 4px 12px rgba(0, 0, 0, 0.25),
    0 0 0 4px rgba(129, 140, 248, 0.2);
}

/* 眨眼 emoji 动画 */
.ai-fab-wink {
  position: absolute;
  top: -18px;
  right: 4px;
  font-size: 20px;
  animation: aiWinkFloat 0.8s ease-out;
}

@keyframes aiWinkFloat {
  0%   { transform: scale(0) translateY(10px); opacity: 0; }
  40%  { transform: scale(1.3) translateY(-4px); opacity: 1; }
  100% { transform: scale(1) translateY(0); opacity: 1; }
}

.ai-wink-enter-active,
.ai-wink-leave-active {
  transition: all 0.3s ease;
}

.ai-wink-enter-from,
.ai-wink-leave-to {
  opacity: 0;
  transform: scale(0) translateY(10px);
}

/* ── 遮罩层 ── */
.ai-drawer-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.18);
  backdrop-filter: blur(2px);
  z-index: 9999;
}

/* ── 抽屉面板 ── */
.ai-drawer {
  --ai-bg: #ffffff;
  --ai-surface: #f8fafc;
  --ai-border: #e2e8f0;
  --ai-border-soft: #f1f5f9;
  --ai-text: #0f172a;
  --ai-text-soft: #475569;
  --ai-text-muted: #94a3b8;
  --ai-brand: #6366f1;
  --ai-brand-soft: #eef2ff;
  --ai-user-bubble: #6366f1;
  --ai-user-text: #ffffff;
  --ai-shadow: 0 12px 32px rgba(2, 6, 23, 0.08);
  --ai-radius: 14px;
  --ai-radius-sm: 10px;

  position: fixed;
  top: 0;
  right: 0;
  height: 100vh;
  height: 100dvh;
  width: 400px;
  max-width: 92vw;
  background: var(--ai-bg);
  z-index: 10000;
  display: flex;
  flex-direction: column;
  box-shadow: -4px 0 24px rgba(15, 23, 42, 0.08), -16px 0 48px rgba(15, 23, 42, 0.12);
  border-left: 1px solid var(--ai-border);
  overflow: hidden;
}

.ai-drawer.is-dark {
  --ai-bg: #0f172a;
  --ai-surface: #1e293b;
  --ai-border: #334155;
  --ai-border-soft: #1e293b;
  --ai-text: #f1f5f9;
  --ai-text-soft: #cbd5e1;
  --ai-text-muted: #94a3b8;
  --ai-brand: #818cf8;
  --ai-brand-soft: #312e81;
  --ai-user-bubble: #6366f1;
  --ai-user-text: #ffffff;
  --ai-shadow: 0 12px 32px rgba(0, 0, 0, 0.3);
}

/* 顶部标题栏 */
.ai-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--ai-border-soft);
  flex-shrink: 0;
}

.ai-header-left {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.ai-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  background: var(--ai-brand-soft);
  color: var(--ai-brand);
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}

.ai-subtitle {
  font-size: 10px;
  color: var(--ai-text-muted);
  letter-spacing: 0.8px;
  text-transform: uppercase;
}

.ai-header-right {
  display: flex;
  gap: 4px;
}

.ai-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: transparent;
  border: 1px solid transparent;
  color: var(--ai-text-soft);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.ai-icon-btn:hover {
  background: var(--ai-surface);
  border-color: var(--ai-border);
  color: var(--ai-text);
}

.ai-header-action {
  position: relative;
}

.ai-header-action::after {
  content: '';
  position: absolute;
  top: -2px;
  right: -2px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ai-brand);
}

.ai-header-session {
  width: auto;
  min-width: 92px;
  padding: 6px 10px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 999px;
  color: var(--ai-text);
  border: 1px solid var(--ai-border);
  background: var(--ai-surface);
}

.ai-header-session span {
  font-size: 12px;
  line-height: 1;
}

/* 会话归属状态栏 */
.ai-session-status-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 18px;
  background: var(--ai-surface);
  border-top: 1px solid var(--ai-border-soft);
  flex-shrink: 0;
}

.ai-session-status-left {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.ai-session-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ai-text-muted);
  flex-shrink: 0;
}

.ai-session-dot.active {
  background: #10b981;
  box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.16);
}

.ai-session-status-text {
  font-size: 11px;
  color: var(--ai-text-soft);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ai-session-status-text strong {
  color: var(--ai-text);
  font-weight: 600;
}

.ai-session-status-right {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.ai-quota-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--ai-text-soft);
  background: var(--ai-bg);
  border: 1px solid var(--ai-border-soft);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.ai-quota-pill.is-unlimited {
  color: #6366f1;
  background: rgba(99, 102, 241, 0.08);
  border-color: rgba(99, 102, 241, 0.22);
}

.ai-quota-pill.is-warn {
  color: #d97706;
  background: rgba(245, 158, 11, 0.1);
  border-color: rgba(245, 158, 11, 0.28);
}

.ai-quota-pill.is-danger {
  color: #dc2626;
  background: rgba(239, 68, 68, 0.1);
  border-color: rgba(239, 68, 68, 0.28);
}

.ai-session-status-btn {
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--ai-border);
  background: var(--ai-bg);
  color: var(--ai-text-soft);
  font: inherit;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  flex-shrink: 0;
  transition: all 0.15s ease;
}

.ai-session-status-btn:hover {
  border-color: var(--ai-brand);
  color: var(--ai-brand);
}

/* 会话列表 */
.ai-session-panel {
  padding: 12px 18px;
  border-bottom: 1px solid var(--ai-border-soft);
  background: var(--ai-bg);
}

.ai-session-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.ai-session-title-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--ai-text);
}

.ai-session-new {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 1px solid var(--ai-border);
  border-radius: 999px;
  background: var(--ai-surface);
  color: var(--ai-text-soft);
  font-size: 11px;
  cursor: pointer;
}

.ai-session-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ai-session-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: var(--ai-text-soft);
  text-align: left;
  cursor: pointer;
  position: relative;
}

.ai-session-left {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 8px;
}

.ai-session-right {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-right: 28px; /* leave space for floating icon */
}

.ai-session-title {
  font-size: 12px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-session-edit-input {
  padding: 6px 8px;
  border: 1px solid var(--ai-border);
  border-radius: 8px;
  background: var(--ai-bg);
  color: var(--ai-text);
  min-width: 160px;
}

.ai-session-delete {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%) translateX(6px);
  padding: 6px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: #ef4444; /* red-500 */
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.12s ease, transform 0.12s ease, color 0.12s ease;
  z-index: 2;
}

.ai-session-item:hover .ai-session-delete {
  opacity: 1;
  transform: translateY(-50%) translateX(0);
}

.ai-session-delete:hover {
  background: rgba(239,68,68,0.08);
  border-color: rgba(239,68,68,0.15);
  color: #dc2626; /* red-600 */
}

.ai-session-item.active {
  background: var(--ai-brand-soft);
  border-color: rgba(99, 102, 241, 0.16);
  color: var(--ai-text);
}

.ai-session-name {
  flex: 1;
  font-size: 12px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-session-meta {
  font-size: 11px;
  color: var(--ai-text-muted);
  white-space: nowrap;
}

/* 当前页任务面板（位于滚动区内部，随对话一起滚动） */
.ai-task-panel {
  padding: 14px 18px 12px;
  border-bottom: 1px solid var(--ai-border-soft);
  background: var(--ai-bg);
}

.ai-task-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.ai-task-eyebrow {
  margin: 0 0 3px;
  font-size: 10px;
  color: var(--ai-text-muted);
  font-weight: 700;
  letter-spacing: 1px;
}

.ai-task-head h2 {
  margin: 0;
  font-size: 16px;
  line-height: 1.2;
  color: var(--ai-text);
  font-weight: 750;
}

.ai-context-pill {
  max-width: 128px;
  padding: 5px 8px;
  border: 1px solid var(--ai-border);
  border-radius: 999px;
  color: var(--ai-text-soft);
  background: var(--ai-surface);
  font-size: 10px;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ai-task-intro {
  margin: 8px 0 12px;
  color: var(--ai-text-soft);
  font-size: 12px;
  line-height: 1.55;
}

/* 风格切换（位于滚动区内部，单行紧凑横滚） */
.ai-style-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 18px;
  border-bottom: 1px solid var(--ai-border-soft);
  flex-shrink: 0;
}

.ai-style-label {
  font-size: 10px;
  color: var(--ai-text-muted);
  letter-spacing: 1px;
  text-transform: uppercase;
  flex-shrink: 0;
}

.ai-style-chips {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: none;
  min-width: 0;
}

.ai-style-chips::-webkit-scrollbar {
  display: none;
}

.ai-style-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  background: var(--ai-surface);
  border: 1px solid var(--ai-border);
  border-radius: 999px;
  font-size: 11px;
  color: var(--ai-text-soft);
  cursor: pointer;
  flex-shrink: 0;
  white-space: nowrap;
  transition: all 0.15s ease;
}

.ai-style-chip:hover {
  border-color: var(--ai-brand);
  color: var(--ai-text);
}

.ai-style-chip.active {
  background: var(--ai-brand);
  border-color: var(--ai-brand);
  color: #ffffff;
}

.ai-style-emoji {
  font-size: 11px;
}

/* 快捷操作 */
.ai-actions {
  display: grid;
  grid-template-columns: 1fr;
  gap: 8px;
}

.ai-action-btn {
  display: flex;
  align-items: flex-start;
  justify-content: flex-start;
  gap: 10px;
  min-height: 58px;
  padding: 10px 12px;
  background: var(--ai-surface);
  border: 1px solid var(--ai-border);
  border-radius: 8px;
  color: var(--ai-text-soft);
  cursor: pointer;
  transition: all 0.15s ease;
  text-align: left;
}

.ai-action-btn {
  flex-direction: row;
  align-items: center;
}

.ai-action-btn:hover:not(.disabled) {
  background: var(--ai-bg);
  border-color: var(--ai-brand);
  color: var(--ai-text);
  transform: translateY(-1px);
  box-shadow: 0 4px 10px rgba(99, 102, 241, 0.12);
}

.ai-action-btn.disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ai-action-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--ai-bg);
  border: 1px solid var(--ai-border-soft);
  font-size: 14px;
  flex-shrink: 0;
}

.ai-action-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ai-action-label {
  font-size: 12px;
  color: var(--ai-text);
  font-weight: 700;
}

.ai-action-hint {
  display: block;
  font-size: 10.5px;
  color: var(--ai-text-muted);
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 上下文提示 */
.ai-context-hint {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px 18px;
  font-size: 11px;
  color: var(--ai-text-muted);
  background: var(--ai-surface);
  border-bottom: 1px solid var(--ai-border-soft);
  flex-shrink: 0;
  text-align: center;
}

/* 可滚动内容区：包含推荐标签 + 风格切换 + 对话消息，全部一起滚动 */
.ai-chat-scroll {
  position: relative;
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  -webkit-overflow-scrolling: touch;
}

.ai-chat-scroll::-webkit-scrollbar {
  width: 6px;
}

.ai-chat-scroll::-webkit-scrollbar-thumb {
  background: var(--ai-border);
  border-radius: 3px;
}

/* 对话消息容器 */
.ai-chat-messages {
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.ai-turn {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ai-turn.is-latest {
  min-height: var(--ai-turn-min-height, calc(100vh - 220px));
  min-height: var(--ai-turn-min-height, calc(100dvh - 220px));
}

.ai-bubble-wrap {
  display: flex;
  width: 100%;
}

.ai-user-wrap {
  justify-content: flex-end;
}

.ai-assistant-wrap {
  justify-content: flex-start;
}

.ai-bubble {
  max-width: 88%;
  padding: 10px 12px;
  border-radius: var(--ai-radius);
  font-size: 12.5px;
  line-height: 1.7;
  word-break: break-word;
}

.ai-user-bubble {
  background: var(--ai-user-bubble);
  color: var(--ai-user-text);
  border-bottom-right-radius: 4px;
}

.ai-assistant-bubble {
  display: flex;
  gap: 10px;
  background: var(--ai-surface);
  border: 1px solid var(--ai-border);
  color: var(--ai-text);
  border-bottom-left-radius: 4px;
}

.ai-assistant-avatar {
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--ai-brand-soft);
  color: var(--ai-brand);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 0px;
}

.ai-assistant-content {
  flex: 1;
  min-width: 0;
}

.ai-assistant-text {
  margin: 0 0 8px 0;
  white-space: pre-wrap;
  font-family: inherit;
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--ai-text);
  background: transparent;
  border: none;
  padding: 0;
}

/* 候选结果列表 */
.ai-candidates {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 6px 0 8px 0;
  padding-top: 8px;
  border-top: 1px dashed var(--ai-border);
}

.ai-candidate-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  background: var(--ai-bg);
  border: 1px solid var(--ai-border);
  border-radius: 8px;
  transition: all 0.15s ease;
}

.ai-candidate-item:hover {
  border-color: var(--ai-brand);
}

.ai-candidate-text {
  font-size: 11.5px;
  color: var(--ai-text-soft);
  flex: 1;
}

.ai-candidate-apply {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  background: var(--ai-brand);
  color: #ffffff;
  border: none;
  border-radius: 6px;
  font-size: 10px;
  cursor: pointer;
  flex-shrink: 0;
}

/* 气泡操作按钮 */
.ai-bubble-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.ai-bubble-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  background: var(--ai-bg);
  border: 1px solid var(--ai-border);
  border-radius: 6px;
  font-size: 10.5px;
  color: var(--ai-text-soft);
  cursor: pointer;
  transition: all 0.15s ease;
}

.ai-bubble-btn:hover {
  border-color: var(--ai-brand);
  color: var(--ai-text);
}

/* 思考中 */
.ai-bubble.is-thinking .ai-assistant-content {
  padding-top: 2px;
}

.ai-thinking {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.ai-thinking span {
  width: 5px;
  height: 5px;
  background: var(--ai-brand);
  border-radius: 50%;
  animation: ai-bounce 1.2s ease-in-out infinite;
  opacity: 0.5;
}

.ai-thinking span:nth-child(2) {
  animation-delay: 0.15s;
}

.ai-thinking span:nth-child(3) {
  animation-delay: 0.3s;
}

.ai-thinking em {
  font-size: 11px;
  color: var(--ai-text-muted);
  font-style: normal;
  margin-left: 4px;
}

@keyframes ai-bounce {
  0%, 60%, 100% {
    transform: translateY(0);
    opacity: 0.4;
  }
  30% {
    transform: translateY(-4px);
    opacity: 1;
  }
}

/* 输入栏 */
.ai-input-area {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding: 12px 18px 16px 18px;
  border-top: 1px solid var(--ai-border-soft);
  background: var(--ai-bg);
  flex-shrink: 0;
}

.ai-auth-bar {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px 8px 12px;
  border-radius: 12px;
  background: var(--ai-surface);
  border: 1px solid var(--ai-border);
}

.ai-auth-bar-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.ai-auth-bar-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--ai-brand-soft);
  color: var(--ai-brand);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.ai-auth-bar-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.ai-auth-bar-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ai-text);
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ai-auth-bar-link {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 11px;
  line-height: 1.3;
  color: var(--ai-text-muted);
  cursor: pointer;
  text-align: left;
  width: fit-content;
}

.ai-auth-bar-link span {
  color: var(--ai-brand);
  font-weight: 500;
}

.ai-auth-bar-link:hover span {
  text-decoration: underline;
}

.ai-auth-bar-cta {
  padding: 7px 14px;
  border-radius: 999px;
  background: var(--ai-brand);
  color: #ffffff;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  border: none;
  cursor: pointer;
  flex-shrink: 0;
  transition: filter 0.15s ease, transform 0.15s ease;
}

.ai-auth-bar-cta:hover {
  filter: brightness(1.06);
}

.ai-input {
  flex: 1;
  resize: none;
  padding: 10px 12px;
  background: var(--ai-surface);
  border: 1px solid var(--ai-border);
  border-radius: var(--ai-radius-sm);
  font-size: 12.5px;
  font-family: inherit;
  color: var(--ai-text);
  line-height: 1.6;
  outline: none;
  transition: all 0.15s ease;
  max-height: 120px;
  min-height: 42px;
}

.ai-input:focus {
  border-color: var(--ai-brand);
  background: var(--ai-bg);
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.1);
}

.ai-input::placeholder {
  color: var(--ai-text-muted);
  font-size: 11.5px;
}

.ai-send-btn {
  width: 42px;
  height: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--ai-surface);
  border: 1px solid var(--ai-border);
  border-radius: var(--ai-radius-sm);
  color: var(--ai-text-muted);
  cursor: pointer;
  flex-shrink: 0;
  transition: all 0.15s ease;
}

.ai-send-btn:hover:not(:disabled) {
  background: var(--ai-brand);
  border-color: var(--ai-brand);
  color: #ffffff;
}

.ai-send-btn.active {
  background: var(--ai-brand);
  border-color: var(--ai-brand);
  color: #ffffff;
}

.ai-send-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

/* ── 动画：淡入淡出 ── */
.ai-fade-enter-active,
.ai-fade-leave-active {
  transition: opacity 0.25s ease;
}

.ai-fade-enter-from,
.ai-fade-leave-to {
  opacity: 0;
}

/* ── 动画：滑入滑出 ── */
.ai-slide-enter-active,
.ai-slide-leave-active {
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.ai-slide-enter-from,
.ai-slide-leave-to {
  transform: translateX(100%);
}

/* ── 响应式 ── */
@media (hover: none) {
  .ai-session-delete {
    opacity: 0.85;
    transform: translateY(-50%) translateX(0);
  }
}

/* P2-P3: AIAssistant 移动端全面优化 */
@media (max-width: 640px) {
  .ai-drawer {
    width: 100vw;
    max-width: 100vw;
    border-radius: 0;
  }

  /* 顶部导航：处理 iOS 刘海/灵动岛 */
  .ai-header {
    padding: calc(12px + env(safe-area-inset-top)) 14px 10px 16px;
    min-height: auto;
  }
  .ai-icon-btn {
    width: 34px;
    height: 34px;
  }
  .ai-session-panel {
    max-height: 42vh;
    max-height: 42dvh;
    overflow-y: auto;
    padding: 10px 14px;
  }
  .ai-session-delete {
    opacity: 0.85;
    transform: translateY(-50%) translateX(0);
  }
  .ai-session-edit-input {
    font-size: 16px;
  }
  .ai-session-status-bar {
    padding: 6px 14px;
  }
  .ai-header-left { gap: 10px; }
  .ai-title { font-size: 14px; letter-spacing: 0.03em; }
  .ai-title-small { font-size: 11px; margin-top: 2px; }
  .ai-assistant-avatar-animated {
    width: 32px;
    height: 32px;
    font-size: 15px;
  }
  .ai-close-btn {
    width: 32px;
    height: 32px;
    border-radius: 10px;
    font-size: 15px;
  }

  /* 任务面板 */
  .ai-task-panel {
    padding: 14px 14px 12px;
    gap: 10px;
    margin: 0;
  }
  .ai-task-intro { font-size: 12.5px; line-height: 1.55; }
  .ai-context-hint {
    padding: 7px 16px;
    font-size: 11px;
  }

  /* 风格切换 */
  .ai-style-row { gap: 6px; padding: 7px 14px; }
  .ai-style-chip {
    padding: 3px 9px;
    font-size: 11px;
  }
  .ai-style-emoji { font-size: 11px; }

  /* 快捷操作按钮 */
  .ai-actions {
    grid-template-columns: repeat(2, 1fr);
    gap: 7px;
  }
  .ai-action-btn {
    padding: 9px 10px;
    min-height: 48px;
    gap: 8px;
    border-radius: 10px;
  }
  .ai-action-icon {
    width: 26px;
    height: 26px;
    border-radius: 8px;
    font-size: 13px;
  }
  .ai-action-label { font-size: 12px; }
  .ai-action-hint { font-size: 10px; }

  /* 消息区 */
  .ai-chat-messages {
    padding: 12px 14px;
    gap: 14px;
  }
  .ai-turn {
    gap: 10px;
  }

  /* 气泡：iOS 舒适阅读 */
  .ai-bubble {
    max-width: 90%;
    padding: 10px 12px;
    font-size: 13px;
    line-height: 1.6;
    border-radius: 14px;
  }
  .ai-assistant-bubble { gap: 8px; border-bottom-left-radius: 4px; }
  .ai-user-bubble { border-bottom-right-radius: 4px; }

  .ai-assistant-avatar {
    width: 24px;
    height: 24px;
    font-size: 12px;
    margin-top: 0;
  }
  .ai-assistant-text {
    font-size: 13px;
    line-height: 1.6;
    margin: 0 0 6px 0;
  }

  /* 候选列表 */
  .ai-candidates {
    gap: 6px;
    margin: 6px 0 6px 0;
    padding-top: 6px;
  }
  .ai-candidate-item {
    padding: 7px 9px;
    border-radius: 8px;
    gap: 7px;
  }
  .ai-candidate-text { font-size: 12px; }
  .ai-candidate-apply {
    padding: 4px 8px;
    font-size: 10.5px;
    border-radius: 6px;
    gap: 4px;
  }

  /* 气泡操作按钮 */
  .ai-bubble-actions { gap: 5px; }
  .ai-bubble-btn {
    padding: 5px 8px;
    font-size: 11px;
    border-radius: 6px;
    gap: 5px;
  }
  .ai-bubble-btn svg { width: 12px; height: 12px; }

  /* 思考动画 */
  .ai-bubble.is-thinking .ai-assistant-content {
    padding: 2px 0;
  }
  .ai-thinking-dot { width: 6px; height: 6px; }

  /* 输入区 */
  .ai-input-area {
    gap: 8px;
    padding: 10px 12px calc(10px + env(safe-area-inset-bottom));
  }
  .ai-auth-bar {
    padding: 7px 9px 7px 10px;
    gap: 8px;
  }
  .ai-auth-bar-cta {
    min-height: 34px;
    padding: 6px 14px;
    font-size: 12px;
  }
  .ai-input {
    padding: 10px 12px;
    font-size: 16px;
    line-height: 1.5;
    min-height: 40px;
    max-height: 100px;
    border-radius: 10px;
  }
  .ai-input::placeholder { font-size: 13.5px; }

  .ai-send-btn {
    width: 40px;
    height: 40px;
    border-radius: 10px;
  }
  .ai-send-btn svg { width: 17px; height: 17px; }

  /* FAB 悬浮按钮 */
  .ai-fab {
    right: 16px;
    bottom: 16px;
    width: 46px;
    height: 46px;
  }
  .ai-fab:hover,
  .ai-fab.is-expanded {
    padding: 8px 14px 8px 10px;
  }
  .ai-fab-icon svg { width: 20px; height: 20px; }
}

/* 超窄屏（如 iPhone SE 326px 宽）：快捷按钮改为 2 列，避免文本截断 */
@media (max-width: 400px) {
  .ai-actions {
    grid-template-columns: 1fr;
    gap: 5px;
  }
  .ai-action-btn {
    min-height: 42px;
    padding: 7px 8px;
  }

  /* 超窄屏：气泡进一步压缩 */
  .ai-chat-messages { padding: 8px 10px; gap: 10px; }
  .ai-turn { gap: 7px; }
  .ai-bubble { padding: 7px 9px; font-size: 11px; }
  .ai-assistant-text { font-size: 11px; }

  /* 输入区 */
  .ai-input { font-size: 16px; min-height: 38px; }
  .ai-send-btn { width: 38px; height: 38px; }
  .ai-auth-bar-icon { width: 24px; height: 24px; }
  .ai-auth-bar-title { font-size: 11.5px; }
  .ai-auth-bar-link { font-size: 10.5px; }
}
</style>