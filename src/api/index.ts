import axios from 'axios'
import type {
  AIChatRequest,
  AIChatResponse,
  AIChatAction,
  AgentChatRequestPayload,
  AgentConversationCreateRequest,
  AgentConversationListItem,
  AgentConversationResponse,
  AgentMessageVo,
  ArticleDetail,
  ArticleListItem,
  ArticlePublishRequest,
  BackendCommentVO,
  Category,
  CommentSubmitRequest,
  ImageDeleteResultVo,
  ImageInfoVo,
  ImageQueryDto,
  ImageReferenceVo,
  LoginData,
  LoginUser,
  PageResponse,
  RefreshTokenData,
  ResultResponse,
  SensitiveWordCreateRequest,
  SensitiveWordItem,
  SensitiveWordQueryDto,
  Tag,
  UploadImageData,
  SysRole,
  SysPermission,
  PermissionTreeQueryDto,
  PermissionTreeVO,
  UserPermissionInfo,
  RoleUserItem,
  SysUser,
  SysUserCreateRequest,
  SysUserUpdateRequest,
  SysUserQueryDto,
  UserSelfQuota,
  AiQuotaOverview,
  UserQuotaItem,
  UserQuotaUpdateRequest,
  AiQuotaPolicyItem,
  AiQuotaPolicyUpdateRequest,
  AiUsageLogItem,
} from '../types/blog'
import type {
  TripHotelSearchRequest,
  TripHotelSearchVO,
  TripInsertResultVO,
  TripInsertStopRequest,
  TripPlanRequest,
  TripPlanVO,
  TripQuotaVO,
  TripReplaceStopRequest,
  TripReplaceStopVO,
  TripShareVO,
} from '../components/trip/tripTypes'

const TOKEN_KEY = 'authToken'
const TOKEN_EXPIRE_KEY = 'authTokenExpire'

export function getStoredItem(key: string): string | null {
  return localStorage.getItem(key) || sessionStorage.getItem(key)
}

export function setStoredItem(key: string, value: string): void {
  localStorage.setItem(key, value)
  sessionStorage.setItem(key, value)
}

export function removeStoredItem(key: string): void {
  localStorage.removeItem(key)
  sessionStorage.removeItem(key)
}

export function hasAuthToken(): boolean {
  return !!getStoredItem(TOKEN_KEY)
}

export function getAuthHeaders(): Record<string, string> {
  const token = getStoredItem(TOKEN_KEY)
  return token ? { Authorization: token } : {}
}

export function parseJwt<T = any>(token: string): T | null {
  try {
    const parts = token.split('.')
    if (parts.length < 2) return null
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    )
    return JSON.parse(json)
  } catch {
    return null
  }
}

export function getTokenExpire(): number | null {
  const stored = getStoredItem(TOKEN_EXPIRE_KEY)
  if (stored) {
    const n = Number(stored)
    if (!Number.isNaN(n)) return n
  }
  const token = getStoredItem(TOKEN_KEY)
  if (!token) return null
  const payload = parseJwt<{ exp: number }>(token)
  if (payload && typeof payload.exp === 'number') {
    return normalizeExpire(payload.exp) ?? null
  }
  return null
}

export function setTokenExpire(expireMs: number) {
  setStoredItem(TOKEN_EXPIRE_KEY, String(expireMs))
}

function clearAuthState(code?: number) {
  removeStoredItem(TOKEN_KEY)
  removeStoredItem(TOKEN_EXPIRE_KEY)
  removeStoredItem('authUser')
  window.dispatchEvent(new CustomEvent('auth:expired', { detail: { code } }))
}

axios.interceptors.request.use(
  (config) => {
    // 关键修复：续约接口 /api/auth/refresh 依赖 Cookie (withCredentials)，绝不能携带过期的 Authorization 头！
    // 否则后端的全局 JWT Filter 会优先校验过期的 Header 并抛出 401/403，导致续约接口被拦截强行登出。
    if (config.url && config.url.includes('/api/auth/refresh')) {
      if (config.headers) {
        delete config.headers.Authorization
      }
      return config
    }

    const token = getStoredItem(TOKEN_KEY)
    if (token) {
      config.headers = config.headers || {}
      if (!config.headers.Authorization) config.headers.Authorization = token
    }

    // 只读预览模式拦截：保护线上生产数据，拦截后台写操作
    const isDemoMode = getStoredItem('authDemoMode') === 'true'
    const method = (config.method || 'get').toLowerCase()
    const url = config.url || ''
    if (isDemoMode && ['post', 'put', 'delete', 'patch'].includes(method)) {
      const allowedDemoPostPaths = ['/api/auth/', '/api/quant/', '/api/trip/', '/api/v2/assessment/', '/api/agent/']
      const isAllowed = allowedDemoPostPaths.some((prefix) => url.startsWith(prefix))
      if (!isAllowed) {
        const msg = 'Read-only preview mode: modifications and deletions are disabled.'
        dispatchForbiddenEvent(msg, url, config)
        const err = new Error(msg) as Error & { _forbiddenHandled?: boolean }
        err._forbiddenHandled = true
        return Promise.reject(err)
      }
    }

    return config
  },
  (error) => Promise.reject(error),
)

function dispatchForbiddenEvent(message: string | undefined, url: string, config?: any) {
  if (config && (config._silentForbidden === true || config._silent === true)) {
    return
  }
  window.dispatchEvent(new CustomEvent('api:forbidden', {
    detail: {
      message: message || 'You do not have permission for this action.',
      url: url || '',
    }
  }))
}

/**
 * 判断一个错误是否为「权限不足 (403)」且已由全局拦截器处理过。
 * 覆盖两种情况：
 *   1. HTTP 200 + body.code = 403（拦截器 reject 时打了 _forbiddenHandled 标记）
 *   2. HTTP status = 403（协议层）
 * 上层 catch 如果返回 true，应跳过自己的 toast，避免重复提示。
 */
export function isForbiddenError(err: unknown): boolean {
  if (!err) return false
  if ((err as any)._forbiddenHandled === true) return true
  if (axios.isAxiosError(err)) {
    if (err.response?.status === 403) {
      const bodyCode = (err.response?.data as any)?.code
      // 1003/1004 是 token 过期，不属于权限不足提示的场景
      if (bodyCode === 1003 || bodyCode === 1004) return false
      return true
    }
  }
  return false
}

axios.interceptors.response.use(
  (response) => {
    const body = response.data
    const code = body?.code
    // 只有后端明确返回已失效业务状态码 1003 (TOKEN_INVALID) / 1004 (MAX_EXPIRED) 时才判定登录状态失效
    if (code === 1003 || code === 1004) {
      clearAuthState(code)
      window.dispatchEvent(new CustomEvent('auth:need-login', {
        detail: { message: body?.message || 'Session expired. Please sign in again.' }
      }))
      return Promise.reject(new Error(body?.message || 'Session expired'))
    }
    // 业务码 403：HTTP 200，但 body.code 表示权限不足（真正的角色无权限）
    if (code === 403) {
      dispatchForbiddenEvent(body?.message, response.config?.url || '', response.config)
      const err = new Error(body?.message || 'Forbidden: insufficient permissions') as Error & { _forbiddenHandled?: boolean }
      err._forbiddenHandled = true
      return Promise.reject(err)
    }
    return response
  },
  (error) => {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status
      const body = error.response?.data
      const code = body?.code
      // 401 状态交给 useAuth.ts 中的重试拦截器统一捕获并尝试 runRefreshOnce() 续约，此处不盲目清除状态
      if (status === 403) {
        if (code === 1003 || code === 1004) {
          clearAuthState(code)
        } else {
          // HTTP 403：协议层权限不足（已登录但角色无权限）
          dispatchForbiddenEvent(body?.message, error.config?.url || '', error.config)
          ;(error as any)._forbiddenHandled = true
        }
      }
    }
    return Promise.reject(error)
  }
)

export async function fetchCategories(): Promise<Category[]> {
  const response = await axios.get<ResultResponse<Category[]>>('/api/categories/list')
  const data = Array.isArray(response.data) ? response.data : response.data?.data
  if (Array.isArray(data)) {
    return data.map((c: any) => ({
      id: c.id,
      name: c.name || c.label || String(c.id),
      sort: typeof c.sort === 'number' ? c.sort : 0,
      articleCount: typeof c.articleCount === 'number' ? c.articleCount
        : typeof c.count === 'number' ? c.count
        : typeof c.article_count === 'number' ? c.article_count : undefined,
    }))
  }
  return []
}

export async function createCategory(payload: { name: string; sort?: number }): Promise<Category> {
  const resp = await axios.post('/api/admin/categories', payload)
  const p = resp.data && resp.data.data ? resp.data.data : resp.data
  return { id: p?.id || Date.now(), name: payload.name, sort: payload.sort }
}

export async function deleteCategory(id: number): Promise<void> {
  await axios.delete(`/api/admin/categories/${id}`)
}

export async function updateCategory(id: number, payload: { name: string; sort?: number }): Promise<Category> {
  const resp = await axios.put(`/api/admin/categories/${id}`, payload)
  const p = resp.data && resp.data.data ? resp.data.data : resp.data
  return { id: p?.id || id, name: payload.name, sort: payload.sort }
}

export async function fetchTags(): Promise<Tag[]> {
  const response = await axios.get<ResultResponse<PageResponse<Tag>>>(
    '/api/tags/page?pageNum=1&pageSize=200',
  )
  const payload = response.data?.data || response.data
  const records: any[] = Array.isArray(payload?.records) ? payload.records : []
  return records.map((t: any) => ({
    id: t.id,
    name: t.name || t.label || String(t.id),
    color: t.color,
  }))
}

export async function createTag(payload: { name: string; color?: string }): Promise<Tag> {
  const resp = await axios.post('/api/admin/tags', payload)
  const p = resp.data && resp.data.data ? resp.data.data : resp.data
  return { id: p?.id || Date.now(), name: payload.name, color: payload.color }
}

export async function deleteTag(id: number): Promise<void> {
  await axios.delete(`/api/admin/tags/${id}`)
}

export async function updateTag(id: number, payload: { name: string; color?: string }): Promise<Tag> {
  const resp = await axios.put(`/api/admin/tags/${id}`, payload)
  const p = resp.data && resp.data.data ? resp.data.data : resp.data
  return { id: p?.id || id, name: payload.name, color: payload.color }
}

export async function fetchSensitiveWords(params: SensitiveWordQueryDto = {}): Promise<PageResponse<SensitiveWordItem>> {
  const response = await axios.get<ResultResponse<PageResponse<SensitiveWordItem>> | PageResponse<SensitiveWordItem>>(
    '/api/admin/sensitive-words',
    { params },
  )
  const body = response.data as ResultResponse<PageResponse<SensitiveWordItem>> | PageResponse<SensitiveWordItem>
  const payload = (body as any)?.data ?? body
  if (payload && typeof payload === 'object' && Array.isArray(payload.records)) {
    return {
      records: payload.records,
      total: typeof payload.total === 'number' ? payload.total : payload.records.length,
      size: typeof payload.size === 'number' ? payload.size : params.pageSize ?? 10,
      current: typeof payload.current === 'number' ? payload.current : params.pageNum ?? 1,
      pages: typeof payload.pages === 'number' ? payload.pages : 1,
    }
  }
  return { records: [], total: 0, size: params.pageSize ?? 10, current: params.pageNum ?? 1, pages: 1 }
}

export async function createSensitiveWord(payload: SensitiveWordCreateRequest): Promise<SensitiveWordItem> {
  const response = await axios.post<ResultResponse<SensitiveWordItem>>('/api/admin/sensitive-words', payload)
  if (response.data?.code === 200) {
    return (response.data.data ?? {}) as SensitiveWordItem
  }
  throw new Error(response.data?.message || '创建敏感词失败')
}

export async function deleteSensitiveWord(id: number): Promise<void> {
  const response = await axios.delete<ResultResponse<null>>(`/api/admin/sensitive-words/${id}`)
  if (response.data?.code !== 200) {
    throw new Error(response.data?.message || '删除敏感词失败')
  }
}

export async function fetchPublicArticles(pageNum = 1, pageSize = 9): Promise<{ records: ArticleListItem[]; total: number }> {
  const response = await axios.get<ResultResponse<PageResponse<ArticleListItem>>>('/api/articles', {
    params: { pageNum, pageSize, status: 1 },
  })
  if (response.data.code === 200) {
    const data = response.data.data
    const records = (data?.records || []).map(mapArticleRecord)
    const total = data?.total ?? records.length
    return { records, total }
  }
  return { records: [], total: 0 }
}

export async function fetchTrendingArticles(limit = 6): Promise<ArticleListItem[]> {
  const response = await axios.get<ResultResponse<ArticleListItem[]>>('/api/articles/trending', {
    params: { limit },
  })
  if (response.data.code === 200) {
    return (response.data.data || []).map(mapArticleRecord)
  }
  return []
}

export async function fetchFeaturedArticles(limit = 5, offset = 0): Promise<ArticleListItem[]> {
  const response = await axios.get<ResultResponse<ArticleListItem[]>>('/api/articles/featured', {
    params: { limit, offset },
  })
  if (response.data.code === 200) {
    return (response.data.data || []).map(mapArticleRecord)
  }
  return []
}

function mapArticleRecord(record: any): ArticleListItem {
  return {
    id: record.id,
    title: record.title || '',
    subtitle: record.subtitle ?? null,
    summary: record.summary ?? null,
    coverImg: record.coverImg ?? null,
    viewCount: typeof record.viewCount === 'number' ? record.viewCount : 0,
    isTop: typeof record.isTop === 'number' ? record.isTop : record.isTop ? 1 : 0,
    categoryName: record.categoryName ?? record.category ?? null,
    tagNames: Array.isArray(record.tagNames) ? record.tagNames : [],
    createTime: record.createTime || '',
    updateTime: record.updateTime ?? null,
    status: typeof record.status === 'number' ? record.status : (record.status === '0' || record.status === 0) ? 0 : record.status ? Number(record.status) : 1,
    author: record.author ?? null,
  }
}

function extractRecords(response: any): { records: any[]; total: number } {
  const raw = response.data as any
  const payload = raw?.data ?? raw
  const records = Array.isArray(payload?.records)
    ? payload.records
    : Array.isArray(payload)
      ? payload
      : []
  const total = typeof payload?.total === 'number' ? payload.total : records.length
  return { records, total }
}

export async function fetchAdminArticles(pageNum = 1, pageSize = 6): Promise<{ articles: ArticleListItem[]; total: number }> {
  const res = await axios.get<ResultResponse<PageResponse<ArticleListItem>> | PageResponse<ArticleListItem>>(
    '/api/admin/articles',
    { params: { pageNum, pageSize }, headers: getAuthHeaders() },
  )
  const { records, total } = extractRecords(res)
  return { articles: records.map(mapArticleRecord), total }
}

export async function fetchArticleDetail(articleId: number, _useAuth = false, status?: number): Promise<ArticleDetail | null> {
  const params: Record<string, number> = {}
  if (status !== undefined) params.status = status
  const response = await axios.get<ResultResponse<ArticleDetail>>(`/api/articles/${articleId}`, { params })
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  return null
}

export async function fetchAdminArticleDetail(articleId: number, status?: number): Promise<ArticleDetail | null> {
  try {
    const params: Record<string, number> = {}
    if (status !== undefined) params.status = status
    const response = await axios.get<ResultResponse<ArticleDetail>>(`/api/articles/${articleId}`, { params })
    if (response.data.code === 200 && response.data.data) {
      return response.data.data
    }
  } catch {
    return null
  }
  return null
}

export async function createArticle(payload: ArticlePublishRequest): Promise<number> {
  const response = await axios.post<ResultResponse<number>>('/api/admin/articles', payload)
  if (response.data.code === 200 && response.data.data !== undefined) {
    return response.data.data
  }
  throw new Error(response.data.message || '文章创建失败')
}

export async function updateArticle(id: number, payload: ArticlePublishRequest): Promise<number> {
  const response = await axios.put<ResultResponse<number>>(`/api/admin/articles/${id}`, payload)
  if (response.data.code === 200 && response.data.data !== undefined) {
    return response.data.data
  }
  throw new Error(response.data.message || '文章更新失败')
}

export async function updateArticleField(id: number, fields: Record<string, any>): Promise<void> {
  await axios.put(`/api/articles/${id}`, fields)
}

export async function deleteArticle(articleId: number): Promise<void> {
  const response = await axios.delete<ResultResponse<null>>(`/api/admin/articles/${articleId}`)
  if (response.data.code !== 200) {
    throw new Error(response.data.message || '删除失败')
  }
}

export async function searchArticles(keyword: string, pageNum = 1, pageSize = 10): Promise<ArticleListItem[]> {
  const response = await axios.get<ResultResponse<PageResponse<ArticleListItem>>>('/api/articles/search', {
    params: { keyword, pageNum, pageSize },
  })
  if (response.data.code === 200) {
    const data = response.data.data
    const records = Array.isArray(data?.records) ? data.records : Array.isArray(data) ? data : []
    return records.map(mapArticleRecord)
  }
  return []
}

export function normalizeExpire(value: number | undefined | null): number | undefined {
  if (typeof value !== 'number' || Number.isNaN(value)) return undefined
  return value < 1_000_000_000_000 ? value * 1000 : value
}

export async function login(email: string, password: string): Promise<LoginData> {
  const response = await axios.post<ResultResponse<LoginData>>('/api/auth/login', {
    username: email,
    password,
  }, {
    withCredentials: true,
  })
  if (response.data.code !== 200) {
    throw new Error(response.data.message || 'Sign-in failed')
  }
  const loginData = response.data.data
  if (!loginData?.token || !loginData.user) {
    throw new Error('Invalid sign-in response format')
  }
  const fromApi = normalizeExpire(loginData.expire)
  if (fromApi) {
    loginData.expire = fromApi
  } else {
    const payload = parseJwt(loginData.token)
    if (payload && typeof payload.exp === 'number') {
      loginData.expire = normalizeExpire(payload.exp)!
    }
  }
  return loginData
}

export async function previewLogin(code: string): Promise<LoginData> {
  const response = await axios.post<ResultResponse<LoginData>>('/api/auth/preview-login', { code })
  if (response.data.code !== 200 || !response.data.data?.token) {
    throw new Error(response.data.message || 'Preview link is invalid or expired')
  }
  const loginData = response.data.data
  const fromApi = normalizeExpire(loginData.expire)
  if (fromApi) {
    loginData.expire = fromApi
  }
  return loginData
}

export interface PreviewLinkConfig {
  enabled: boolean
  code: string
}

export async function fetchPreviewLinkConfig(): Promise<PreviewLinkConfig> {
  const response = await axios.get<ResultResponse<PreviewLinkConfig>>('/api/auth/preview-link')
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  return {
    enabled: getStoredItem('previewLinkEnabled') !== 'false',
    code: getStoredItem('previewLinkCode') || 'nx_preview_2026',
  }
}

export async function updatePreviewLinkConfig(
  action: 'reset' | 'toggle',
  enabled?: boolean
): Promise<PreviewLinkConfig> {
  try {
    const response = await axios.post<ResultResponse<PreviewLinkConfig>>('/api/auth/preview-link/reset', {
      action,
      enabled,
    })
    if (response.data.code === 200 && response.data.data) {
      setStoredItem('previewLinkCode', response.data.data.code)
      setStoredItem('previewLinkEnabled', String(response.data.data.enabled))
      return response.data.data
    }
  } catch {
    // 后端未重启时本地降级生成
  }
  if (action === 'toggle' && typeof enabled === 'boolean') {
    setStoredItem('previewLinkEnabled', String(enabled))
    return {
      enabled,
      code: getStoredItem('previewLinkCode') || 'nx_preview_2026',
    }
  }
  const newCode = 'nx_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
  setStoredItem('previewLinkCode', newCode)
  setStoredItem('previewLinkEnabled', 'true')
  return { enabled: true, code: newCode }
}

export async function refreshToken(): Promise<RefreshTokenData> {
  const response = await axios.post<ResultResponse<RefreshTokenData>>(
    '/api/auth/refresh',
    {},
    {
      withCredentials: true,
    }
  )
  if (response.data.code !== 200) {
    throw new Error(response.data.message || 'Failed to refresh token')
  }
  const data = response.data.data
  if (!data?.token) throw new Error('Invalid token refresh response format')
  const normalized = normalizeExpire(data.expire)
  if (normalized) data.expire = normalized
  return data
}

export async function fetchUserProfile(silent = false): Promise<LoginUser | null> {
  const response = await axios.get<ResultResponse<LoginUser>>('/api/admin/user/info', silent ? { _silentForbidden: true } as any : undefined)
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  return null
}

export async function updateUserProfile(userId: string | number, payload: Record<string, any>): Promise<boolean> {
  const response = await axios.put<ResultResponse<any>>(`/api/admin/user/${userId}`, payload)
  return response.data.code === 200
}

export async function logout(): Promise<void> {
  await axios.post('/api/auth/logout', null, {
    withCredentials: true,
  })
}

export async function fetchComments(articleId: number): Promise<BackendCommentVO[]> {
  const url = articleId === 0 ? '/api/comment/list/guest-book' : `/api/comment/list/${articleId}`
  const response = await axios.get<ResultResponse<BackendCommentVO[]>>(url)
  if (response.data.code === 200) {
    return response.data.data || []
  }
  throw new Error(response.data.message || 'Failed to load comments')
}

export async function fetchPendingComments(silent = false): Promise<BackendCommentVO[]> {
  const response = await axios.get<ResultResponse<BackendCommentVO[]>>(
    '/api/comment/list/guest-book',
    { params: { status: 0 }, ...(silent ? { _silentForbidden: true } as any : {}) },
  )
  if (response.data.code === 200) {
    return response.data.data || []
  }
  throw new Error(response.data.message || '待审核评论加载失败')
}

export async function reviewComment(commentId: number, status: number): Promise<boolean> {
  const response = await axios.put<ResultResponse<boolean>>(
    '/api/admin/comment/review',
    null,
    { params: { commentId, status } },
  )
  return response.data.code === 200 && response.data.data === true
}

export async function deleteComment(commentId: number): Promise<boolean> {
  const response = await axios.delete<ResultResponse<boolean>>('/api/admin/comment/delete', {
    params: { commentId },
  })
  return response.data.code === 200 && response.data.data === true
}

export async function submitComment(body: CommentSubmitRequest): Promise<boolean> {
  const response = await axios.post<ResultResponse<void>>('/api/comment/publish', body)
  return response.data.code === 200
}

export async function uploadImage(formData: FormData): Promise<UploadImageData | null> {
  const response = await axios.post<ResultResponse<UploadImageData>>(
    '/api/image/upload/with-reference',
    formData,
  )
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  return null
}

export async function fetchImageList(params: ImageQueryDto = {}): Promise<PageResponse<ImageInfoVo>> {
  const response = await axios.get<ResultResponse<PageResponse<ImageInfoVo>>>(
    '/api/image/list',
    { params },
  )
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  return { records: [], total: 0, size: 0, current: 1, pages: 0 }
}

export async function fetchImageReference(imageId: string): Promise<ImageReferenceVo[]> {
  const response = await axios.get<ResultResponse<ImageReferenceVo[]>>(
    '/api/image/reference',
    { params: { imageId } },
  )
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  return []
}

export async function deleteImages(ids: number[]): Promise<ImageDeleteResultVo> {
  const response = await axios.delete<ResultResponse<ImageDeleteResultVo>>(
    '/api/image/delete',
    { data: { ids } },
  )
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  return { successCount: 0, failCount: 0, errorMessages: [] }
}

export async function fetchAnonymousUser(): Promise<{ anonymousId?: string; hasCommented?: boolean } | null> {
  const resp = await axios.get('/api/anonymous/user')
  const payload = resp.data && resp.data.data ? resp.data.data : resp.data
  return payload || null
}

export async function chatWithAI(payload: AIChatRequest): Promise<AIChatResponse> {
  const contextKey = payload.contextKey || 'generic'
  const rawContext = typeof payload.context === 'object' && payload.context !== null
    ? payload.context
    : {
        key: contextKey,
        payload: {
          title: payload.title || '',
          content: typeof payload.context === 'string' ? payload.context : '',
        },
      }

  const conversationId = payload.conversationId
  if (!conversationId) {
    const created = await createAIAssistantConversation({
      title: payload.title || 'New Chat',
      contextKey,
    })
    const nextConversationId = created.id || created.conversationId
    if (!nextConversationId) throw new Error('Failed to create conversation')
    payload.conversationId = nextConversationId
  }

  const response = await axios.post<ResultResponse<any>>(`/api/agent/chat/${payload.conversationId}`, {
    message: payload.message,
    action: payload.action,
    context: rawContext,
    stream: false,
  })
  const body = response.data
  if (body && typeof body === 'object' && 'code' in body && body.code !== 0 && body.code !== 200) {
    throw new Error('Service is temporarily busy. Please try again later.')
  }
  const raw = (('data' in body && body.data ? body.data : body) as unknown) as {
    content?: unknown
    candidates?: unknown
    action?: unknown
  }
  if (!raw || typeof raw.content !== 'string') {
    throw new Error('Service is temporarily busy. Please try again later.')
  }
  const allowedActions: AIChatAction[] = [
    'chat',
    'generate_title',
    'polish_text',
    'continue_write',
    'generate_summary',
    'check_typo',
    'generate_outline',
  ]
  const action = typeof raw.action === 'string' && allowedActions.includes(raw.action as AIChatAction)
    ? (raw.action as AIChatAction)
    : payload.action

  return {
    content: raw.content,
    candidates: Array.isArray(raw.candidates) ? raw.candidates : undefined,
    action,
  }
}

export async function createAIAssistantConversation(payload: AgentConversationCreateRequest): Promise<AgentConversationResponse> {
  const response = await axios.post<ResultResponse<AgentConversationResponse>>('/api/agent/conversations', payload)
  const body = response.data
  if (body && typeof body === 'object' && 'code' in body && body.code !== 0 && body.code !== 200) {
    throw new Error(body.message || 'Failed to create conversation')
  }
  return (body && typeof body === 'object' && 'data' in body ? body.data : body) as AgentConversationResponse
}

export async function fetchAIAssistantConversations(page = 1, pageSize = 20): Promise<{ records: AgentConversationListItem[]; total: number }> {
  const response = await axios.get<ResultResponse<any>>('/api/agent/conversations', {
    params: { page, pageSize },
  })
  const body = response.data
  const payload = body && typeof body === 'object' && 'data' in body ? body.data : body
  const records = Array.isArray(payload?.records) ? payload.records : []
  return {
    records: records as AgentConversationListItem[],
    total: typeof payload?.total === 'number' ? payload.total : records.length,
  }
}

export async function updateAIAssistantConversation(conversationId: string, title: string): Promise<boolean> {
  const response = await axios.put<ResultResponse<boolean>>(`/api/agent/chat/${conversationId}`, null, {
    params: { title },
  })
  const body = response.data
  if (body && typeof body === 'object' && 'code' in body && body.code !== 0 && body.code !== 200) {
    throw new Error(body.message || 'Failed to update conversation')
  }
  return typeof body.data === 'boolean' ? body.data : false
}

export async function deleteAIAssistantConversation(conversationId: string): Promise<boolean> {
  const response = await axios.delete<ResultResponse<boolean>>(`/api/agent/chat/${conversationId}`)
  const body = response.data
  if (body && typeof body === 'object' && 'code' in body && body.code !== 0 && body.code !== 200) {
    throw new Error(body.message || 'Failed to delete conversation')
  }
  return typeof body.data === 'boolean' ? body.data : false
}

export async function chatWithAIAssistantConversation(conversationId: string, payload: AgentChatRequestPayload): Promise<AIChatResponse> {
  const response = await axios.post<ResultResponse<AIChatResponse>>(`/api/agent/chat/${conversationId}`, payload)
  const body = response.data
  if (body && typeof body === 'object' && 'code' in body && body.code !== 0 && body.code !== 200) {
    throw new Error(body.message || 'Conversation request failed')
  }
  const raw = (body && typeof body === 'object' && 'data' in body ? body.data : body) as unknown as {
    content?: unknown
    candidates?: unknown
    action?: unknown
  }
  if (!raw || typeof raw.content !== 'string') {
    throw new Error('Service is temporarily busy. Please try again later.')
  }
  return {
    content: raw.content,
    candidates: Array.isArray(raw.candidates) ? raw.candidates : undefined,
    action: typeof raw.action === 'string' ? raw.action as AIChatAction : payload.action,
  }
}

export async function fetchAIAssistantConversationContext(conversationId: string): Promise<AgentMessageVo[]> {
  const response = await axios.get<ResultResponse<AgentMessageVo[]>>(`/api/agent/chat/${conversationId}`)
  const body = response.data
  if (body && typeof body === 'object' && 'code' in body && body.code !== 0 && body.code !== 200) {
    throw new Error(body.message || 'Failed to load conversation context')
  }
  return (body && typeof body === 'object' && 'data' in body ? body.data : body) as AgentMessageVo[]
}

/**
 * 获取用户的权限信息 (登录后调用，基于当前 token)
 */
export async function fetchUserPermissions(silent = false): Promise<UserPermissionInfo> {
  const response = await axios.get<ResultResponse<UserPermissionInfo>>(
    '/api/admin/role/user/permissions',
    silent ? { _silentForbidden: true } as any : undefined,
  )
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取用户权限失败')
}

export async function fetchRolesPage(
  current = 1,
  size = 10,
  keyword?: string,
): Promise<PageResponse<SysRole>> {
  const response = await axios.get<ResultResponse<PageResponse<SysRole>>>('/api/admin/role/page', {
    params: { current, size, keyword },
  })
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取角色列表失败')
}

export async function fetchRoleList(): Promise<SysRole[]> {
  const response = await axios.get<ResultResponse<SysRole[]>>('/api/admin/role/list')
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取角色列表失败')
}

export async function fetchRoleById(id: number): Promise<SysRole> {
  const response = await axios.get<ResultResponse<SysRole>>(`/api/admin/role/${id}`)
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取角色详情失败')
}

export async function createRole(role: Partial<SysRole>): Promise<SysRole> {
  const response = await axios.post<ResultResponse<SysRole>>('/api/admin/role', role)
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '创建角色失败')
}

export async function updateRole(role: Partial<SysRole>): Promise<SysRole> {
  const response = await axios.put<ResultResponse<SysRole>>('/api/admin/role', role)
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '更新角色失败')
}

export async function deleteRole(id: number): Promise<void> {
  const response = await axios.delete<ResultResponse<void>>(`/api/admin/role/${id}`)
  if (response.data.code !== 200) {
    throw new Error(response.data.message || '删除角色失败')
  }
}

export async function fetchUserRoles(userId: number | string): Promise<SysRole[]> {
  const response = await axios.get<ResultResponse<SysRole[]>>(`/api/admin/role/user/${encodeURIComponent(String(userId))}`)
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取用户角色失败')
}

export async function assignRolesToUser(userId: number | string, roleIds: number[]): Promise<void> {
  const uid = String(userId)
  if (!uid) throw new Error('无效用户ID')
  await updateUser(uid, { roleIds })
}

export async function fetchRolePermissionIds(roleId: number): Promise<number[]> {
  const response = await axios.get<ResultResponse<number[]>>(`/api/admin/role/${roleId}/permissions`)
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取角色权限失败')
}

export async function assignPermissionsToRole(roleId: number, permissionIds: number[]): Promise<void> {
  const response = await axios.post<ResultResponse<void>>(
    `/api/admin/role/${roleId}/permissions`,
    null,
    { params: { permissionIds: permissionIds.join(',') } },
  )
  if (response.data.code !== 200) {
    throw new Error(response.data.message || '分配权限失败')
  }
}

export async function fetchRoleUsersList(): Promise<RoleUserItem[]> {
  const response = await axios.get<ResultResponse<RoleUserItem[]>>('/api/admin/role/users')
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取用户列表失败')
}

export async function fetchPermissionPage(
  current = 1,
  size = 10,
  keyword?: string,
  permType?: number,
): Promise<PageResponse<SysPermission>> {
  const response = await axios.get<ResultResponse<PageResponse<SysPermission>>>('/api/admin/permission/page', {
    params: { current, size, keyword, permType },
  })
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取权限列表失败')
}

export async function fetchPermissionList(): Promise<SysPermission[]> {
  const response = await axios.get<ResultResponse<SysPermission[]>>('/api/admin/permission/list')
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取权限列表失败')
}

export async function fetchPermissionTree(query?: PermissionTreeQueryDto): Promise<PermissionTreeVO[]> {
  const params: Record<string, unknown> = {}
  if (query) {
    if (query.parentId !== undefined && query.parentId !== null) params.parentId = query.parentId
    if (query.permType !== undefined && query.permType !== null) params.permType = query.permType
    if (query.onlyEnabled !== undefined) params.onlyEnabled = query.onlyEnabled
  }
  const response = await axios.get<ResultResponse<PermissionTreeVO[]>>('/api/admin/permission/tree', { params })
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取权限树失败')
}

export async function fetchPermissionsByType(permType: number): Promise<SysPermission[]> {
  const response = await axios.get<ResultResponse<SysPermission[]>>(`/api/admin/permission/type/${permType}`)
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取指定类型权限失败')
}

export async function fetchPermissionById(id: number): Promise<SysPermission> {
  const response = await axios.get<ResultResponse<SysPermission>>(`/api/admin/permission/${id}`)
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取权限详情失败')
}

export async function createPermission(permission: Partial<SysPermission>): Promise<SysPermission> {
  const response = await axios.post<ResultResponse<SysPermission>>('/api/admin/permission', permission)
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '创建权限失败')
}

export async function updatePermission(permission: Partial<SysPermission>): Promise<SysPermission> {
  const response = await axios.put<ResultResponse<SysPermission>>('/api/admin/permission', permission)
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '更新权限失败')
}

export async function deletePermission(id: number): Promise<void> {
  const response = await axios.delete<ResultResponse<void>>(`/api/admin/permission/${id}`)
  if (response.data.code !== 200) {
    throw new Error(response.data.message || '删除权限失败')
  }
}

export async function fetchUsersPage(
  params: SysUserQueryDto,
): Promise<PageResponse<SysUser>> {
  const response = await axios.get<ResultResponse<PageResponse<SysUser>>>('/api/admin/user/page', { params })
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取用户列表失败')
}

export async function fetchUserList(keyword?: string): Promise<SysUser[]> {
  const response = await axios.get<ResultResponse<SysUser[]>>('/api/admin/user/list', { params: { keyword } })
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取用户列表失败')
}

export async function fetchUserById(id: number): Promise<SysUser> {
  const response = await axios.get<ResultResponse<SysUser>>(`/api/admin/user/${id}`)
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '获取用户详情失败')
}

export async function createUser(user: SysUserCreateRequest): Promise<SysUser> {
  const response = await axios.post<ResultResponse<SysUser>>('/api/admin/user', user)
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '创建用户失败')
}

export async function updateUser(userId: number | string, dto: SysUserUpdateRequest): Promise<SysUser> {
  const response = await axios.put<ResultResponse<SysUser>>(`/api/admin/user/${encodeURIComponent(String(userId))}`, dto)
  if (response.data.code === 200 && response.data.data) {
    return response.data.data
  }
  throw new Error(response.data.message || '更新用户失败')
}

export async function deleteUser(id: number): Promise<void> {
  const response = await axios.delete<ResultResponse<void>>(`/api/admin/user/${id}`)
  if (response.data.code !== 200) {
    throw new Error(response.data.message || '删除用户失败')
  }
}

export async function resetUserPassword(userId: number | string, newPassword?: string): Promise<void> {
  const parsedUserId = Number(userId)
  if (!Number.isFinite(parsedUserId)) {
    throw new Error('无效用户ID')
  }
  await updateUser(parsedUserId, { password: newPassword || undefined })
}

export async function toggleUserStatus(userId: number, status: number): Promise<void> {
  await updateUser(userId, { status })
}

import type {
  ArticleQueryDto,
  CategoryQueryDto,
  TagQueryDto,
  CommentQueryDto,
} from '../types/blog'

export async function fetchArticlesAdminPage(params: ArticleQueryDto): Promise<PageResponse<ArticleListItem>> {
  const response = await axios.get<ResultResponse<PageResponse<ArticleListItem>>>(
    '/api/admin/articles',
    { params, headers: getAuthHeaders() },
  )
  const payload = (response.data as any)?.data ?? response.data
  if (payload && typeof payload === 'object' && Array.isArray(payload.records)) {
    return {
      records: (payload.records || []).map(mapArticleRecord),
      total: typeof payload.total === 'number' ? payload.total : payload.records.length,
      size: typeof payload.size === 'number' ? payload.size : params.pageSize ?? 10,
      current: typeof payload.current === 'number' ? payload.current : params.pageNum ?? 1,
      pages: typeof payload.pages === 'number' ? payload.pages : 1,
    }
  }
  return { records: [], total: 0, size: params.pageSize ?? 10, current: params.pageNum ?? 1, pages: 0 }
}

export async function batchUpdateArticleStatus(ids: number[], status: number): Promise<void> {
  await Promise.all(ids.map((id) => axios.put(`/api/articles/${id}`, { status })))
}

export async function auditArticle(articleId: number, passed: boolean, remark?: string): Promise<void> {
  const status = passed ? 1 : 2
  const fields: Record<string, any> = { status }
  if (remark) fields.rejectRemark = remark
  await axios.put(`/api/articles/${articleId}`, fields)
}

export async function fetchCategoriesPage(params: CategoryQueryDto = {}): Promise<PageResponse<Category>> {
  const pageNum = params.pageNum ?? 1
  const pageSize = params.pageSize ?? 10
  const all = await fetchCategories()
  const filtered = params.keyword
    ? all.filter((c) => c.name.includes(params.keyword as string))
    : all
  filtered.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
  const total = filtered.length
  const start = (pageNum - 1) * pageSize
  const records = filtered.slice(start, start + pageSize)
  return {
    records,
    total,
    size: pageSize,
    current: pageNum,
    pages: Math.max(1, Math.ceil(total / pageSize)),
  }
}

export async function fetchTagsPage(params: TagQueryDto = {}): Promise<PageResponse<Tag>> {
  const pageNum = params.pageNum ?? 1
  const pageSize = params.pageSize ?? 10
  const response = await axios.get<ResultResponse<PageResponse<Tag>>>(
    '/api/tags/page',
    { params: { pageNum, pageSize, keyword: params.keyword } },
  )
  const payload = response.data?.data || response.data
  const records: any[] = Array.isArray(payload?.records) ? payload.records : []
  return {
    records: records.map((t: any) => ({
      id: t.id,
      name: t.name || t.label || String(t.id),
      color: t.color,
      articleCount: typeof t.articleCount === 'number' ? t.articleCount : undefined,
    })),
    total: typeof payload?.total === 'number' ? payload.total : records.length,
    size: typeof payload?.size === 'number' ? payload.size : pageSize,
    current: typeof payload?.current === 'number' ? payload.current : pageNum,
    pages: typeof payload?.pages === 'number' ? payload.pages : 1,
  }
}

export async function fetchCommentsPage(params: CommentQueryDto): Promise<PageResponse<BackendCommentVO>> {
  const pageNum = params.pageNum ?? 1
  const pageSize = params.pageSize ?? 10
  const status = params.status
  try {
    const guestBook = await axios.get<ResultResponse<BackendCommentVO[]>>(
      '/api/comment/list/guest-book',
      { params: status !== undefined ? { status } : undefined },
    )
    let records: BackendCommentVO[] = []
    if (guestBook.data.code === 200) {
      records = guestBook.data.data || []
    }
    if (params.keyword) {
      const kw = String(params.keyword).toLowerCase()
      records = records.filter((c: any) =>
        (c.nickname && String(c.nickname).toLowerCase().includes(kw))
        || (c.content && String(c.content).toLowerCase().includes(kw))
        || (c.email && String(c.email).toLowerCase().includes(kw))
      )
    }
    const total = records.length
    const start = (pageNum - 1) * pageSize
    return {
      records: records.slice(start, start + pageSize),
      total,
      size: pageSize,
      current: pageNum,
      pages: Math.max(1, Math.ceil(total / pageSize)),
    }
  } catch (e) {
    if (axios.isAxiosError(e) && (e.response?.status === 404 || !e.response)) {
      return { records: [], total: 0, size: pageSize, current: pageNum, pages: 1 }
    }
    throw e
  }
}

export async function batchReviewComments(ids: number[], status: number): Promise<void> {
  await Promise.all(ids.map((id) => reviewComment(id, status)))
}

export async function batchDeleteComments(ids: number[]): Promise<void> {
  await Promise.all(ids.map((id) => deleteComment(id)))
}

/* =========================================================================
   RAG 向量知识库管理接口
   ========================================================================= */

/**
 * 将指定文章切块向量化并加入知识库
 */
export async function indexArticleKnowledge(articleId: number): Promise<{ articleId: number; status: string }> {
  const res = await axios.post<ResultResponse<{ articleId: number; status: string }>>(
    `/api/admin/knowledge/index?articleId=${articleId}`
  )
  return res.data.data
}

/**
 * 全量重新索引所有已发布文章
 */
export async function indexAllArticlesKnowledge(): Promise<{ status: string }> {
  const res = await axios.post<ResultResponse<{ status: string }>>(
    '/api/admin/knowledge/index-all'
  )
  return res.data.data
}

/**
 * 从知识库中移除指定文章
 */
export async function removeArticleFromKnowledge(articleId: number): Promise<{ articleId: number; status: string }> {
  const res = await axios.delete<ResultResponse<{ articleId: number; status: string }>>(
    `/api/admin/knowledge/remove?articleId=${articleId}`
  )
  return res.data.data
}

/**
 * 刷新内存中的向量检索缓存
 */
export async function refreshKnowledgeCache(): Promise<{ status: string }> {
  const res = await axios.post<ResultResponse<{ status: string }>>(
    '/api/admin/knowledge/refresh'
  )
  return res.data.data
}

export interface KnowledgeStatsVo {
  chunkCounts: Record<string, number>
  totalChunks: number
  indexedArticleCount: number
  publishedArticleCount?: number
  totalArticleCount?: number
  embeddingProvider?: string
  embeddingModel?: string
  embeddingDimension?: number
}

/**
 * 获取知识库切片统计与每篇文章分块数
 */
export async function fetchKnowledgeStats(): Promise<KnowledgeStatsVo> {
  const res = await axios.get<ResultResponse<KnowledgeStatsVo>>(
    '/api/admin/knowledge/stats'
  )
  return res.data.data
}

/* =========================================================================
   AI 配额管理 (AI Quota Management) 接口
   ========================================================================= */

/**
 * 获取当前登录用户的月度 AI 配额状态
 */
export async function fetchMyAiQuota(): Promise<UserSelfQuota> {
  const res = await axios.get<ResultResponse<UserSelfQuota>>('/api/agent/quota')
  return res.data.data
}

/**
 * 后台：获取 AI 配额总览统计与趋势
 */
export async function fetchAiQuotaOverview(days = 7): Promise<AiQuotaOverview> {
  const res = await axios.get<ResultResponse<AiQuotaOverview>>('/api/admin/ai-quota/overview', {
    params: { days },
  })
  return res.data.data
}

/**
 * 后台：分页查询用户月度配额列表
 */
export async function fetchAdminUserQuotas(params: {
  pageNum?: number
  pageSize?: number
  keyword?: string
  status?: string
}): Promise<PageResponse<UserQuotaItem>> {
  const res = await axios.get<ResultResponse<PageResponse<UserQuotaItem>>>('/api/admin/ai-quota/users', {
    params,
  })
  return res.data.data
}

/**
 * 后台：调整指定用户月度配额
 */
export async function updateAdminUserQuota(
  userId: string,
  payload: UserQuotaUpdateRequest
): Promise<UserQuotaItem> {
  const res = await axios.put<ResultResponse<UserQuotaItem>>(
    `/api/admin/ai-quota/users/${encodeURIComponent(userId)}`,
    payload
  )
  return res.data.data
}

/**
 * 后台：重置指定用户当月已用 Token
 */
export async function resetAdminUserQuota(userId: string): Promise<UserQuotaItem> {
  const res = await axios.post<ResultResponse<UserQuotaItem>>(
    `/api/admin/ai-quota/users/${encodeURIComponent(userId)}/reset`
  )
  return res.data.data
}

/**
 * 后台：查询全部配额策略（含实时消耗）
 */
export async function fetchAdminAiPolicies(): Promise<AiQuotaPolicyItem[]> {
  const res = await axios.get<ResultResponse<AiQuotaPolicyItem[]>>('/api/admin/ai-quota/policies')
  return res.data.data || []
}

/**
 * 后台：新增模型配额策略
 */
export async function createAdminAiPolicy(payload: AiQuotaPolicyUpdateRequest): Promise<AiQuotaPolicyItem> {
  const res = await axios.post<ResultResponse<AiQuotaPolicyItem>>('/api/admin/ai-quota/policies', payload)
  return res.data.data
}

/**
 * 后台：更新配额策略（含总开关/熔断开关）
 */
export async function updateAdminAiPolicy(
  id: number,
  payload: AiQuotaPolicyUpdateRequest
): Promise<AiQuotaPolicyItem> {
  const res = await axios.put<ResultResponse<AiQuotaPolicyItem>>(
    `/api/admin/ai-quota/policies/${id}`,
    payload
  )
  return res.data.data
}

/**
 * 后台：分页查询 AI 调用审计日志
 */
export async function fetchAdminAiUsageLogs(params: {
  pageNum?: number
  pageSize?: number
  keyword?: string
  provider?: string
  model?: string
  status?: number | ''
  days?: number
}): Promise<PageResponse<AiUsageLogItem>> {
  const query: Record<string, string | number> = {
    pageNum: params.pageNum ?? 1,
    pageSize: params.pageSize ?? 20,
    days: params.days ?? 7,
  }
  if (params.keyword) query.keyword = params.keyword
  if (params.provider) query.provider = params.provider
  if (params.model) query.model = params.model
  if (params.status !== '' && params.status !== undefined && params.status !== null) {
    query.status = params.status
  }
  const res = await axios.get<ResultResponse<PageResponse<AiUsageLogItem>>>('/api/admin/ai-quota/logs', {
    params: query,
  })
  return res.data.data
}

/* =========================================================================
   量化实验室 (Quant Lab) 接口
   ========================================================================= */

export type StrategyType = 'ma-cross' | 'momentum' | 'rsi' | 'sentiment-dca' | 'custom'
export type ExecutionMode = 'next_open' | 'close'
export type PortfolioStrategyType = 'momentum-rotation' | 'all-weather' | 'custom-allocation'
export type MarketCode = 'CN' | 'HK' | 'US' | 'VN' | 'GLOBAL' | 'GOLD' | 'CRYPTO' | 'MACRO'
export type OverviewRange = '1d' | '1m' | '1y'
export type AuditStatus = 'significant' | 'moderate' | 'weak'

export interface QuantStrategy {
  id: number
  name: string
  type: StrategyType
  description: string
}

export interface IndexCatalogItem {
  symbol: string
  name: string
  market: MarketCode
  featured: boolean
  currency: string
  unit?: string | null
  sessionLabels: string[]
}

export interface IndexSparkPoint {
  time: string
  price: number
  avg?: number | null
}

export interface IndexCardSnapshot {
  symbol: string
  name: string
  market: MarketCode
  available: boolean
  error?: string | null
  source?: string | null
  tradeDate?: string | null
  price?: number | null
  prevClose?: number | null
  change?: number | null
  changePct?: number | null
  high?: number | null
  low?: number | null
  amplitude?: number | null
  unit?: string | null
  statusLabel?: string | null
  fixedRange?: number[] | null
  sessionLabels: string[]
  points: IndexSparkPoint[]
}

export interface MarketOverviewResponse {
  range: OverviewRange
  updatedAt: string
  indices: IndexCardSnapshot[]
  unavailableSymbols: string[]
}

export interface IndexKLineResponse {
  symbol: string
  name: string
  market: string
  available: boolean
  error?: string | null
  source?: string | null
  dates: string[]
  kline: [number, number, number, number][]
  volumes: number[]
  ma5: (number | null)[]
  ma20: (number | null)[]
  drawdowns: number[]
}

export interface BacktestRequest {
  symbol: string
  timeframe: string
  strategyType: StrategyType
  initialCapital: number
  positionRatio: number
  takeProfit: number
  stopLoss: number
  trailingStop?: number
  feeRate?: number
  executionMode?: ExecutionMode
  dcaIntervalDays?: number
  startDate: string
  endDate: string
}

export interface BacktestSummary {
  totalReturn: number
  annualReturn: number
  maxDrawdown: number
  sharpe: number
  calmar?: number
  winRate: number
  trades: number
  profitFactor: number
  totalFees?: number
  lastRunAt: string
  benchmarkReturn?: number
  excessReturn?: number
  symbolName?: string
  market?: string
  dataSource?: string
  actualStartDate?: string
  actualEndDate?: string
  strategyNote?: string
  sharpeTStat?: number
  probabilisticSharpePct?: number
  cvar95Pct?: number
  auditStatus?: AuditStatus
  auditLabel?: string
}

export interface CurvePoint {
  date: string
  value: number
}

export interface TradeRecord {
  id: number
  time: string
  side: 'BUY' | 'SELL'
  symbol: string
  price: number
  quantity: number
  pnl: number
  note: string
}

export interface BacktestResponse {
  summary: BacktestSummary
  equityCurve: CurvePoint[]
  drawdownCurve: CurvePoint[]
  benchmarkCurve?: CurvePoint[]
  trades: TradeRecord[]
}

export const DEFAULT_INDEX_CATALOG: IndexCatalogItem[] = [
  { symbol: 'SH000001', name: 'SSE Composite', market: 'CN', featured: true, currency: 'CNY', sessionLabels: ['09:30', '11:30/13:00', '15:00'] },
  { symbol: 'SZ399006', name: 'ChiNext', market: 'CN', featured: true, currency: 'CNY', sessionLabels: ['09:30', '11:30/13:00', '15:00'] },
  { symbol: 'SH000300', name: 'CSI 300', market: 'CN', featured: true, currency: 'CNY', sessionLabels: ['09:30', '11:30/13:00', '15:00'] },
  { symbol: 'SH000688', name: 'STAR 50', market: 'CN', featured: true, currency: 'CNY', sessionLabels: ['09:30', '11:30/13:00', '15:00'] },
  { symbol: 'CSI930955', name: 'Dividend Low Vol 100', market: 'CN', featured: true, currency: 'CNY', sessionLabels: ['09:30', '11:30/13:00', '15:00'] },
  { symbol: 'HSTECH', name: 'Hang Seng Tech', market: 'HK', featured: true, currency: 'HKD', sessionLabels: ['09:30', '12:00/13:00', '16:00'] },
  { symbol: 'IXIC', name: 'Nasdaq Composite', market: 'US', featured: true, currency: 'USD', sessionLabels: ['09:30', '12:45', '16:00 ET'] },
  { symbol: 'NDX', name: 'Nasdaq 100', market: 'US', featured: true, currency: 'USD', sessionLabels: ['09:30', '12:45', '16:00 ET'] },
  { symbol: 'SPX', name: 'S&P 500', market: 'US', featured: true, currency: 'USD', sessionLabels: ['09:30', '12:45', '16:00 ET'] },
  { symbol: 'VNINDEX', name: 'VN-Index', market: 'VN', featured: true, currency: 'VND', sessionLabels: ['10:00', '12:30/14:00', '15:45'] },
  { symbol: 'US10Y', name: 'US 10Y Treasury Yield', market: 'MACRO', featured: true, currency: 'USD', unit: '%', sessionLabels: ['08:20', '12:00', '15:00 ET'] },
  { symbol: 'SHGOLD', name: 'Shanghai Gold Au99.99', market: 'GOLD', featured: true, currency: 'CNY', unit: 'CNY/g', sessionLabels: ['20:00', '09:00', '15:30'] },
  { symbol: 'XAUUSD', name: 'Spot Gold XAU/USD', market: 'GOLD', featured: true, currency: 'USD', unit: 'USD/oz', sessionLabels: ['00:00', '12:00', '24:00'] },
  { symbol: 'BTCUSD', name: 'Bitcoin CME', market: 'CRYPTO', featured: true, currency: 'USD', unit: 'USD', sessionLabels: ['06:00', '14:00', '24:00'] },
  { symbol: 'FNG', name: 'Fear & Greed Index', market: 'MACRO', featured: true, currency: 'IDX', unit: '/100', sessionLabels: ['30D', 'Neutral 50', 'Latest'] },
  { symbol: 'VIX', name: 'VIX Volatility Index', market: 'MACRO', featured: true, currency: 'IDX', sessionLabels: ['09:30', '12:45', '16:00 ET'] },
  { symbol: 'SH000905', name: 'CSI 500', market: 'CN', featured: false, currency: 'CNY', sessionLabels: ['09:30', '11:30/13:00', '15:00'] },
]

/**
 * 获取系统支持的量化策略列表
 */
export async function fetchQuantStrategies(): Promise<QuantStrategy[]> {
  const res = await axios.get<ResultResponse<QuantStrategy[]>>('/api/quant/strategies')
  return res.data.data || []
}

/**
 * 获取核心指数分时/阶段看板（A股 + 恒生科技 + 美股）
 */
export async function fetchQuantMarketsOverview(
  range: OverviewRange = '1d',
  force = false,
): Promise<MarketOverviewResponse> {
  const res = await axios.get<ResultResponse<MarketOverviewResponse>>('/api/quant/markets/overview', {
    params: { range, force },
  })
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || 'Failed to load market overview')
}

export interface MarketCardRefreshResponse {
  card: IndexCardSnapshot
  updatedAt: string
}

/**
 * 单标的卡片刷新（悬停单卡刷新，仅抓取指定标的并回填缓存）
 */
export async function fetchQuantMarketCard(
  symbol: string,
  range: OverviewRange = '1d',
  force = true,
): Promise<MarketCardRefreshResponse> {
  const res = await axios.get<ResultResponse<MarketCardRefreshResponse>>(
    `/api/quant/markets/card/${encodeURIComponent(symbol)}`,
    { params: { range, force } },
  )
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || 'Failed to refresh instrument quote')
}

/**
 * 获取指定指数的历史 K 线与均线数据
 */
export async function fetchQuantIndexKLine(
  symbol: string,
  startDate: string,
  endDate: string,
  timeframe = '1D',
): Promise<IndexKLineResponse> {
  const res = await axios.get<ResultResponse<IndexKLineResponse>>(
    `/api/quant/kline/${encodeURIComponent(symbol)}`,
    { params: { start_date: startDate, end_date: endDate, timeframe } },
  )
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || 'Failed to load K-line series')
}

/**
 * 运行策略回测并获取净值与回撤曲线及成交记录
 */
export async function runQuantBacktest(payload: BacktestRequest): Promise<BacktestResponse> {
  const res = await axios.post<ResultResponse<BacktestResponse>>('/api/quant/backtest/run', payload)
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || 'Backtest execution failed')
}

export interface PortfolioBacktestRequest {
  strategyType: PortfolioStrategyType
  symbols: string[]
  initialCapital: number
  startDate: string
  endDate: string
  rebalanceDays: number
  lookbackDays: number
  topN: number
  trendFilterMa: number
  cashYieldPct: number
  defensiveRatio: number
  stockRatio?: number
  bondRatio?: number
  goldRatio?: number
  cashRatio?: number
  bondYieldPct?: number
  feeRate: number
  benchmarkSymbol: string
}

export interface PortfolioSummary {
  strategyType: PortfolioStrategyType
  strategyName: string
  totalReturn: number
  annualReturn: number
  benchmarkReturn: number
  benchmarkName: string
  excessReturn: number
  maxDrawdown: number
  sharpe: number
  calmar: number
  annualVolatility: number
  totalRebalances: number
  totalFees: number
  avgCashRatio: number
  actualStartDate: string
  actualEndDate: string
  lastRunAt: string
  strategyNote: string
  sharpeTStat?: number
  probabilisticSharpePct?: number
  cvar95Pct?: number
  auditStatus?: AuditStatus
  auditLabel?: string
}

export interface PortfolioHoldingItem {
  symbol: string
  name: string
  market: string
  weight: number
  momentumPct?: number | null
  volatilityPct?: number | null
  aboveTrend?: boolean | null
  price?: number | null
  signal: string
}

export interface PortfolioWeightSnapshot {
  date: string
  weights: Record<string, number>
}

export interface PortfolioTradeRecord {
  id: number
  date: string
  side: 'BUY' | 'SELL'
  symbol: string
  name: string
  price: number
  amount: number
  targetWeight: number
  note: string
}

export interface PortfolioBacktestResponse {
  summary: PortfolioSummary
  equityCurve: CurvePoint[]
  benchmarkCurve: CurvePoint[]
  drawdownCurve: CurvePoint[]
  weightsHistory: PortfolioWeightSnapshot[]
  currentHoldings: PortfolioHoldingItem[]
  assetNames: Record<string, string>
  trades: PortfolioTradeRecord[]
}

/**
 * 运行跨市场多资产组合策略回测
 */
export async function runQuantPortfolioBacktest(
  payload: PortfolioBacktestRequest,
): Promise<PortfolioBacktestResponse> {
  const res = await axios.post<ResultResponse<PortfolioBacktestResponse>>('/api/quant/portfolio/backtest', payload)
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || 'Portfolio backtest failed')
}

/**
 * 保存/收藏当前策略配置
 */
export async function saveQuantStrategy(payload: BacktestRequest & { name?: string }): Promise<any> {
  const res = await axios.post<ResultResponse<any>>('/api/quant/strategy', payload)
  return res.data.data
}

/**
 * 获取可用标的与周期选项
 */
export async function fetchQuantSymbols(): Promise<{
  catalog: IndexCatalogItem[]
  symbols: string[]
  timeframes: string[]
}> {
  const res = await axios.get<ResultResponse<{
    catalog?: IndexCatalogItem[]
    symbols: string[]
    timeframes: string[]
  }>>('/api/quant/symbols')
  const data = res.data.data
  if (data) {
    return {
      catalog: data.catalog?.length ? data.catalog : DEFAULT_INDEX_CATALOG,
      symbols: data.symbols?.length ? data.symbols : DEFAULT_INDEX_CATALOG.map(i => i.symbol),
      timeframes: data.timeframes?.length ? data.timeframes : ['1D', '1W', '1M'],
    }
  }
  return {
    catalog: DEFAULT_INDEX_CATALOG,
    symbols: DEFAULT_INDEX_CATALOG.map(i => i.symbol),
    timeframes: ['1D', '1W', '1M'],
  }
}
// ═══ SWCS 安睡复利系统接口 ═══

export interface PoolItem {
  symbol: string
  name: string
  market: 'SH' | 'SZ' | 'HK'
}

export interface CandidatePool {
  coreStocks: PoolItem[]
  etfPool: PoolItem[]
  hkStocks?: PoolItem[]
}

export interface SWCSBacktestRequest {
  initialCapital: number
  startDate: string
  endDate: string
  rebalanceFreq: 'monthly' | 'quarterly'
  stockPool: string[]
  etfPool: string[]
  hkPool: string[]
  maxSinglePosition: number
  maxSectorPosition: number
  cooldownDays: number
}

export interface SWCSSummary {
  totalReturn: number
  annualReturn: number
  maxDrawdown: number
  sharpe: number
  calmar: number
  winRate: number
  currentERP: number
  currentAllocation: Record<string, number>
  vsCsi300: number
  totalRebalances: number
  guardrailTriggers: number
  lastRunAt: string
}

export interface AllocationSnapshot {
  date: string
  erp: number
  stockRatio: number
  bondRatio: number
  cashRatio: number
  action: string
}

export interface FactorScoreResult {
  symbol: string
  name: string
  market: string
  totalScore: number
  roeScore: number
  fcfScore: number
  valuationScore: number
  dividendScore: number
  pegScore: number
  recommendation: string
  details: Record<string, any>
}

export interface SWCSTradeRecord {
  id: number
  date: string
  action: string
  symbol: string
  name: string
  price: number
  amount: number
  shares: number
  reason: string
}

export interface GuardrailEvent {
  date: string
  type: string
  level: 'info' | 'warning' | 'critical'
  message: string
  action: string
}

export interface SWCSBacktestResponse {
  summary: SWCSSummary
  equityCurve: CurvePoint[]
  drawdownCurve: CurvePoint[]
  benchmarkCurve: CurvePoint[]
  allocationHistory: AllocationSnapshot[]
  factorScores: FactorScoreResult[]
  trades: SWCSTradeRecord[]
  guardrailEvents: GuardrailEvent[]
}

export interface MarketOverview {
  csi300PE: number
  csi300PEPercentile: number
  csi300PB: number
  csi300PBPercentile: number
  treasuryYield10Y: number
  erp: number
  erpSignal: string
  marketTemp: string
  updatedAt: string
}

export async function fetchSWCSPool(): Promise<CandidatePool> {
  const res = await axios.get<ResultResponse<CandidatePool>>('/api/quant/swcs/pool')
  return res.data.data
}

export async function fetchSWCSMarketOverview(): Promise<MarketOverview> {
  const res = await axios.get<ResultResponse<MarketOverview>>('/api/quant/swcs/market-overview')
  return res.data.data
}

export async function fetchSWCSFactorScore(symbol: string): Promise<FactorScoreResult> {
  const res = await axios.get<ResultResponse<FactorScoreResult>>(`/api/quant/swcs/factor/${symbol}`)
  return res.data.data
}

export async function runSWCSBacktest(payload: SWCSBacktestRequest): Promise<SWCSBacktestResponse> {
  const res = await axios.post<ResultResponse<SWCSBacktestResponse>>('/api/quant/swcs/backtest', payload)
  return res.data.data
}

export interface KLineResponse {
  dates: string[];
  kline: [number, number, number, number][]; // [open, close, low, high]
  volumes: number[];
  benchPct: number[];
  drawdowns: number[];
}

export async function fetchAssetKLine(symbol: string, startDate: string, endDate: string): Promise<KLineResponse> {
  const res = await axios.get<ResultResponse<KLineResponse> | KLineResponse>(`/api/quant/swcs/kline/${symbol}?start_date=${startDate}&end_date=${endDate}`)
  const payload = (res.data as any)?.data ?? res.data
  return payload
}

export type RiskProfile = 'conservative' | 'balanced' | 'aggressive'

export interface SWCSAllocationPlanRequest {
  totalAssets: number
  currentStock: number
  currentBond: number
  currentGold: number
  currentCash: number
  riskProfile: RiskProfile
}

export interface SWCSBucketPlan {
  key: 'stock' | 'bond' | 'gold' | 'cash'
  label: string
  currentPct: number
  targetPct: number
  deltaPct: number
  currentAmount: number
  targetAmount: number
  deltaAmount: number
  action: '加仓' | '减仓' | '维持'
  instruments: string[]
  rationale: string
}

export interface SWCSLiveSignals {
  erp: number
  csi300PE: number
  cn10yYield: number
  erpSignal: string
  us10yYield?: number | null
  fngScore?: number | null
  fngLabel?: string | null
  vixValue?: number | null
  goldTrend: string
}

export interface SWCSAllocationPlanResponse {
  sleepWellScore: number
  riskStatus: string
  headline: string
  rebalanceNeeded: boolean
  totalAssets: number
  riskProfile: RiskProfile
  signals: SWCSLiveSignals
  buckets: SWCSBucketPlan[]
  executionSteps: string[]
  updatedAt: string
}

/**
 * 基于用户当前股/债/黄金/现金配置与实时宏观信号生成 SWCS 安睡方案
 */
export async function generateSWCSAllocationPlan(
  payload: SWCSAllocationPlanRequest,
): Promise<SWCSAllocationPlanResponse> {
  const res = await axios.post<ResultResponse<SWCSAllocationPlanResponse>>('/api/quant/swcs/allocation-plan', payload)
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || 'Failed to generate SWCS allocation plan')
}

// ════════════════════════════════════════════════════════════════
// 付鹏「小红书指数 · 散户破圈情绪雷达」
// ════════════════════════════════════════════════════════════════

export type XhsAssetKey = 'ALL' | 'US' | 'GOLD' | 'CRYPTO' | 'CN' | 'HK'
export type XhsTrackedAssetKey = 'US' | 'GOLD' | 'CRYPTO' | 'CN' | 'HK'
export type XhsZone = '冰点冷清' | '理性温和' | '破圈升温' | '擦鞋童警报'
export type XhsPolarity = 'euphoria' | 'neutral' | 'panic'

export interface XhsAssetHeat {
  assetKey: XhsTrackedAssetKey
  name: string
  symbol: string
  score: number
  zone: XhsZone
  etfCode?: string | null
  etfName?: string | null
  etfPremiumPct?: number | null
  momentumStretchPct?: number | null
  hotSearchHits: number
  drivers: string[]
  available: boolean
}

export interface XhsDimensionBreakdown {
  key: 'etf_premium' | 'social_buzz' | 'market_stretch' | 'global_sentiment'
  label: string
  score: number
  weight: number
  detail: string
  source: string
}

export interface XhsHotTopic {
  platform:
    | '微博热搜'
    | '百度热搜'
    | '头条热榜'
    | 'Google US'
    | 'Google 财经'
    | 'Hacker News'
    | 'CoinGecko'
    | 'App Store US'
    | 'App Store CN'
    | 'ApeWisdom'
    | 'Wikipedia'
  title: string
  matchedAsset: string
  rank: number
  polarity: XhsPolarity
  region?: 'CN' | 'GLOBAL'
}

export interface XhsCheckinItem {
  id: number
  createdAt: string
  dateKey: string
  assetKey: XhsAssetKey
  assetLabel: string
  heatLevel: number
  score: number
  observation: string
  tags: string[]
  objectiveScoreAtTime?: number | null
}

export interface XhsCheckinCreateRequest {
  assetKey: XhsAssetKey
  heatLevel: number
  observation: string
  tags: string[]
}

export interface XhsHistoryPoint {
  date: string
  objectiveScore: number
  compositeScore: number
  etfPremiumAvg?: number | null
  cryptoFng?: number | null
  cnnFng?: number | null
  checkinScore?: number | null
  checkinNote?: string | null
}

export interface XhsOverviewResponse {
  compositeScore: number
  objectiveScore: number
  subjectiveScore?: number | null
  subjectiveWeight: number
  zone: XhsZone
  contrarianAction: string
  swcsHint: string
  dimensions: XhsDimensionBreakdown[]
  assets: XhsAssetHeat[]
  hotTopics: XhsHotTopic[]
  history: XhsHistoryPoint[]
  checkins: XhsCheckinItem[]
  updatedAt: string
  sources: string[]
}

export async function fetchXhsSentimentOverview(force = false): Promise<XhsOverviewResponse> {
  const res = await axios.get<ResultResponse<XhsOverviewResponse>>('/api/quant/xhs-index/overview', {
    params: { force },
  })
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || 'Failed to load retail sentiment radar')
}

export async function createXhsCheckin(payload: XhsCheckinCreateRequest): Promise<XhsCheckinItem> {
  const res = await axios.post<ResultResponse<XhsCheckinItem>>('/api/quant/xhs-index/checkins', payload)
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || 'Failed to submit sentiment check-in')
}

export async function deleteXhsCheckin(checkinId: number): Promise<boolean> {
  const res = await axios.delete<ResultResponse<boolean>>(`/api/quant/xhs-index/checkins/${checkinId}`)
  return res.data.code === 200 && res.data.data === true
}

/* =========================================================================
   场外基金赔率择时引擎 (Off-Exchange Fund Timing)
   ========================================================================= */

export type TimingThresholdMode = 'adaptive' | 'strict'
export type PeakWindowMode = 'smart_6_12m' | '6m' | '12m'
export type FundSignalLevel = 'strong_buy' | 'accumulate' | 'hold' | 'take_profit' | 'exit_warn'
export type VolatilityTier = 'high' | 'medium' | 'low'

export interface FundUserOverride {
  fundKey: string
  buyDrawdownPct?: number | null
  targetProfitMinPct?: number | null
  targetProfitMaxPct?: number | null
  maxToleratedDrawdownPct?: number | null
  holdingReturnPct?: number | null
}

export interface FundTimingRequest {
  mode?: TimingThresholdMode
  peakWindow?: PeakWindowMode
  strictBuyDrawdownPct?: number
  targetProfitMinPct?: number
  targetProfitMaxPct?: number
  maxToleratedDrawdownPct?: number
  overrides?: FundUserOverride[]
  force?: boolean
}

export interface FundTimingItem {
  fundKey: string
  name: string
  category: string
  benchmarkSymbol: string
  benchmarkName: string
  referenceFundCode?: string | null
  benchmarkNote?: string | null
  volatilityTier: VolatilityTier
  available: boolean
  error?: string | null
  dataSource?: string | null
  tradeDate?: string | null

  currentPrice?: number | null
  effectivePeakPrice?: number | null
  effectivePeakDate?: string | null
  daysSincePeak?: number | null
  peakSourceWindow: string
  drawdownFromPeakPct: number
  drawdown6mPct: number
  drawdown12mPct: number
  upsideToPeakPct: number
  troughPrice?: number | null
  troughDate?: string | null
  reboundFromTroughPct: number
  rangePositionPct: number
  percentile1y: number
  ma20DistPct: number
  ma60DistPct: number
  rsi14: number
  annualVolatilityPct: number
  recent5dReturnPct: number
  etfPremiumPct?: number | null
  sentimentNote?: string | null

  buyDrawdownThresholdPct: number
  targetProfitMinPct: number
  targetProfitMaxPct: number
  maxToleratedDrawdownPct: number
  drawdownProgressPct: number
  oddsScore: number
  signal: FundSignalLevel
  signalLabel: string
  stabilizingStatus: string
  actionHint: string
  rationale: string
  holdingReturnPct?: number | null
  personalAdvice?: string | null
  suggestedMaxPositionPct?: number
  monthlyCvar95Pct?: number
  sparkline: number[]
}

export interface PolicyHeadline {
  title: string
  source: string
  time: string
}

export interface OpportunityItem {
  fundKey: string
  name: string
  category: string
  benchmarkSymbol: string
  benchmarkName: string
  referenceHint: string
  volatilityTier: VolatilityTier
  available: boolean
  currentPrice?: number | null
  drawdownFromPeakPct: number
  upsideToPeakPct: number
  reboundFromTroughPct: number
  buyDrawdownThresholdPct: number
  peakSourceWindow: string
  ma20DistPct: number
  rsi14: number
  percentile1y: number
  oddsScore: number
  opportunityScore: number
  suggestedMaxPositionPct: number
  monthlyCvar95Pct: number
  signal: FundSignalLevel
  signalLabel: string
  stabilizingStatus: string
  actionHint: string
  policyTone: 'bullish' | 'neutral' | 'cautious'
  policyTag: string
  policyHeadlines: PolicyHeadline[]
  aiReason?: string | null
  sparkline: number[]
}

export interface OpportunityRadarPayload {
  topPicks: OpportunityItem[]
  allCandidates: OpportunityItem[]
  qualifiedCount: number
  newsCount: number
  newsSources: string[]
  aiEnhanced: boolean
  emptyHint?: string | null
  updatedAt: string
}

export interface FundTimingSummary {
  totalFunds: number
  availableCount: number
  buyCount: number
  strongBuyCount: number
  accumulateCount: number
  holdCount: number
  takeProfitCount: number
  exitWarnCount: number
  hottestOpportunity?: string | null
  headline: string
}

export interface FundTimingResponse {
  mode: TimingThresholdMode
  peakWindow: PeakWindowMode
  updatedAt: string
  summary: FundTimingSummary
  funds: FundTimingItem[]
  opportunityRadar?: OpportunityRadarPayload | null
}

export async function analyzeFundTiming(payload: FundTimingRequest = {}): Promise<FundTimingResponse> {
  const res = await axios.post<ResultResponse<FundTimingResponse>>('/api/quant/fund-timing/analyze', payload)
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || 'Failed to load fund timing analysis')
}

export async function searchTripHotels(payload: TripHotelSearchRequest): Promise<TripHotelSearchVO> {
  try {
    const res = await axios.post<ResultResponse<TripHotelSearchVO>>('/api/trip/hotels', payload, {
      timeout: 18000,
    })
    if (res.data.code === 200 && res.data.data) {
      return res.data.data
    }
    throw new Error(res.data.message || 'Hotel search failed. Please try again later.')
  } catch (err: any) {
    if (axios.isAxiosError(err)) {
      const serverMsg = (err.response?.data as any)?.message
      if (serverMsg) throw new Error(serverMsg)
    }
    throw err instanceof Error ? err : new Error('Hotel search failed. Please try again later.')
  }
}

export async function generateTripPlan(payload: TripPlanRequest): Promise<TripPlanVO> {
  try {
    const res = await axios.post<ResultResponse<TripPlanVO>>('/api/trip/generate', payload, {
      timeout: 65000,
    })
    if (res.data.code === 200 && res.data.data) {
      return res.data.data
    }
    throw new Error(res.data.message || 'Failed to generate itinerary. Please try again later.')
  } catch (err: any) {
    if (axios.isAxiosError(err)) {
      const serverMsg = (err.response?.data as any)?.message
      if (serverMsg) throw new Error(serverMsg)
      if (err.code === 'ECONNABORTED') {
        throw new Error('Request timed out. Try fewer trip days or retry in a moment.')
      }
    }
    throw err instanceof Error ? err : new Error('Failed to generate itinerary. Please try again later.')
  }
}

export async function fetchTripQuota(): Promise<TripQuotaVO> {
  const res = await axios.get<ResultResponse<TripQuotaVO>>('/api/trip/quota')
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  return {
    mode: 'guest',
    dailyLimit: 5,
    used: 0,
    remaining: 5,
    refineDailyLimit: 15,
    refineUsed: 0,
    refineRemaining: 15,
  }
}

export async function replaceTripStop(payload: TripReplaceStopRequest): Promise<TripReplaceStopVO> {
  try {
    const res = await axios.post<ResultResponse<TripReplaceStopVO>>('/api/trip/replace-stop', payload, {
      timeout: 35000,
    })
    if (res.data.code === 200 && res.data.data) {
      return res.data.data
    }
    throw new Error(res.data.message || 'Failed to swap stop. Please try again.')
  } catch (err: any) {
    if (axios.isAxiosError(err)) {
      const serverMsg = (err.response?.data as any)?.message
      if (serverMsg) throw new Error(serverMsg)
    }
    throw err instanceof Error ? err : new Error('Failed to swap stop. Please try again.')
  }
}

export async function insertTripStop(payload: TripInsertStopRequest): Promise<TripInsertResultVO> {
  try {
    const res = await axios.post<ResultResponse<TripInsertResultVO>>('/api/trip/insert-stop', payload, {
      timeout: 65000,
    })
    if (res.data.code === 200 && res.data.data) {
      return res.data.data
    }
    throw new Error(res.data.message || 'Failed to re-route itinerary. Please try again.')
  } catch (err: any) {
    if (axios.isAxiosError(err)) {
      const serverMsg = (err.response?.data as any)?.message
      if (serverMsg) throw new Error(serverMsg)
    }
    throw err instanceof Error ? err : new Error('Failed to re-route itinerary. Please try again.')
  }
}

export async function createTripShare(plan: TripPlanVO): Promise<TripShareVO> {
  try {
    const res = await axios.post<ResultResponse<TripShareVO>>('/api/trip/share', plan, {
      timeout: 15000,
    })
    if (res.data.code === 200 && res.data.data) {
      return res.data.data
    }
    throw new Error(res.data.message || 'Failed to create share link')
  } catch (err: any) {
    if (axios.isAxiosError(err)) {
      const serverMsg = (err.response?.data as any)?.message
      if (serverMsg) throw new Error(serverMsg)
    }
    throw err instanceof Error ? err : new Error('Failed to create share link')
  }
}

export async function fetchTripShare(shareId: string): Promise<TripShareVO> {
  try {
    const res = await axios.get<ResultResponse<TripShareVO>>(`/api/trip/share/${encodeURIComponent(shareId)}`)
    if (res.data.code === 200 && res.data.data) {
      return res.data.data
    }
    throw new Error(res.data.message || 'Shared trip not found or expired')
  } catch (err: any) {
    if (axios.isAxiosError(err)) {
      const serverMsg = (err.response?.data as any)?.message
      if (serverMsg) throw new Error(serverMsg)
    }
    throw err instanceof Error ? err : new Error('Shared trip not found or expired')
  }
}

// ════════════════════════════════════════════════════════════════
// 私房点菜小馆 (Hidden Mobile H5 Mini-App)
// ════════════════════════════════════════════════════════════════

export interface KitchenDish {
  id: number
  name: string
  category: string
  description?: string | null
  imageUrl?: string | null
  tags?: string | null
  spiceLevel: number
  prepMinutes: number
  isSoldOut: number
  isFeatured: number
  sortOrder: number
  orderCount: number
}

export interface KitchenMenuVO {
  shopName: string
  shopNotice: string
  isOpen: boolean
  requiresAccessCode: boolean
  unlocked: boolean
  isChef: boolean
  categories: string[]
  dishes: KitchenDish[]
}

export interface KitchenOrderItem {
  dishId?: number | null
  name: string
  quantity: number
  note?: string | null
}

export interface KitchenOrderVO {
  id: number
  orderNo: string
  guestName: string
  mealTime: string
  tasteTags: string[]
  wishDish?: string | null
  remark?: string | null
  items: KitchenOrderItem[]
  totalCount: number
  status: number
  statusLabel: string
  barkNotified: number
  chefReply?: string | null
  guestRating?: number | null
  guestFeedback?: string | null
  createTime: string
}

export interface KitchenOrderCreateRequest {
  guestName: string
  mealTime?: string
  tasteTags?: string[]
  wishDish?: string
  remark?: string
  guestBarkUrl?: string
  targetBarkUrl?: string
  items: KitchenOrderItem[]
}

export interface KitchenDishSaveRequest {
  name: string
  category: string
  description?: string
  imageUrl?: string
  tags?: string
  spiceLevel?: number
  prepMinutes?: number
  isSoldOut?: number
  isFeatured?: number
  sortOrder?: number
}

export interface KitchenSettingsVO {
  shopName: string
  shopNotice: string
  isOpen: boolean
  barkUrl: string
  barkConfigured: boolean
  partnerBarkUrl: string
  partnerBarkConfigured: boolean
  accessCode: string
}

export interface KitchenSettingsSaveRequest {
  shopName?: string
  shopNotice?: string
  isOpen?: boolean
  barkUrl?: string
  partnerBarkUrl?: string
  accessCode?: string
}

function buildKitchenHeaders(accessKey?: string) {
  return accessKey && accessKey.trim()
    ? { 'X-Kitchen-Key': accessKey.trim() }
    : undefined
}

export async function fetchKitchenMenu(accessKey?: string): Promise<KitchenMenuVO> {
  const res = await axios.get<ResultResponse<KitchenMenuVO>>('/api/kitchen/menu', {
    headers: buildKitchenHeaders(accessKey),
    params: accessKey && accessKey.trim() ? { key: accessKey.trim() } : undefined,
  })
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || '菜单加载失败，请稍后重试')
}

export async function createKitchenOrder(
  payload: KitchenOrderCreateRequest,
  accessKey?: string,
): Promise<KitchenOrderVO> {
  try {
    const res = await axios.post<ResultResponse<KitchenOrderVO>>('/api/kitchen/orders', payload, {
      headers: buildKitchenHeaders(accessKey),
    })
    if (res.data.code === 200 && res.data.data) {
      return res.data.data
    }
    throw new Error(res.data.message || '下单失败，请稍后重试')
  } catch (err: any) {
    if (axios.isAxiosError(err)) {
      const msg = (err.response?.data as any)?.message
      if (msg) throw new Error(msg)
    }
    throw err instanceof Error ? err : new Error('下单失败，请稍后重试')
  }
}

export async function fetchRecentKitchenOrders(accessKey?: string): Promise<KitchenOrderVO[]> {
  const res = await axios.get<ResultResponse<KitchenOrderVO[]>>('/api/kitchen/orders/recent', {
    headers: buildKitchenHeaders(accessKey),
  })
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || '订单加载失败')
}

export async function submitKitchenOrderFeedback(
  orderId: number,
  payload: { rating: number; feedback: string },
  accessKey?: string,
): Promise<KitchenOrderVO> {
  const res = await axios.post<ResultResponse<KitchenOrderVO>>(
    `/api/kitchen/orders/${orderId}/feedback`,
    payload,
    { headers: buildKitchenHeaders(accessKey) },
  )
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || '评价提交失败')
}

export async function respondKitchenOrder(
  orderId: number,
  status?: number | null,
  chefReply?: string,
  accessKey?: string,
): Promise<KitchenOrderVO> {
  const body: { status?: number; chefReply?: string } = {}
  if (typeof status === 'number') body.status = status
  if (chefReply && chefReply.trim()) body.chefReply = chefReply.trim()
  const res = await axios.put<ResultResponse<KitchenOrderVO>>(
    `/api/kitchen/orders/${orderId}/respond`,
    body,
    { headers: buildKitchenHeaders(accessKey) },
  )
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || '操作失败，请稍后重试')
}

export async function sendGuestTestBark(
  barkUrl: string,
  target: 'peer' | 'self' = 'peer',
  accessKey?: string,
): Promise<boolean> {
  try {
    const res = await axios.post<ResultResponse<boolean>>(
      '/api/kitchen/test-bark',
      { barkUrl, target },
      { headers: buildKitchenHeaders(accessKey) },
    )
    if (res.data.code === 200) {
      return Boolean(res.data.data)
    }
    throw new Error(res.data.message || '测试推送失败')
  } catch (err: any) {
    if (axios.isAxiosError(err)) {
      const msg = (err.response?.data as any)?.message
      if (msg) throw new Error(msg)
    }
    throw err instanceof Error ? err : new Error('测试推送失败')
  }
}

export async function fetchChefKitchenOrders(): Promise<KitchenOrderVO[]> {
  const res = await axios.get<ResultResponse<KitchenOrderVO[]>>('/api/kitchen/chef/orders')
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || '后厨订单加载失败')
}

export async function updateChefOrderStatus(
  orderId: number,
  status?: number | null,
  chefReply?: string,
): Promise<KitchenOrderVO> {
  const body: { status?: number; chefReply?: string } = {}
  if (typeof status === 'number') body.status = status
  if (chefReply && chefReply.trim()) body.chefReply = chefReply.trim()
  const res = await axios.put<ResultResponse<KitchenOrderVO>>(
    `/api/kitchen/chef/orders/${orderId}/status`,
    body,
  )
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || '更新订单状态失败')
}

export async function createChefDish(payload: KitchenDishSaveRequest): Promise<KitchenDish> {
  const res = await axios.post<ResultResponse<KitchenDish>>('/api/kitchen/chef/dishes', payload)
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || '新增菜品失败')
}

export async function updateChefDish(dishId: number, payload: KitchenDishSaveRequest): Promise<KitchenDish> {
  const res = await axios.put<ResultResponse<KitchenDish>>(`/api/kitchen/chef/dishes/${dishId}`, payload)
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || '保存菜品失败')
}

export async function toggleChefDishSoldOut(dishId: number, soldOut: number): Promise<KitchenDish> {
  const res = await axios.put<ResultResponse<KitchenDish>>(
    `/api/kitchen/chef/dishes/${dishId}/sold-out`,
    null,
    { params: { soldOut } },
  )
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || '切换售罄状态失败')
}

export async function deleteChefDish(dishId: number): Promise<void> {
  const res = await axios.delete<ResultResponse<void>>(`/api/kitchen/chef/dishes/${dishId}`)
  if (res.data.code !== 200) {
    throw new Error(res.data.message || '删除菜品失败')
  }
}

export async function fetchChefKitchenSettings(): Promise<KitchenSettingsVO> {
  const res = await axios.get<ResultResponse<KitchenSettingsVO>>('/api/kitchen/chef/settings')
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || '读取后厨设置失败')
}

export async function updateChefKitchenSettings(
  payload: KitchenSettingsSaveRequest,
): Promise<KitchenSettingsVO> {
  const res = await axios.put<ResultResponse<KitchenSettingsVO>>('/api/kitchen/chef/settings', payload)
  if (res.data.code === 200 && res.data.data) {
    return res.data.data
  }
  throw new Error(res.data.message || '保存设置失败')
}

export async function sendChefTestBark(
  barkUrl?: string,
  target: 'chef' | 'partner' = 'chef',
): Promise<boolean> {
  try {
    const payload: Record<string, string> = { target }
    if (barkUrl !== undefined) payload.barkUrl = barkUrl
    const res = await axios.post<ResultResponse<boolean>>(
      '/api/kitchen/chef/test-bark',
      payload,
    )
    if (res.data.code === 200) {
      return Boolean(res.data.data)
    }
    throw new Error(res.data.message || '测试推送失败')
  } catch (err: any) {
    if (axios.isAxiosError(err)) {
      const msg = (err.response?.data as any)?.message
      if (msg) throw new Error(msg)
    }
    throw err instanceof Error ? err : new Error('测试推送失败')
  }
}
