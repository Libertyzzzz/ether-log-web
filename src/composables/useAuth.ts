import { ref, computed } from 'vue'
import axios from 'axios'
import type { LoginUser, UserPermissionInfo } from '../types/blog'
import {
  hasAuthToken,
  login as apiLogin,
  previewLogin as apiPreviewLogin,
  refreshToken as apiRefreshToken,
  fetchUserProfile as apiFetchUserProfile,
  updateUserProfile as apiUpdateUserProfile,
  fetchUserPermissions as apiFetchUserPermissions,
  logout as apiLogout,
  getTokenExpire,
  setTokenExpire,
  parseJwt,
  normalizeExpire,
  getStoredItem,
  setStoredItem,
  removeStoredItem,
} from '../api'

const emptyLoginUser: Partial<LoginUser> = {
  nickname: '',
  username: '',
  email: '',
}

const PERMISSIONS_KEY = 'authUserPermissions'

export { hasAuthToken } from '../api'

export const isLoggedIn = ref(false)
export const loginUser = ref<Partial<LoginUser>>(emptyLoginUser)
export const userPermissions = ref<UserPermissionInfo | null>(null)
export const isLoggingIn = ref(false)
export const loginError = ref('')

export const isSuperAdmin = computed(() => {
  return !!(
    userPermissions.value?.isSuperAdmin ||
    userPermissions.value?.roleCodes?.includes('ROLE_SUPER_ADMIN')
  )
})

export const isReadOnlyViewer = computed(() => {
  return !!(
    getStoredItem('authDemoMode') === 'true' ||
    loginUser.value?.username === 'viewer' ||
    userPermissions.value?.roleCodes?.includes('ROLE_VIEWER')
  )
})

export const userRoles = computed<string[]>(() => {
  return userPermissions.value?.roleCodes || []
})

export const userPermissionCodes = computed<string[]>(() => {
  return userPermissions.value?.permissionCodes || []
})

export function hasRole(role: string | string[]): boolean {
  if (!isLoggedIn.value) return false
  if (isSuperAdmin.value) return true
  const targets = Array.isArray(role) ? role : [role]
  const currentRoles = userPermissions.value?.roleCodes || []
  return targets.some((r) => currentRoles.includes(r))
}

export function hasPermission(permission: string | string[]): boolean {
  if (!isLoggedIn.value) return false
  if (isSuperAdmin.value) return true
  const targets = Array.isArray(permission) ? permission : [permission]
  const currentPerms = userPermissions.value?.permissionCodes || []
  return targets.some((p) => currentPerms.includes(p))
}

export function can(permOrRole: string): boolean {
  if (permOrRole.startsWith('ROLE_')) {
    return hasRole(permOrRole)
  }
  return hasPermission(permOrRole)
}

const MIN_REFRESH_INTERVAL_MS = 5 * 1000
const MAX_REFRESH_INTERVAL_MS = 30 * 60 * 1000

let refreshTimer: ReturnType<typeof setTimeout> | null = null

function clearRefreshTimer() {
  if (refreshTimer !== null) {
    clearTimeout(refreshTimer)
    refreshTimer = null
  }
}

const REFRESH_RETRY_INTERVAL_MS = 60 * 1000

function scheduleRefresh() {
  clearRefreshTimer()
  const expire = getTokenExpire()
  if (!expire) return

  let delay = Math.floor((expire - Date.now()) / 2)
  if (delay < MIN_REFRESH_INTERVAL_MS) delay = MIN_REFRESH_INTERVAL_MS
  if (delay > MAX_REFRESH_INTERVAL_MS) delay = MAX_REFRESH_INTERVAL_MS
  if (delay < 0) delay = 0

  console.debug('[auth] schedule token refresh in', delay, 'ms')
  refreshTimer = setTimeout(executeRefreshOnce, delay)
}

let _lastRefreshError: any = null

async function executeRefreshOnce(): Promise<void> {
  if (!hasAuthToken()) return
  const success = await runRefresh()
  const expire = getTokenExpire()
  if (success && expire && expire > Date.now()) {
    scheduleRefresh()
    return
  }

  const isNetworkOrServerError =
    !navigator.onLine ||
    (axios.isAxiosError(_lastRefreshError) && (!_lastRefreshError.response || _lastRefreshError.response.status >= 500))

  if (isNetworkOrServerError || (expire && expire > Date.now())) {
    console.warn('[auth] token refresh temporary network failure, will retry in', REFRESH_RETRY_INTERVAL_MS, 'ms')
    refreshTimer = setTimeout(executeRefreshOnce, REFRESH_RETRY_INTERVAL_MS)
    return
  }

  try {
    await apiLogout()
  } catch (e) {
    console.warn('[auth] apiLogout during refresh-failure failed', e)
  } finally {
    try {
      window.dispatchEvent(new CustomEvent('auth:expired', { detail: { message: 'Session expired' } }))
    } catch (e) {
      // ignore
    }
  }
}

async function runRefresh(): Promise<boolean> {
  try {
    _lastRefreshError = null
    const { token, expire: apiExpire } = await apiRefreshToken()
    setStoredItem('authToken', token)

    let newExpire: number | undefined
    if (typeof apiExpire === 'number') {
      newExpire = apiExpire
    } else {
      const payload = parseJwt<{ exp: number }>(token)
      newExpire = payload?.exp != null ? normalizeExpire(payload.exp) : undefined
    }
    if (typeof newExpire !== 'number') return false

    setTokenExpire(newExpire)
    return true
  } catch (error) {
    _lastRefreshError = error
    console.error('[auth] refreshToken failed', error)
    return false
  }
}

let _refreshingPromise: Promise<boolean> | null = null
let _axiosInterceptorInstalled = false

async function runRefreshOnce(): Promise<boolean> {
  if (_refreshingPromise) return _refreshingPromise
  _refreshingPromise = (async () => {
    try {
      return await runRefresh()
    } finally {
      _refreshingPromise = null
    }
  })()
  return _refreshingPromise
}

function runRefreshIfNeeded(): Promise<boolean> | undefined {
  const expire = getTokenExpire()
  const now = Date.now()
  if (!expire) {
    const storedUser = getStoredItem('authUser')
    if (storedUser) {
      return runRefreshOnce()
    }
    return undefined
  }
  if (expire - now < 60 * 1000) {
    return runRefreshOnce()
  }
  return undefined
}

function setupAxiosInterceptor() {
  if (_axiosInterceptorInstalled) return
  _axiosInterceptorInstalled = true
  axios.interceptors.response.use(
    (res) => res,
    async (err) => {
      const cfg = err?.config
      if (!cfg) throw err
      if ((cfg as any)._retry) throw err

      const status = err.response?.status
      if (status === 401 && hasAuthToken()) {
        try {
          (cfg as any)._retry = true
          const refreshed = await runRefreshOnce()
          if (refreshed) {
            const token = getStoredItem('authToken')
            if (token) {
              cfg.headers = cfg.headers || {}
              cfg.headers.Authorization = token
            }
            return axios(cfg)
          }
        } catch (e) {
          // ignore refresh retry error
        }
      }
      throw err
    }
  )
}

function handleVisibilityChange() {
  if (document.visibilityState === 'visible') {
    runRefreshIfNeeded()
  }
}

function handleWindowFocus() {
  runRefreshIfNeeded()
}

function handleWindowOnline() {
  runRefreshIfNeeded()
}

function addAuthEventListeners() {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  window.addEventListener('focus', handleWindowFocus)
  window.addEventListener('pageshow', handleWindowFocus)
  window.addEventListener('online', handleWindowOnline)
}

function removeAuthEventListeners() {
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  window.removeEventListener('focus', handleWindowFocus)
  window.removeEventListener('pageshow', handleWindowFocus)
  window.removeEventListener('online', handleWindowOnline)
}

async function loadUserPermissions(): Promise<void> {
  try {
    const info = await apiFetchUserPermissions(true)
    if (info) {
      userPermissions.value = info
      setStoredItem(PERMISSIONS_KEY, JSON.stringify(info))
    }
  } catch (e) {
    console.warn('[auth] loadUserPermissions failed', e)
  }
}

export function useAuth() {
  const userName = computed(() => {
    const u = loginUser.value
    return u.nickname || u.username || u.email || 'User'
  })

  function initFromLocalStorage() {
    if (!hasAuthToken()) return
    const stored = getStoredItem('authUser')
    if (stored) {
      try {
        loginUser.value = JSON.parse(stored)
        isLoggedIn.value = true
      } catch {
        clearLoginState()
        return
      }
    } else {
      isLoggedIn.value = true
    }

    const storedPerms = getStoredItem(PERMISSIONS_KEY)
    if (storedPerms) {
      try {
        userPermissions.value = JSON.parse(storedPerms)
      } catch {
        // ignore parse error
      }
    }

    if (hasAuthToken()) {
      loadUserPermissions()
    }

    scheduleRefresh()
    addAuthEventListeners()
    setupAxiosInterceptor()
  }

  function clearLoginState() {
    isLoggedIn.value = false
    loginUser.value = emptyLoginUser
    userPermissions.value = null
    loginError.value = ''
    removeStoredItem('authToken')
    removeStoredItem('authTokenExpire')
    removeStoredItem('authUser')
    removeStoredItem('authDemoMode')
    removeStoredItem(PERMISSIONS_KEY)
    clearRefreshTimer()
    removeAuthEventListeners()
  }

  async function login(email: string, password: string): Promise<boolean> {
    if (!email || !password) {
      loginError.value = 'Please enter your email and password.'
      return false
    }
    isLoggingIn.value = true
    loginError.value = ''

    try {
      const loginData = await apiLogin(email, password)
      removeStoredItem('authDemoMode')
      setStoredItem('authToken', loginData.token)
      if (typeof loginData.expire === 'number') setTokenExpire(loginData.expire)
      setStoredItem('authUser', JSON.stringify(loginData.user))
      loginUser.value = loginData.user
      isLoggedIn.value = true
      scheduleRefresh()
      addAuthEventListeners()
      setupAxiosInterceptor()

      if (loginData.token) {
        await loadUserPermissions()
      }

      const lastLoginTime = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 19)
      updateUserProfile({ lastLoginTime }, true)

      return true
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 401) {
        loginError.value = 'Invalid email or password.'
      } else if (axios.isAxiosError(error) && error.response?.status === 403) {
        loginError.value = 'Sign-in request was blocked by server permissions or CSRF configuration.'
      } else if (axios.isAxiosError(error) && error.response?.data?.message) {
        loginError.value = error.response.data.message
      } else if (error instanceof Error) {
        loginError.value = error.message
      } else {
        loginError.value = 'Sign-in service is temporarily unavailable.'
      }
      return false
    } finally {
      isLoggingIn.value = false
    }
  }

  async function loginWithPreviewCode(code: string): Promise<boolean> {
    const trimmed = (code || '').trim()
    if (!trimmed) return false

    isLoggingIn.value = true
    loginError.value = ''

    const viewerPermPayload: UserPermissionInfo = {
      userId: -999,
      isSuperAdmin: false,
      roleCodes: ['ROLE_VIEWER', 'ROLE_ADMIN'],
      permissionCodes: [
        'dashboard',
        'dashboard:article',
        'dashboard:category',
        'dashboard:tag',
        'dashboard:comment',
        'dashboard:media',
        'dashboard:sensitive',
        'dashboard:knowledge',
        'dashboard:knowledge:index',
        'system',
        'system:user',
        'system:role',
        'system:permission',
      ],
    }

    try {
      const loginData = await apiPreviewLogin(trimmed)
      setStoredItem('authDemoMode', 'true')
      setStoredItem('authToken', loginData.token)
      if (typeof loginData.expire === 'number') setTokenExpire(loginData.expire)
      setStoredItem('authUser', JSON.stringify(loginData.user))
      setStoredItem(PERMISSIONS_KEY, JSON.stringify(viewerPermPayload))
      loginUser.value = loginData.user
      userPermissions.value = viewerPermPayload
      isLoggedIn.value = true
      setupAxiosInterceptor()
      return true
    } catch {
      return false
    } finally {
      isLoggingIn.value = false
    }
  }

  async function logout(): Promise<void> {
    try {
      await apiLogout()
    } catch (e) {
      console.warn('[auth] api logout failed', e)
    } finally {
      clearLoginState()
      try {
        window.dispatchEvent(new CustomEvent('auth:logged-out', { detail: { message: 'Signed out' } }))
      } catch (e) {
        // ignore
      }
    }
  }

  async function fetchUserProfile(silent = false): Promise<void> {
    if (!hasAuthToken()) return
    try {
      const user = await apiFetchUserProfile(silent)
      if (user) {
        loginUser.value = user
        setStoredItem('authUser', JSON.stringify(user))
      }
    } catch {
      // no-op
    }
  }

  async function updateUserProfile(
    data: Partial<LoginUser> & { lastLoginTime?: string },
    silent = false
  ): Promise<boolean> {
    if (!isLoggedIn.value || !loginUser.value.id) {
      if (!silent) loginError.value = 'Please sign in before updating your profile.'
      return false
    }

    try {
      const payload = {
        nickname: data.nickname !== undefined ? data.nickname : loginUser.value.nickname,
        motto: data.motto !== undefined ? data.motto : loginUser.value.motto,
        email: data.email !== undefined ? data.email : loginUser.value.email,
        avatar: data.avatar !== undefined ? data.avatar : loginUser.value.avatar,
        lastLoginTime: data.lastLoginTime || loginUser.value.lastLoginTime,
      }

      const ok = await apiUpdateUserProfile(loginUser.value.id!, payload)
      if (ok) {
        await fetchUserProfile()
        return true
      }
      if (!silent) loginError.value = 'Failed to update profile.'
      return false
    } catch {
      if (!silent) loginError.value = 'Network error. Unable to save profile.'
      return false
    }
  }

  async function refreshPermissions(): Promise<void> {
    if (hasAuthToken()) {
      await loadUserPermissions()
    }
  }

  return {
    isLoggedIn,
    loginUser,
    userPermissions,
    isSuperAdmin,
    isReadOnlyViewer,
    userRoles,
    userPermissionCodes,
    isLoggingIn,
    loginError,
    userName,
    hasPermission,
    hasRole,
    can,
    refreshPermissions,
    initFromLocalStorage,
    clearLoginState,
    login,
    loginWithPreviewCode,
    logout,
    fetchUserProfile,
    updateUserProfile,
  }
}