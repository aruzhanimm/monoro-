export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

const TOKEN_KEY = 'esim.token'
const PERSON_KEY = 'esim.personId'
let memToken: string | null = null

export const session = {
  get token() {
    if (memToken) return memToken
    try {
      memToken = localStorage.getItem(TOKEN_KEY)
    } catch {}
    return memToken
  },
  set token(v: string | null) {
    memToken = v
    try {
      if (v) localStorage.setItem(TOKEN_KEY, v)
      else localStorage.removeItem(TOKEN_KEY)
    } catch {}
  },
  /** For caregivers connected to several people: which person is active. */
  get personId(): string | null {
    try {
      return localStorage.getItem(PERSON_KEY)
    } catch {
      return null
    }
  },
  set personId(v: string | null) {
    try {
      if (v) localStorage.setItem(PERSON_KEY, v)
      else localStorage.removeItem(PERSON_KEY)
    } catch {}
  },
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; raw?: boolean; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = {}
  if (opts.body !== undefined) headers['content-type'] = 'application/json'
  if (session.token) headers.authorization = `Bearer ${session.token}`
  if (session.personId) headers['x-person-id'] = session.personId
  let r: Response
  try {
    r = await fetch(`/api${path}`, { method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'), headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, signal: opts.signal })
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e
    throw new ApiError(0, 'network')
  }
  if (!r.ok) {
    let code = 'server_error'
    try {
      code = (await r.json()).error || code
    } catch {}
    if (r.status === 401 && code === 'unauthorized') window.dispatchEvent(new Event('esim:unauthorized'))
    throw new ApiError(r.status, code)
  }
  if (opts.raw) return r as unknown as T
  return (await r.json()) as T
}

export const fileToDataUrl = (f: Blob) =>
  new Promise<string>((res, rej) => {
    const fr = new FileReader()
    fr.onload = () => res(fr.result as string)
    fr.onerror = () => rej(fr.error)
    fr.readAsDataURL(f)
  })

/** Downscale camera photos before upload (privacy + bandwidth). */
export async function compressImage(file: Blob, max = 1280, quality = 0.82): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = rej
      i.src = url
    })
    const s = Math.min(1, max / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * s)
    c.height = Math.round(img.height * s)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', quality)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function uploadDataUrl(dataUrl: string): Promise<{ id: string; url: string }> {
  return api('/files', { body: { dataUrl } })
}
