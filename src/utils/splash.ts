declare global {
  interface Window {
    __NX_SPLASH_START__?: number
    __NX_SPLASH_DONE__?: boolean
  }
}

let currentProgress = 0.14
let splashFinishing = false

function clampProgress(val: number): number {
  if (!Number.isFinite(val)) return currentProgress
  return Math.max(0, Math.min(1, val))
}

function getSplashEl(): HTMLElement | null {
  if (typeof document === 'undefined') return null
  return document.getElementById('nx-splash')
}

function cleanupSplashDom() {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  delete root.dataset.nxSplash
  document.getElementById('nx-splash')?.remove()
  document.getElementById('nx-splash-style')?.remove()
  if (typeof window !== 'undefined') {
    window.__NX_SPLASH_DONE__ = true
  }
}

function waitMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function isSplashActive(): boolean {
  if (typeof document === 'undefined') return false
  return document.documentElement.dataset.nxSplash === 'active' && Boolean(getSplashEl())
}

export function initSplashClient(): void {
  if (!isSplashActive()) {
    cleanupSplashDom()
    return
  }
  setSplashProgress(0.32)
}

export function setSplashProgress(value: number): void {
  const next = Math.max(currentProgress, clampProgress(value))
  currentProgress = next
  const el = getSplashEl()
  if (el) {
    el.style.setProperty('--nx-progress', next.toFixed(3))
  }
}

export async function completeSplashAfter(
  readyPromise: Promise<unknown>,
  options: { minDurationMs?: number; maxDurationMs?: number } = {},
): Promise<void> {
  if (splashFinishing) return
  if (!isSplashActive()) {
    cleanupSplashDom()
    return
  }

  splashFinishing = true
  const minDurationMs = options.minDurationMs ?? 900
  const maxDurationMs = options.maxDurationMs ?? 2800

  const startTime =
    (typeof window !== 'undefined' && typeof window.__NX_SPLASH_START__ === 'number'
      ? window.__NX_SPLASH_START__
      : undefined) ?? (typeof performance !== 'undefined' ? performance.now() : Date.now())
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const elapsed = Math.max(0, now - startTime)
  const remainingMin = Math.max(0, minDurationMs - elapsed)

  await Promise.all([
    waitMs(remainingMin),
    Promise.race([readyPromise.catch(() => undefined), waitMs(maxDurationMs)]),
  ])

  const splash = getSplashEl()
  if (!splash) {
    cleanupSplashDom()
    return
  }

  setSplashProgress(1)
  const reduced = prefersReducedMotion()
  await waitMs(reduced ? 40 : 160)

  const root = document.documentElement
  root.dataset.nxReveal = 'entering'

  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => {
      splash.setAttribute('data-closing', 'true')
      root.dataset.nxReveal = 'done'
      resolve()
    })
  })

  const animations = typeof splash.getAnimations === 'function' ? splash.getAnimations() : []
  if (animations.length > 0) {
    await Promise.race([
      Promise.allSettled(animations.map((anim) => anim.finished)),
      waitMs(560),
    ])
  } else {
    await waitMs(reduced ? 180 : 460)
  }

  cleanupSplashDom()

  window.setTimeout(() => {
    if (root.dataset.nxReveal === 'done') {
      delete root.dataset.nxReveal
    }
  }, 520)
}
