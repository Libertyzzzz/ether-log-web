<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Check, CheckCircle2, Copy, ShieldAlert, ShieldCheck } from 'lucide-vue-next'
import { toast } from '../../utils/toast'

const DEMO_HEADER = { alg: 'HS256', typ: 'JWT' }
const DEMO_PAYLOAD = {
  sub: 'user_2026',
  name: 'Alex Morgan',
  role: 'ADMIN',
  iss: 'https://nextifyos.com',
  iat: 1797080000,
  exp: 1893456000,
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = ''
  bytes.forEach((b) => {
    bin += String.fromCharCode(b)
  })
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function encodeJsonB64Url(obj: unknown): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(obj)))
}

function decodeBase64UrlText(seg: string): string {
  const padded = seg.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((seg.length + 3) % 4)
  const bin = atob(padded)
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

function base64UrlToBytes(seg: string): Uint8Array {
  const padded = seg.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((seg.length + 3) % 4)
  const bin = atob(padded)
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

const rawToken = ref(`${encodeJsonB64Url(DEMO_HEADER)}.${encodeJsonB64Url(DEMO_PAYLOAD)}.demo`)
const secretKey = ref('nextify-demo-secret')
const verifyState = ref<'idle' | 'valid' | 'invalid' | 'unsupported'>('idle')
const copiedPart = ref<'header' | 'payload' | null>(null)

async function buildSignedDemoToken() {
  const head = encodeJsonB64Url(DEMO_HEADER)
  const pay = encodeJsonB64Url(DEMO_PAYLOAD)
  const signingInput = `${head}.${pay}`
  if (typeof crypto === 'undefined' || !crypto.subtle) return
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode('nextify-demo-secret'),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    )
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput))
    rawToken.value = `${signingInput}.${toBase64Url(new Uint8Array(sig))}`
    secretKey.value = 'nextify-demo-secret'
  } catch {
    // ignore
  }
}

const segments = computed(() => {
  const parts = rawToken.value.trim().split('.')
  return {
    headerRaw: parts[0] || '',
    payloadRaw: parts[1] || '',
    signatureRaw: parts[2] || '',
    hasThreeParts: parts.length === 3 && Boolean(parts[0]) && Boolean(parts[1]),
  }
})

const decoded = computed(() => {
  if (!segments.value.hasThreeParts) {
    return {
      valid: false,
      error: 'A JWT must have 3 dot-separated segments (Header.Payload.Signature)',
      header: null as Record<string, unknown> | null,
      payload: null as Record<string, unknown> | null,
    }
  }
  try {
    const header = JSON.parse(decodeBase64UrlText(segments.value.headerRaw)) as Record<string, unknown>
    const payload = JSON.parse(decodeBase64UrlText(segments.value.payloadRaw)) as Record<string, unknown>
    return { valid: true, error: '', header, payload }
  } catch {
    return {
      valid: false,
      error: 'Base64URL decoding or JSON parsing failed. Please check the token format.',
      header: null,
      payload: null,
    }
  }
})

function formatEpochSec(sec: unknown): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec)) return ''
  const d = new Date(sec * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

const expirationInfo = computed(() => {
  const exp = decoded.value.payload?.exp
  if (typeof exp !== 'number' || !Number.isFinite(exp)) {
    return { status: 'none' as const, label: 'No expiration claim' }
  }
  const nowSec = Math.floor(Date.now() / 1000)
  if (exp < nowSec) {
    return { status: 'expired' as const, label: `Expired (${formatEpochSec(exp)})` }
  }
  return { status: 'active' as const, label: `Valid until ${formatEpochSec(exp)}` }
})

const timeClaims = computed(() => {
  const p = decoded.value.payload
  if (!p) return []
  return (['iat', 'nbf', 'exp'] as const)
    .filter((k) => typeof p[k] === 'number')
    .map((k) => ({ key: k, raw: p[k] as number, formatted: formatEpochSec(p[k]) }))
})

async function verifySignature() {
  if (!decoded.value.valid || !segments.value.signatureRaw || !secretKey.value) {
    verifyState.value = 'idle'
    return
  }
  const alg = String(decoded.value.header?.alg || '').toUpperCase()
  if (alg !== 'HS256') {
    verifyState.value = 'unsupported'
    return
  }
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    verifyState.value = 'unsupported'
    return
  }
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secretKey.value),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    )
    const sigBytes = base64UrlToBytes(segments.value.signatureRaw)
    const sigCopy = new Uint8Array(sigBytes.byteLength)
    sigCopy.set(sigBytes)
    const data = new TextEncoder().encode(`${segments.value.headerRaw}.${segments.value.payloadRaw}`)
    const ok = await crypto.subtle.verify('HMAC', key, sigCopy.buffer, data)
    verifyState.value = ok ? 'valid' : 'invalid'
  } catch {
    verifyState.value = 'invalid'
  }
}

async function copyJson(part: 'header' | 'payload') {
  const obj = part === 'header' ? decoded.value.header : decoded.value.payload
  if (!obj) return
  try {
    await navigator.clipboard.writeText(JSON.stringify(obj, null, 2))
    copiedPart.value = part
    toast('Copied JSON', 'success')
    setTimeout(() => {
      if (copiedPart.value === part) copiedPart.value = null
    }, 1500)
  } catch {
    toast('Copy failed', 'error')
  }
}

watch([rawToken, secretKey], () => {
  void verifySignature()
})

onMounted(() => {
  void buildSignedDemoToken()
})
</script>

<template>
  <div class="jwt-grid">
    <!-- Left: Encoded Token Input -->
    <section class="jwt-panel">
      <div class="jwt-head">
        <span>Encoded JWT</span>
        <div class="jwt-head-actions">
          <button type="button" @click="buildSignedDemoToken">Sample</button>
          <button type="button" @click="rawToken = ''">Clear</button>
        </div>
      </div>

      <textarea
        v-model="rawToken"
        rows="8"
        spellcheck="false"
        placeholder="Paste JWT starting with eyJhbGciOi..."
        class="jwt-textarea"
      />

      <!-- 3-Segment Visual Strip -->
      <div v-if="segments.hasThreeParts" class="jwt-segments">
        <span class="seg-h" title="Header">{{ segments.headerRaw }}</span>
        <span class="seg-dot">.</span>
        <span class="seg-p" title="Payload">{{ segments.payloadRaw }}</span>
        <span class="seg-dot">.</span>
        <span class="seg-s" title="Signature">{{ segments.signatureRaw || '(unsigned)' }}</span>
      </div>

      <!-- HS256 Secret Verification -->
      <div class="jwt-verify-bar">
        <input v-model="secretKey" type="text" placeholder="Enter HS256 secret to verify signature..." />
        <span v-if="verifyState === 'valid'" class="jwt-v-badge ok">
          <CheckCircle2 :size="14" />
          <span>Signature Verified</span>
        </span>
        <span v-else-if="verifyState === 'invalid'" class="jwt-v-badge err">
          <ShieldAlert :size="14" />
          <span>Invalid Signature</span>
        </span>
        <span v-else-if="verifyState === 'unsupported'" class="jwt-v-badge muted">Local verification supports HS256 only</span>
      </div>
    </section>

    <!-- Right: Decoded Output -->
    <section class="jwt-right">
      <div v-if="!decoded.valid" class="jwt-error-card">
        <ShieldAlert :size="18" />
        <span>{{ decoded.error }}</span>
      </div>

      <template v-else>
        <!-- Status Strip -->
        <div class="jwt-status-strip">
          <span class="jwt-alg-pill">{{ decoded.header?.alg || 'JWT' }}</span>
          <span class="jwt-exp-pill" :class="expirationInfo.status">
            <ShieldCheck v-if="expirationInfo.status === 'active'" :size="14" />
            <ShieldAlert v-else-if="expirationInfo.status === 'expired'" :size="14" />
            <span>{{ expirationInfo.label }}</span>
          </span>
        </div>

        <!-- Header Card -->
        <div class="jwt-json-card">
          <div class="jwt-json-head">
            <span class="lbl-h">HEADER</span>
            <button type="button" class="jwt-copy-btn" @click="copyJson('header')">
              <Check v-if="copiedPart === 'header'" :size="13" />
              <Copy v-else :size="13" />
              <span>Copy</span>
            </button>
          </div>
          <pre>{{ JSON.stringify(decoded.header, null, 2) }}</pre>
        </div>

        <!-- Payload Card -->
        <div class="jwt-json-card">
          <div class="jwt-json-head">
            <span class="lbl-p">PAYLOAD</span>
            <button type="button" class="jwt-copy-btn" @click="copyJson('payload')">
              <Check v-if="copiedPart === 'payload'" :size="13" />
              <Copy v-else :size="13" />
              <span>Copy</span>
            </button>
          </div>
          <pre>{{ JSON.stringify(decoded.payload, null, 2) }}</pre>

          <div v-if="timeClaims.length" class="jwt-claims">
            <div v-for="item in timeClaims" :key="item.key" class="jwt-claim-chip">
              <code>{{ item.key }}</code>
              <span>{{ item.formatted }}</span>
            </div>
          </div>
        </div>
      </template>
    </section>
  </div>
</template>

<style scoped>
.jwt-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
  gap: 1.15rem;
  align-items: start;
}

.jwt-panel,
.jwt-json-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  padding: 1.05rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.jwt-head,
.jwt-json-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: #475569;
}

.jwt-head-actions {
  display: flex;
  gap: 0.35rem;
}

.jwt-head-actions button,
.jwt-copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  height: 28px;
  padding: 0 0.65rem;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #334155;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}

.jwt-textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 12px;
  padding: 0.85rem;
  background: #0b1120;
  color: #f8fafc;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.84rem;
  line-height: 1.6;
  word-break: break-all;
  resize: vertical;
}

.jwt-segments {
  padding: 0.65rem 0.75rem;
  border-radius: 11px;
  background: #f8fafc;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.72rem;
  line-height: 1.5;
  word-break: break-all;
}

.seg-h { color: #e11d48; }
.seg-p { color: #7c3aed; }
.seg-s { color: #0284c7; }
.seg-dot { color: #94a3b8; font-weight: 700; }

.jwt-verify-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.jwt-verify-bar input {
  flex: 1;
  min-width: 160px;
  height: 36px;
  padding: 0 0.75rem;
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #f8fafc;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.8rem;
}

.jwt-v-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.28rem 0.65rem;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 700;
}

.jwt-v-badge.ok { background: rgba(16, 185, 129, 0.12); color: #059669; }
.jwt-v-badge.err { background: rgba(239, 68, 68, 0.12); color: #dc2626; }
.jwt-v-badge.muted { background: #f1f5f9; color: #64748b; }

.jwt-right {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.jwt-error-card {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 1.15rem;
  border-radius: 14px;
  background: #fef2f2;
  color: #dc2626;
  font-size: 0.86rem;
  font-weight: 600;
}

.jwt-status-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.jwt-alg-pill {
  padding: 0.26rem 0.68rem;
  border-radius: 999px;
  background: #0b1120;
  color: #ffffff;
  font-size: 0.74rem;
  font-weight: 700;
}

.jwt-exp-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  padding: 0.26rem 0.72rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.jwt-exp-pill.active { background: rgba(16, 185, 129, 0.12); color: #059669; }
.jwt-exp-pill.expired { background: rgba(239, 68, 68, 0.12); color: #dc2626; }
.jwt-exp-pill.none { background: #f1f5f9; color: #64748b; }

.lbl-h { color: #e11d48; }
.lbl-p { color: #7c3aed; }

.jwt-json-card pre {
  margin: 0;
  padding: 0.75rem;
  border-radius: 10px;
  background: #f8fafc;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.8rem;
  line-height: 1.55;
  color: #0f172a;
  overflow-x: auto;
}

.jwt-claims {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.jwt-claim-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.26rem 0.62rem;
  border-radius: 8px;
  background: #f5f3ff;
  font-size: 0.74rem;
  font-variant-numeric: tabular-nums;
}

.jwt-claim-chip code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-weight: 700;
  color: #6d28d9;
}

@media (max-width: 900px) {
  .jwt-grid {
    grid-template-columns: 1fr;
  }
}
</style>
