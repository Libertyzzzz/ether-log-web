import { ref, computed, nextTick } from 'vue'
import axios from 'axios'
import { chatWithAI, createAIAssistantConversation, fetchAIAssistantConversations, updateAIAssistantConversation, deleteAIAssistantConversation, fetchAIAssistantConversationContext, fetchMyAiQuota } from '../api'
import { useRoute } from 'vue-router'
import { isLoggedIn, hasAuthToken } from './useAuth'
import type {
  AIChatAction,
  AIChatMessage,
  AIStyleKey,
  AgentMessageVo,
  UserSelfQuota,
} from '../types/blog'

/** 从错误对象提取友好的用户消息（一律不暴露后端原始错误） */
function extractErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status
    const data = err.response?.data
    const code = data?.code
    // 后端返回的 code 优先级更高（注意：后端可能返回 HTTP 200 + code: 401）
    if (code === 1003 || code === 1004) return 'Your session has expired. Please sign in again to continue using the AI Assistant.'
    if (code === 401 || status === 401) return 'Please sign in to use the AI Assistant. If you do not have an account, reach out via the Guestbook.'
    if (status === 403) return 'You do not have permission to use the AI Assistant.'
    if (status && status >= 500) return 'Service is temporarily busy. Please try again later.'
    if (status) return 'Request failed. Please try again later.'
    return 'Network error. Please check your connection.'
  }
  // 处理非 AxiosError（如拦截器创建的新 Error）
  if (err instanceof Error) {
    const msg = err.message
    if (msg.includes('登录') || msg.includes('过期') || msg.includes('TOKEN') || /sign in|expired|token/i.test(msg)) {
      return 'Please sign in to use the AI Assistant.'
    }
  }
  return 'No response from AI right now. Please try again later.'
}

export type AIAssistantContextKey =
  | 'home'
  | 'post-list'
  | 'post-detail'
  | 'publish'
  | 'about'
  | 'dashboard'
  | 'quant-lab'
  | 'media-hub'
  | 'sensitive-word'
  | 'trip'
  | 'guestbook'
  | 'generic'

export interface AIAssistantContext {
  key: AIAssistantContextKey
  title: string
  subtitle: string
  content: string
  selection: string
  extra?: Record<string, any>
}

export interface AIQuickAction {
  key: AIChatAction | 'chat'
  label: string
  icon: string
  hint: string
  needsSelection?: boolean
}

const styles: Array<{ key: AIStyleKey; label: string; emoji: string }> = [
  { key: 'humor', label: 'Witty', emoji: '🌝' },
  { key: 'academic', label: 'Academic', emoji: '📚' },
  { key: 'minimal', label: 'Minimal', emoji: '✨' },
  { key: 'viral', label: 'Punchy', emoji: '🔥' },
  { key: 'casual', label: 'Casual', emoji: '💭' },
]

/** 不同页面的快捷操作合集 */
const quickActionMap: Record<AIAssistantContextKey, AIQuickAction[]> = {
  home: [
    { key: 'chat', label: 'Latest Posts', icon: '📰', hint: 'Summarize the most recently published notes on this site.' },
    { key: 'chat', label: 'Top Picks', icon: '🔥', hint: 'Which articles and projects are most popular right now?' },
    { key: 'chat', label: 'About This Site', icon: 'ℹ️', hint: 'What does NEXTIFY build and write about?' },
  ],
  'post-list': [
    { key: 'chat', label: 'Find a Topic', icon: '🔍', hint: 'Help me find articles on a specific topic in this archive.' },
    { key: 'chat', label: 'Reading Picks', icon: '📖', hint: 'Recommend must-read notes from the current category.' },
  ],
  'post-detail': [
    { key: 'polish_text', label: 'Summarize', icon: '📋', hint: 'Write a concise summary of this article or selection.' },
    { key: 'chat', label: 'Ask About This', icon: '💬', hint: 'Explain the key technical takeaways or trade-offs in this article.' },
    { key: 'chat', label: 'Counterpoints', icon: '🧠', hint: 'What are potential edge cases or counterarguments to these points?' },
    { key: 'check_typo', label: 'Proofread', icon: '🔍', hint: 'Check the text for typos, punctuation issues, or clarity.' },
  ],
  publish: [
    { key: 'generate_title', label: 'Generate Titles', icon: '🔖', hint: 'Suggest 3 alternative titles based on the draft' },
    { key: 'polish_text', label: 'Polish Selection', icon: '✏️', hint: 'Select text to refine clarity and tone', needsSelection: true },
    { key: 'continue_write', label: 'Continue Writing', icon: '📝', hint: 'Draft the next paragraph from context' },
    { key: 'generate_summary', label: 'Summary', icon: '📋', hint: 'Create a concise excerpt for this draft' },
    { key: 'check_typo', label: 'Proofread', icon: '🔍', hint: 'Scan for typos and punctuation issues' },
    { key: 'generate_outline', label: 'Outline', icon: '🗂️', hint: 'Generate a structured outline from the title' },
  ],
  about: [
    { key: 'chat', label: 'About Author', icon: '👤', hint: 'Tell me about the creator behind NEXTIFY.' },
    { key: 'chat', label: 'Contact', icon: '📮', hint: 'How can I reach the studio?' },
  ],
  dashboard: [
    { key: 'chat', label: 'Overview', icon: '📊', hint: 'Summarize the key metrics and notable trends on this dashboard.' },
    { key: 'chat', label: 'Next Actions', icon: '✅', hint: 'Give 3 prioritized operational recommendations from the data.' },
    { key: 'chat', label: 'Status Brief', icon: '📝', hint: 'Draft a short status report based on current stats.' },
  ],
  'quant-lab': [
    { key: 'chat', label: 'Explain Charts', icon: '📈', hint: 'Interpret the current market indices and fund timing signals.' },
    { key: 'chat', label: 'Brief Report', icon: '📝', hint: 'Generate a concise written market & strategy brief.' },
    { key: 'chat', label: 'Anomaly Check', icon: '⚠️', hint: 'Are there unusual moves or risk signals in the latest data?' },
  ],
  'media-hub': [
    { key: 'chat', label: 'Organize Assets', icon: '🖼️', hint: 'Suggest clearer naming and folder conventions for this media library.' },
    { key: 'chat', label: 'Alt Text', icon: '📝', hint: 'Generate titles and alt descriptions for selected assets.' },
    { key: 'chat', label: 'Cleanup Tips', icon: '🧹', hint: 'Identify redundant or incomplete media items.' },
  ],
  'sensitive-word': [
    { key: 'chat', label: 'Rule Match', icon: '🛡️', hint: 'Explain why this rule matched and highlight false-positive risk.' },
    { key: 'chat', label: 'Alternatives', icon: '✏️', hint: 'Suggest compliant alternative phrasing keeping the intent.' },
    { key: 'chat', label: 'Tune Rules', icon: '🔧', hint: 'Recommend ways to reduce false positives and misses.' },
  ],
  trip: [
    { key: 'chat', label: 'Refine Route', icon: '🧭', hint: 'Review this itinerary for pacing and suggest less-crowded local stops.' },
    { key: 'chat', label: 'Food & Neighborhoods', icon: '🍜', hint: 'Recommend authentic food districts or cuisines matching this trip.' },
    { key: 'chat', label: 'Packing Essentials', icon: '🎒', hint: 'Give a streamlined packing & logistics checklist for this destination.' },
  ],
  guestbook: [
    { key: 'chat', label: 'Reply Ideas', icon: '💡', hint: 'Draft a thoughtful reply or guestbook note.' },
  ],
  generic: [
    { key: 'chat', label: 'Ask Anything', icon: '💬', hint: 'Ask the assistant any question.' },
  ],
}

// 全局单例状态（模块级 ref 等同于全局状态）
const _isOpen = ref(false)
const _messages = ref<AIChatMessage[]>([])
const _isLoading = ref(false)
const _currentStyle = ref<AIStyleKey>('casual')
const _userInput = ref('')
const _chatContainerRef = ref<HTMLElement | null>(null)
const _context = ref<AIAssistantContext>({
  key: 'generic',
  title: '',
  subtitle: '',
  content: '',
  selection: '',
})
const _conversations = ref<Array<{ id: string; title: string; updatedAt: string }>>([])
const _activeConversationId = ref<string | null>(null)
const _conversationHistory = ref<AgentMessageVo[]>([])
const _myQuota = ref<UserSelfQuota | null>(null)

async function refreshMyQuota() {
  if (!isAiAuthenticated()) {
    _myQuota.value = null
    return
  }
  try {
    _myQuota.value = await fetchMyAiQuota()
  } catch {
    // 静默忽略，避免影响抽屉正常聊天
  }
}

function scrollToLatestTurn(behavior: ScrollBehavior = 'smooth') {
  nextTick(() => {
    requestAnimationFrame(() => {
      const container = _chatContainerRef.value
      if (!container) return
      const latestTurn = container.querySelector('.ai-turn.is-latest') as HTMLElement | null
      if (!latestTurn) {
        container.scrollTo({ top: 0, behavior })
        return
      }
      const containerRect = container.getBoundingClientRect()
      const turnRect = latestTurn.getBoundingClientRect()
      const targetTop = container.scrollTop + (turnRect.top - containerRect.top) - 12
      container.scrollTo({
        top: Math.max(0, targetTop),
        behavior,
      })
    })
  })
}

function buildDefaultWelcome(contextKey: AIAssistantContextKey): string {
  switch (contextKey) {
    case 'publish':
      return 'Hi! I am your writing assistant ✨\n\nUse the quick actions above or ask me anything below (English or Chinese supported).'
    case 'post-detail':
      return 'Hi! I am reading this note with you 📖\n\nAsk in English or Chinese for a summary, technical Q&A, or deeper context.'
    case 'home':
      return 'Welcome! I am the NEXTIFY AI Assistant 🤖\n\nAsk me in English or Chinese about recent engineering notes, tools, or site features.'
    case 'dashboard':
      return 'Switched to Dashboard context.\n\nAsk me to interpret metrics, draft updates, or suggest next steps.'
    case 'media-hub':
      return 'Switched to Media Library context.\n\nI can help with alt text, tagging, and asset cleanup.'
    case 'sensitive-word':
      return 'Switched to Content Moderation context.\n\nAsk about rule matches, phrasing alternatives, or rule tuning.'
    case 'trip':
      return 'Switched to NEXTIFY Trip context.\n\nAsk me to refine stops, suggest neighborhood dining, or streamline packing tips.'
    default:
      return 'I am NEXTIFY AI Assistant ✨\n\nAsk any question in English or Chinese, or pick a quick action above.'
  }
}

function ensureWelcomeMessage() {
  if (_messages.value.length === 0) {
    _messages.value.push({
      id: 'welcome-' + Date.now(),
      role: 'assistant',
      content: buildDefaultWelcome(_context.value.key),
      timestamp: Date.now(),
      action: 'chat',
    })
  }
}

function buildContextPayload(context: AIAssistantContext): Record<string, unknown> {
  return {
    title: context.title || '',
    content: context.content || '',
    selection: context.selection || '',
    subtitle: context.subtitle || '',
  }
}

function resolveContextKey(contextKey: AIAssistantContextKey): string {
  return contextKey || 'generic'
}

function buildUserPromptForAction(
  action: AIChatAction | 'chat',
  context: AIAssistantContext,
  promptOverride?: string,
): string {
  if (promptOverride?.trim()) return promptOverride.trim()

  switch (action) {
    case 'generate_title':
      return 'Generate 3 distinct headline options for this article, one per line.'
    case 'polish_text':
      return context.selection
        ? 'Please polish and clarify the following passage:\n\n' + context.selection
        : 'Please summarize and refine the key points of this article.'
    case 'continue_write':
      return 'Continue writing the next 150-250 words based on the current article context.'
    case 'generate_summary':
      return 'Generate a concise ~100-word summary for this article.'
    case 'check_typo':
      return 'Check the article for typos, punctuation mistakes, or unclear phrasing, listed as bullet points.'
    case 'generate_outline':
      return 'Create a 4-6 point writing outline based on the article title.'
    default:
      return 'Open conversation'
  }
}

function isAiAuthenticated(): boolean {
  return Boolean(isLoggedIn.value || hasAuthToken())
}

function promptAiLogin() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent('auth:need-login', {
      detail: { message: 'Please sign in to use the AI Assistant, or reach out via the Guestbook.' },
    }),
  )
}

function buildConversationTitle(userPrompt: string, fallbackTitle?: string): string {
  const normalized = userPrompt.replace(/\s+/g, ' ').trim()
  if (normalized) {
    return normalized.length > 18 ? `${normalized.slice(0, 18)}…` : normalized
  }
  return fallbackTitle?.trim() || 'New Chat'
}

export function useAIAssistant() {
  const route = useRoute()

  const activeConversation = computed(
    () => _conversations.value.find((c) => c.id === _activeConversationId.value) || null,
  )
  const quickActions = computed(() => quickActionMap[_context.value.key] || quickActionMap.generic)
  const contextLabel = computed(() => {
    const map: Record<AIAssistantContextKey, string> = {
      home: 'Home',
      'post-list': 'Notes',
      'post-detail': 'Article',
      publish: 'Editor',
      about: 'About',
      dashboard: 'Dashboard',
      'quant-lab': 'Quant Lab',
      'media-hub': 'Media Library',
      'sensitive-word': 'Moderation',
      trip: 'Trip Planner',
      guestbook: 'Guestbook',
      generic: 'General',
    }
    return map[_context.value.key] || 'Current Page'
  })

  async function loadConversations() {
    try {
      const result = await fetchAIAssistantConversations(1, 20)
      _conversations.value = (result.records || []).map((item: any) => ({
        id: item.id || item.conversationId || '',
        title: item.title || 'New Chat',
        updatedAt: item.updatedAt || item.createdAt || '',
      })).filter((item) => item.id)
    } catch {
      _conversations.value = []
    }
  }

  async function refreshConversations() {
    await loadConversations()
    return _conversations.value
  }

  async function renameConversation(conversationId: string, newTitle: string) {
    const idx = _conversations.value.findIndex((c) => c.id === conversationId)
    const prev = idx >= 0 ? { ..._conversations.value[idx] } : null
    if (idx >= 0) _conversations.value[idx].title = newTitle
    try {
      const updated = await updateAIAssistantConversation(conversationId, newTitle)
      if (!updated) throw new Error('Failed to rename conversation')
    } catch (e) {
      // rollback on error
      if (prev && idx >= 0) _conversations.value[idx] = prev
      throw e
    }
  }

  function startNewConversation() {
    _activeConversationId.value = null
    _conversationHistory.value = []
    _messages.value = []
    ensureWelcomeMessage()
    nextTick(() => {
      _chatContainerRef.value?.scrollTo({ top: 0, behavior: 'auto' })
    })
  }

  async function deleteConversation(conversationId: string) {
    const idx = _conversations.value.findIndex((c) => c.id === conversationId)
    const prev = idx >= 0 ? { ..._conversations.value[idx] } : null
    if (idx >= 0) _conversations.value.splice(idx, 1)
    if (_activeConversationId.value === conversationId) {
      startNewConversation()
    }
    try {
      const deleted = await deleteAIAssistantConversation(conversationId)
      if (!deleted) throw new Error('Failed to delete conversation')
    } catch (e) {
      // rollback
      if (prev && idx >= 0) _conversations.value.splice(idx, 0, prev)
      throw e
    }
  }

  async function createConversation() {
    try {
      const conversation = await createAIAssistantConversation({
        title: _context.value.title || 'New Chat',
        contextKey: resolveContextKey(_context.value.key),
      })
      const conversationId = conversation.id || conversation.conversationId
      if (!conversationId) return null
      _activeConversationId.value = conversationId
      await loadConversations()
      _messages.value = [
        {
          id: 'welcome-' + Date.now(),
          role: 'assistant',
          content: 'Started a new conversation 🌿\n\nThe current page context will travel with your next message.',
          timestamp: Date.now(),
          action: 'chat',
        },
      ]
      return conversationId
    } catch {
      return null
    }
  }

  async function switchConversation(conversationId: string) {
    _activeConversationId.value = conversationId
    _conversationHistory.value = []
    _messages.value = []
    try {
      const history = await fetchAIAssistantConversationContext(conversationId)
      _conversationHistory.value = history
      _messages.value = history.map((item) => ({
        id: `${item.conversationId}-${item.createTime}-${Math.random().toString(36).slice(2, 7)}`,
        role: item.role === 'assistant' || item.role === 'AI' ? 'assistant' : 'user',
        content: item.content,
        timestamp: new Date(item.createTime).getTime() || Date.now(),
        action: 'chat',
      }))
      scrollToLatestTurn('auto')
    } catch (err) {
      _messages.value = [
        {
          id: 'switched-' + Date.now(),
          role: 'assistant',
          content: 'Failed to switch conversation. Please try again later.',
          timestamp: Date.now(),
          action: 'chat',
        },
      ]
    }
  }

  async function open(presetContext?: Partial<AIAssistantContext>) {
    if (presetContext) {
      _context.value = { ..._context.value, ...presetContext }
    } else {
      autoDetectContextFromRoute()
    }
    _isOpen.value = true
    if (isAiAuthenticated()) {
      await refreshConversations()
      void refreshMyQuota()
    } else {
      _conversations.value = []
      _activeConversationId.value = null
      _myQuota.value = null
    }
    nextTick(() => ensureWelcomeMessage())
  }

  function close() {
    _isOpen.value = false
  }

  function toggle(presetContext?: Partial<AIAssistantContext>) {
    if (_isOpen.value) {
      close()
    } else {
      open(presetContext)
    }
  }

  function setContext(ctx: Partial<AIAssistantContext>) {
    _context.value = { ..._context.value, ...ctx }
  }

  function clearChat() {
    startNewConversation()
  }

  async function ensureConversation(ctx: AIAssistantContext, initialPrompt?: string): Promise<string | null> {
    if (_activeConversationId.value) return _activeConversationId.value
    try {
      const conversation = await createAIAssistantConversation({
        title: buildConversationTitle(initialPrompt || '', ctx.title),
        contextKey: resolveContextKey(ctx.key),
      })
      const conversationId = conversation.id || conversation.conversationId
      if (conversationId) {
        _activeConversationId.value = conversationId
        await loadConversations()
        return conversationId
      }
    } catch {
      // 保持现有体验，后续请求仍可继续尝试
    }
    return null
  }

  async function sendQuickAction(action: AIChatAction | 'chat', promptOverride?: string): Promise<AIChatMessage | null> {
    if (!isAiAuthenticated()) {
      promptAiLogin()
      return null
    }
    if (_isLoading.value) return null
    const ctx = _context.value
    const userPrompt = buildUserPromptForAction(action, ctx, promptOverride)
    const actualAction = action === 'chat' ? 'chat' : (action as AIChatAction)

    _messages.value.push({
      id: Date.now().toString() + Math.random().toString(36).slice(2, 7),
      role: 'user',
      content: userPrompt,
      timestamp: Date.now(),
      action: actualAction,
    })
    _isLoading.value = true
    scrollToLatestTurn('smooth')

    try {
      const conversationId = await ensureConversation(ctx, userPrompt)
      const response = await chatWithAI({
        action: actualAction,
        message: userPrompt,
        context: buildContextPayload(ctx),
        title: ctx.title || 'New Chat',
        style: _currentStyle.value,
        conversationId: conversationId || undefined,
        contextKey: resolveContextKey(ctx.key),
      })
      const msg: AIChatMessage = {
        id: Date.now().toString() + Math.random().toString(36).slice(2, 7),
        role: 'assistant',
        content: response.content,
        candidates: response.candidates,
        timestamp: Date.now(),
        action: actualAction,
        originalText: ctx.selection || undefined,
      }
      _messages.value.push(msg)
      void loadConversations()
      void refreshMyQuota()
      return msg
    } catch (err) {
      _messages.value.push({
        id: Date.now().toString(),
        role: 'assistant',
        content: '⚠️ ' + extractErrorMessage(err),
        timestamp: Date.now(),
        action: actualAction,
      })
      void refreshMyQuota()
      return null
    } finally {
      _isLoading.value = false
    }
  }

  async function sendFreeChat(userText: string): Promise<AIChatMessage | null> {
    if (!isAiAuthenticated()) {
      promptAiLogin()
      return null
    }
    if (!userText.trim() || _isLoading.value) return null
    const ctx = _context.value

    _messages.value.push({
      id: Date.now().toString() + Math.random().toString(36).slice(2, 7),
      role: 'user',
      content: userText,
      timestamp: Date.now(),
      action: 'chat',
    })
    _userInput.value = ''
    _isLoading.value = true
    scrollToLatestTurn('smooth')

    try {
      const conversationId = await ensureConversation(ctx, userText)
      const response = await chatWithAI({
        action: 'chat',
        message: userText,
        context: buildContextPayload(ctx),
        title: ctx.title || 'New Chat',
        style: _currentStyle.value,
        conversationId: conversationId || undefined,
        contextKey: resolveContextKey(ctx.key),
      })
      const msg: AIChatMessage = {
        id: Date.now().toString() + Math.random().toString(36).slice(2, 7),
        role: 'assistant',
        content: response.content,
        candidates: response.candidates,
        timestamp: Date.now(),
        action: 'chat',
      }
      _messages.value.push(msg)
      void loadConversations()
      void refreshMyQuota()
      return msg
    } catch (err) {
      _messages.value.push({
        id: Date.now().toString(),
        role: 'assistant',
        content: '⚠️ ' + extractErrorMessage(err),
        timestamp: Date.now(),
        action: 'chat',
      })
      void refreshMyQuota()
      return null
    } finally {
      _isLoading.value = false
    }
  }

  /** 根据路由自动切换上下文（页面切换时调用） */
  function autoDetectContextFromRoute(extra: Partial<AIAssistantContext> = {}) {
    const path = route.path || '/'
    let key: AIAssistantContextKey = 'generic'

    if (path === '/' || path.startsWith('/#')) key = 'home'
    else if (
      (
        (/^\/notes\/[^/]+/.test(path) && !path.startsWith('/notes/guestbook')) ||
        path.startsWith('/post/') ||
        path.includes('/blog/post/') ||
        path.includes('/blog/posts/')
      ) &&
      !path.includes('/publish')
    )
      key = 'post-detail'
    else if (path.startsWith('/notes') || path.includes('/post') || path.includes('/category') || path.includes('/tag'))
      key = 'post-list'
    else if (path.includes('/publish')) key = 'publish'
    else if (path.includes('/about')) key = 'about'
    else if (path.includes('/dashboard/sensitive-words')) key = 'sensitive-word'
    else if (path.includes('/dashboard/media')) key = 'media-hub'
    else if (path.includes('/dashboard') || path.includes('/admin')) key = 'dashboard'
    else if (path.includes('/quant')) key = 'quant-lab'
    else if (path.includes('/media') || path.includes('/image')) key = 'media-hub'
    else if (path.includes('/trip') || path.includes('/assessment')) key = 'trip'
    else if (path.includes('/guestbook') || path.includes('留言')) key = 'guestbook'

    _context.value = {
      key,
      title: extra.title || '',
      subtitle: extra.subtitle || '',
      content: extra.content || '',
      selection: extra.selection || '',
      extra: extra.extra || _context.value.extra,
    }

    // 切换页面时如果已经有对话，插入一条轻量的上下文提示
    if (_messages.value.length > 0 && _isOpen.value) {
      _messages.value.push({
        id: 'ctx-' + Date.now(),
        role: 'assistant',
        content: `(Switched to ${contextLabel.value} context)`,
        timestamp: Date.now(),
        action: 'chat',
      })
    }
  }

  return {
    // 状态
    isOpen: _isOpen,
    messages: _messages,
    isLoading: _isLoading,
    currentStyle: _currentStyle,
    userInput: _userInput,
    chatContainerRef: _chatContainerRef,
    context: _context,
    // 计算属性
    quickActions,
    contextLabel,
    styles,
    conversations: _conversations,
    activeConversationId: _activeConversationId,
    activeConversation,
    myQuota: _myQuota,
    // 方法
    open,
    close,
    toggle,
    setContext,
    clearChat,
    startNewConversation,
    createConversation,
    switchConversation,
    refreshConversations,
    refreshMyQuota,
    renameConversation,
    deleteConversation,
    sendQuickAction,
    sendFreeChat,
    scrollToLatestTurn,
    autoDetectContextFromRoute,
  }
}
