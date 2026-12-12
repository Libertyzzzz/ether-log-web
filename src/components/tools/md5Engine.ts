// Pure TypeScript RFC 1321 MD5 + Web Crypto SHA-256 (0 external dependencies)

const MD5_SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
]

const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0)

function leftRotate(x: number, c: number): number {
  return ((x << c) | (x >>> (32 - c))) >>> 0
}

function toLittleEndianHex(word: number): string {
  let out = ''
  for (let i = 0; i < 4; i++) {
    out += ((word >>> (i * 8)) & 0xff).toString(16).padStart(2, '0')
  }
  return out
}

export function md5Bytes(input: Uint8Array): string {
  const origLen = input.length
  const bitLen = origLen * 8
  const paddedLen = (((origLen + 8) >> 6) + 1) * 64
  const buf = new Uint8Array(paddedLen)
  buf.set(input)
  buf[origLen] = 0x80

  const view = new DataView(buf.buffer)
  view.setUint32(paddedLen - 8, bitLen >>> 0, true)
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true)

  let a0 = 0x67452301
  let b0 = 0xefcdab89
  let c0 = 0x98badcfe
  let d0 = 0x10325476

  const M = new Uint32Array(16)

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true)
    }

    let A = a0
    let B = b0
    let C = c0
    let D = d0

    for (let i = 0; i < 64; i++) {
      let F: number
      let g: number

      if (i < 16) {
        F = ((B & C) | (~B & D)) >>> 0
        g = i
      } else if (i < 32) {
        F = ((D & B) | (~D & C)) >>> 0
        g = (5 * i + 1) % 16
      } else if (i < 48) {
        F = (B ^ C ^ D) >>> 0
        g = (3 * i + 5) % 16
      } else {
        F = (C ^ (B | ~D)) >>> 0
        g = (7 * i) % 16
      }

      const temp = D
      D = C
      C = B
      const sum = (A + F + MD5_K[i] + M[g]) >>> 0
      B = (B + leftRotate(sum, MD5_SHIFTS[i])) >>> 0
      A = temp
    }

    a0 = (a0 + A) >>> 0
    b0 = (b0 + B) >>> 0
    c0 = (c0 + C) >>> 0
    d0 = (d0 + D) >>> 0
  }

  return (
    toLittleEndianHex(a0) +
    toLittleEndianHex(b0) +
    toLittleEndianHex(c0) +
    toLittleEndianHex(d0)
  )
}

export function md5Text(text: string): string {
  return md5Bytes(new TextEncoder().encode(text))
}

export async function sha256Bytes(input: Uint8Array): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return ''
  }
  const copy = new Uint8Array(input.byteLength)
  copy.set(input)
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}
