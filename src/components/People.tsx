import { motion, AnimatePresence } from 'framer-motion'
import { useEffect, useState } from 'react'
import type { MascotState } from './Mascot'

const SKIN = ['#f7d9c2', '#efc3a0', '#dba67e', '#b47a54']
const SKIN_SHADE = ['#ecc3a6', '#e2ad86', '#c98f66', '#9c6544']
const BG: Record<string, [string, string]> = {
  peach: ['#fde6da', '#f7c8b2'],
  lavender: ['#ece8fb', '#cfc6f5'],
  sky: ['#e2f0fb', '#bcdcf3'],
  mint: ['#e1f5ea', '#b7e6cd'],
  sun: ['#fcf1d2', '#f6dc96'],
  sage: ['#e4eee2', '#c4dbc5'],
}

export type FigureOpts = {
  g?: 'f' | 'm'
  age?: 'child' | 'young' | 'adult' | 'senior'
  skin?: number
  hair?: 'long' | 'short' | 'pony' | 'bun' | 'scarf' | 'wavy'
  hairColor?: string
  glasses?: boolean
  beard?: boolean
  earrings?: boolean
  clothes?: string
  bg?: string
}

type Face = { blink?: boolean; mouth?: 'smile' | 'talk' | 'happy' | 'calm'; look?: { x: number; y: number } }

/** Stylised, friendly illustrated person (flat style, no real faces). viewBox 0 0 240 240. */
export function Figure({ o, face = {} }: { o: FigureOpts; face?: Face }) {
  const s = Math.max(0, Math.min(3, o.skin ?? 1))
  const skin = SKIN[s]
  const shade = SKIN_SHADE[s]
  const hc = o.hairColor || '#2b1d16'
  const clothes = o.clothes || (o.g === 'm' ? '#5aa7dc' : '#7fbf9a')
  const lx = face.look?.x || 0
  const ly = face.look?.y || 0
  const child = o.age === 'child'
  const senior = o.age === 'senior'
  const hy = child ? 6 : 0 // child head slightly lower/larger
  return (
    <g>
      {/* back hair */}
      {(o.hair === 'long' || o.hair === 'wavy') && <path d={`M72 ${118 + hy} C62 58 104 34 122 34 C164 34 186 66 178 124 C176 160 182 186 190 206 L52 206 C62 184 74 160 72 ${118 + hy} Z`} fill={hc} />}
      {o.hair === 'pony' && <path d="M160 92 C190 96 196 140 182 176 C176 150 168 126 156 112 Z" fill={hc} />}
      {o.hair === 'scarf' && <path d="M66 118 C60 60 100 40 120 40 C150 40 182 62 176 120 C178 150 186 176 196 196 L44 196 C56 176 64 150 66 118 Z" fill="#c8577a" />}
      {/* body */}
      <path d={`M40 240 C42 ${child ? 196 : 190} 78 172 120 172 C164 172 198 190 200 240 Z`} fill={clothes} />
      <path d="M100 174 L120 204 L140 174 Z" fill={o.g === 'm' ? '#ffffff' : '#f7efe2'} />
      {o.g === 'm' && (
        <g fill="#ffffff" opacity="0.9">
          <path d="M100 174 L112 196 L96 192 Z" />
          <path d="M140 174 L128 196 L144 192 Z" />
        </g>
      )}
      {o.hair === 'scarf' && <path d="M84 170 C100 186 140 186 156 170 L150 196 L90 196 Z" fill="#b0476a" />}
      {/* neck */}
      <rect x="106" y={140 + hy} width="28" height="36" rx="10" fill={shade} />
      {/* ears */}
      <ellipse cx="80" cy={112 + hy} rx="7" ry="10" fill={skin} />
      <ellipse cx="160" cy={112 + hy} rx="7" ry="10" fill={skin} />
      {o.earrings && (
        <g fill="#f2c14e">
          <circle cx="80" cy={126 + hy} r="3.5" />
          <circle cx="160" cy={126 + hy} r="3.5" />
        </g>
      )}
      {/* head */}
      <ellipse cx="120" cy={106 + hy} rx={child ? 42 : 40} ry={child ? 44 : 47} fill={skin} />
      {/* front hair */}
      {o.hair === 'long' && <path d={`M80 ${104 + hy} C80 66 104 56 124 56 C150 56 166 74 162 ${104 + hy} C152 84 134 76 116 80 C100 84 88 92 80 ${104 + hy} Z`} fill={hc} />}
      {o.hair === 'wavy' && <path d={`M78 ${108 + hy} C76 62 106 52 124 54 C152 56 168 76 162 ${108 + hy} C156 90 146 80 136 84 C124 74 104 82 96 88 C88 92 82 98 78 ${108 + hy} Z`} fill={hc} />}
      {o.hair === 'pony' && <path d={`M80 ${102 + hy} C80 64 104 56 122 56 C148 56 164 72 162 ${102 + hy} C150 82 130 78 112 82 C98 86 88 92 80 ${102 + hy} Z`} fill={hc} />}
      {o.hair === 'bun' && (
        <g fill={hc}>
          <circle cx="120" cy="52" r="18" />
          <path d={`M80 ${100 + hy} C80 66 104 58 120 58 C140 58 162 70 160 ${100 + hy} C150 80 134 74 120 74 C104 74 90 82 80 ${100 + hy} Z`} />
        </g>
      )}
      {o.hair === 'short' && (
        <path d={`M78 ${104 + hy} C74 64 102 52 124 52 C150 52 168 68 162 ${104 + hy} C160 90 152 82 140 80 C124 76 104 78 92 86 C84 90 80 96 78 ${104 + hy} Z`} fill={hc} />
      )}
      {o.hair === 'scarf' && (
        <g>
          <path d={`M74 ${110 + hy} C70 62 102 48 122 48 C148 48 172 66 166 ${110 + hy} C158 86 140 74 120 74 C100 74 84 86 74 ${110 + hy} Z`} fill="#d9668a" />
          {[
            [96, 62],
            [122, 58],
            [146, 66],
            [108, 74],
            [136, 76],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="3.2" fill="#fde6da" opacity="0.9" />
          ))}
          <path d={`M88 ${86 + hy} C96 78 108 76 120 76 C134 76 146 80 152 ${86 + hy}`} stroke={hc} strokeWidth="5" fill="none" strokeLinecap="round" />
        </g>
      )}
      {/* brows */}
      <g stroke={o.hair === 'scarf' ? '#7a6a5e' : hc} strokeWidth={o.g === 'm' ? 4 : 3} strokeLinecap="round" fill="none">
        <path d={`M98 ${96 + hy} Q106 ${92 + hy} 114 ${96 + hy}`} />
        <path d={`M126 ${96 + hy} Q134 ${92 + hy} 142 ${96 + hy}`} />
      </g>
      {/* eyes */}
      {face.blink ? (
        <g stroke="#2a1f1a" strokeWidth="3.2" strokeLinecap="round" fill="none">
          <path d={`M100 ${112 + hy} Q106 ${116 + hy} 112 ${112 + hy}`} />
          <path d={`M128 ${112 + hy} Q134 ${116 + hy} 140 ${112 + hy}`} />
        </g>
      ) : face.mouth === 'happy' ? (
        <g stroke="#2a1f1a" strokeWidth="3.2" strokeLinecap="round" fill="none">
          <path d={`M100 ${113 + hy} Q106 ${106 + hy} 112 ${113 + hy}`} />
          <path d={`M128 ${113 + hy} Q134 ${106 + hy} 140 ${113 + hy}`} />
        </g>
      ) : (
        <g>
          <ellipse cx={106 + lx} cy={111 + hy + ly} rx={child ? 5.5 : 4.8} ry={child ? 6.5 : 5.8} fill="#2a1f1a" />
          <ellipse cx={134 + lx} cy={111 + hy + ly} rx={child ? 5.5 : 4.8} ry={child ? 6.5 : 5.8} fill="#2a1f1a" />
          <circle cx={107.6 + lx} cy={109 + hy + ly} r="1.6" fill="#fff" />
          <circle cx={135.6 + lx} cy={109 + hy + ly} r="1.6" fill="#fff" />
        </g>
      )}
      {senior && (
        <g stroke={shade} strokeWidth="2" strokeLinecap="round" fill="none">
          <path d={`M90 ${112 + hy} L95 ${114 + hy}`} />
          <path d={`M150 ${112 + hy} L145 ${114 + hy}`} />
        </g>
      )}
      {o.glasses && (
        <g stroke="#3a2f2a" strokeWidth="2.6" fill="none">
          <circle cx="106" cy={111 + hy} r="12" />
          <circle cx="134" cy={111 + hy} r="12" />
          <path d={`M118 ${110 + hy} Q120 ${107 + hy} 122 ${110 + hy}`} />
        </g>
      )}
      {/* nose */}
      <path d={`M120 ${116 + hy} Q116 ${126 + hy} 121 ${128 + hy}`} stroke={shade} strokeWidth="3" strokeLinecap="round" fill="none" />
      {/* cheeks */}
      <ellipse cx="96" cy={128 + hy} rx="8" ry="5" fill="#f08a7e" opacity="0.32" />
      <ellipse cx="144" cy={128 + hy} rx="8" ry="5" fill="#f08a7e" opacity="0.32" />
      {o.beard && <path d={`M90 ${126 + hy} C92 ${156 + hy} 148 ${156 + hy} 150 ${126 + hy} C146 ${146 + hy} 132 ${150 + hy} 120 ${150 + hy} C108 ${150 + hy} 94 ${146 + hy} 90 ${126 + hy} Z`} fill={hc} opacity="0.85" />}
      {/* mouth */}
      {face.mouth === 'talk' ? (
        <motion.ellipse cx="120" cy={139 + hy} rx="8" fill="#9c3d3a" animate={{ ry: [2, 6.5, 3, 7, 2.5] }} transition={{ duration: 0.85, repeat: Infinity }} />
      ) : face.mouth === 'happy' ? (
        <path d={`M108 ${135 + hy} Q120 ${152 + hy} 132 ${135 + hy} Z`} fill="#9c3d3a" />
      ) : face.mouth === 'calm' ? (
        <path d={`M112 ${139 + hy} Q120 ${143 + hy} 128 ${139 + hy}`} stroke="#9c3d3a" strokeWidth="3" strokeLinecap="round" fill="none" />
      ) : (
        <path d={`M109 ${136 + hy} Q120 ${147 + hy} 131 ${136 + hy}`} stroke="#9c3d3a" strokeWidth="3.2" strokeLinecap="round" fill="none" />
      )}
    </g>
  )
}

export function parseIllu(src: string | null | undefined): FigureOpts | null {
  if (!src?.startsWith('illu:avatar:')) return null
  try {
    return JSON.parse(src.slice('illu:avatar:'.length))
  } catch {
    return null
  }
}

/** Avatar: uploaded photo (signed URL), illustrated portrait, or initials. */
export function Avatar({ src, name, size = 64, ring = false, className = '' }: { src?: string | null; name?: string; size?: number; ring?: boolean; className?: string }) {
  const illu = parseIllu(src)
  const style = { width: size, height: size }
  const ringCls = ring ? 'ring-4 ring-[var(--surface)] shadow-soft' : ''
  if (illu) {
    const [a, b] = BG[illu.bg || 'mint'] || BG.mint
    const gid = `bg-${(illu.bg || 'mint')}`
    return (
      <div className={`rounded-full overflow-hidden shrink-0 ${ringCls} ${className}`} style={style} aria-label={name} role="img">
        <svg viewBox="0 0 240 240" width="100%" height="100%">
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={a} />
              <stop offset="1" stopColor={b} />
            </linearGradient>
          </defs>
          <rect width="240" height="240" fill={`url(#${gid})`} />
          <g transform="translate(0 14)">
            <Figure o={illu} />
          </g>
        </svg>
      </div>
    )
  }
  if (src && !src.startsWith('illu:'))
    return <img src={src} alt={name || ''} className={`rounded-full object-cover shrink-0 bg-bg-2 ${ringCls} ${className}`} style={style} loading="lazy" />
  const initials = (name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()
  return (
    <div className={`rounded-full shrink-0 grid place-items-center bg-primary-soft text-primary font-extrabold ${ringCls} ${className}`} style={{ ...style, fontSize: size * 0.36 }} aria-label={name}>
      {initials}
    </div>
  )
}

const COMPANIONS: Record<'aya' | 'arman', FigureOpts> = {
  aya: { g: 'f', age: 'young', skin: 1, hair: 'wavy', hairColor: '#3a2419', earrings: true, clothes: '#7fbf9a' },
  arman: { g: 'm', age: 'young', skin: 1, hair: 'short', hairColor: '#231712', clothes: '#5aa7dc' },
}

/** Human companion (Aya / Arman) — greets, talks, waves, celebrates. */
export function Companion({ who, state = 'idle', size = 220, className = '' }: { who: 'aya' | 'arman'; state?: MascotState; size?: number; className?: string }) {
  const [blink, setBlink] = useState(false)
  // Optional 3D avatar: drop /public/companions/aya.png (+ optional aya.mp4) and arman.png (+ arman.mp4). Without files the drawn figure is used.
  const [media, setMedia] = useState<'pending' | 'img' | 'none'>('pending')
  const [vid, setVid] = useState(true)
  useEffect(() => {
    const i = new Image()
    i.onload = () => setMedia('img')
    i.onerror = () => setMedia('none')
    i.src = `/companions/${who}.png`
  }, [who])
  useEffect(() => {
    let t: number
    const loop = () => {
      t = window.setTimeout(() => {
        setBlink(true)
        window.setTimeout(() => setBlink(false), 130)
        loop()
      }, 2800 + Math.random() * 2400)
    }
    loop()
    return () => clearTimeout(t)
  }, [])
  if (media === 'img') {
    const active = state === 'greeting' || state === 'speaking' || state === 'celebrating' || state === 'reminding'
    return (
      <motion.div className={className} style={{ width: size, height: size * 1.05 }} animate={{ y: state === 'celebrating' ? [0, -6, 0] : [0, -2, 0] }} transition={{ duration: state === 'celebrating' ? 0.7 : 3.4, repeat: Infinity, ease: 'easeInOut' }} aria-hidden>
        <div className="relative w-full h-full overflow-hidden rounded-[28%] shadow-soft" style={{ background: 'var(--primary-soft)' }}>
          <img src={`/companions/${who}.png`} alt="" className="absolute inset-0 w-full h-full object-cover object-top" draggable={false} />
          {active && vid && <video src={`/companions/${who}.mp4`} autoPlay loop muted playsInline onError={() => setVid(false)} className="absolute inset-0 w-full h-full object-cover object-top" />}
          {state === 'listening' && <span className="absolute inset-0 rounded-[28%] ring-4 ring-primary animate-pulse" />}
        </div>
      </motion.div>
    )
  }
  const o = COMPANIONS[who]
  const waving = state === 'greeting' || state === 'reminding'
  const mouth: Face['mouth'] = state === 'speaking' ? 'talk' : state === 'celebrating' || state === 'greeting' ? 'happy' : state === 'thinking' || state === 'sleeping' ? 'calm' : 'smile'
  const look = state === 'thinking' ? { x: 2, y: -3 } : { x: 0, y: 0 }
  return (
    <div className={className} style={{ width: size, height: size * 1.05 }} aria-hidden>
      <svg viewBox="0 0 240 252" width="100%" height="100%" style={{ overflow: 'visible' }}>
        <defs>
          <radialGradient id={`halo-${who}`} cx="0.5" cy="0.45" r="0.55">
            <stop offset="0" stopColor="var(--primary-soft)" />
            <stop offset="1" stopColor="var(--primary-soft)" stopOpacity="0" />
          </radialGradient>
          <clipPath id={`clip-${who}`}>
            <path d="M0 0 H240 V240 H0 Z" />
          </clipPath>
        </defs>
        <circle cx="120" cy="118" r="118" fill={`url(#halo-${who})`} />
        <AnimatePresence>
          {state === 'listening' &&
            [0, 1].map((i) => (
              <motion.circle key={i} cx="120" cy="110" r="92" fill="none" stroke="var(--primary)" strokeWidth="3" initial={{ opacity: 0.45, scale: 0.9 }} animate={{ opacity: 0, scale: 1.3 }} exit={{ opacity: 0 }} transition={{ duration: 1.8, repeat: Infinity, delay: i * 0.9 }} style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
            ))}
        </AnimatePresence>
        <motion.g
          clipPath={`url(#clip-${who})`}
          animate={state === 'celebrating' ? { y: [0, -6, 0] } : { y: [0, -1.5, 0] }}
          transition={{ duration: state === 'celebrating' ? 0.7 : 3.4, repeat: Infinity, ease: 'easeInOut' }}
        >
          <motion.g animate={state === 'listening' ? { rotate: 4 } : state === 'thinking' ? { rotate: -3 } : { rotate: 0 }} style={{ transformBox: 'fill-box', transformOrigin: '50% 90%' }}>
            <Figure o={o} face={{ blink: blink && mouth !== 'happy', mouth, look }} />
          </motion.g>
        </motion.g>
        {/* waving hand */}
        <AnimatePresence>
          {(waving || state === 'celebrating') && (
            <motion.g key="hand" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}>
              <path d="M186 240 C184 214 190 192 198 176" stroke={o.clothes} strokeWidth="26" strokeLinecap="round" fill="none" />
              <motion.g
                style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
                animate={{ rotate: [-12, 16, -12] }}
                transition={{ duration: 0.75, repeat: Infinity, ease: 'easeInOut' }}
              >
                <rect x="186" y="132" width="26" height="40" rx="12" fill={SKIN[o.skin ?? 1]} />
                {[0, 1, 2, 3].map((i) => (
                  <rect key={i} x={186 + i * 6.5} y={118 - (i === 1 || i === 2 ? 6 : 0)} width="6.2" height="22" rx="3.1" fill={SKIN[o.skin ?? 1]} />
                ))}
                <rect x="178" y="146" width="16" height="7" rx="3.5" fill={SKIN[o.skin ?? 1]} transform="rotate(-30 186 150)" />
              </motion.g>
            </motion.g>
          )}
        </AnimatePresence>
        {state === 'thinking' &&
          [0, 1, 2].map((i) => <motion.circle key={i} cx={176 + i * 12} cy={52 - i * 7} r={4 + i} fill="var(--primary)" animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.25 }} />)}
        {state === 'celebrating' &&
          [
            [36, 58, '#f2c14e'],
            [206, 40, '#8f7fe0'],
            [24, 140, '#f09a74'],
            [60, 22, '#7fd1ae'],
          ].map(([x, y, c], i) => (
            <motion.circle key={i} cx={x as number} cy={y as number} r="6" fill={c as string} animate={{ scale: [0.3, 1.2, 0.3], opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.2 }} style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
          ))}
        {state === 'supporting' && (
          <motion.path d="M196 40 C190 30 176 34 178 45 C180 54 196 62 196 62 C196 62 212 54 214 45 C216 34 202 30 196 40 Z" fill="#f08a96" animate={{ y: [0, -6, 0], opacity: [0.7, 1, 0.7] }} transition={{ duration: 1.6, repeat: Infinity }} />
        )}
      </svg>
    </div>
  )
}

/** Illustrated scenes for demo memories (no real photos). */
export function Scene({ kind, className = '' }: { kind: string; className?: string }) {
  const common = { viewBox: '0 0 320 200', className, preserveAspectRatio: 'xMidYMid slice', width: '100%', height: '100%' }
  if (kind === 'lake')
    return (
      <svg {...common}>
        <rect width="320" height="200" fill="#e2f0fb" />
        <circle cx="250" cy="52" r="22" fill="#f6dc96" />
        <path d="M0 120 L70 50 L120 100 L170 40 L240 110 L320 70 V200 H0 Z" fill="#9cc3dd" />
        <path d="M150 52 L170 40 L186 56 L172 52 Z" fill="#fff" />
        <path d="M0 130 C80 118 240 118 320 130 V200 H0 Z" fill="#5aa7dc" />
        <path d="M30 150 H90 M140 160 H210 M240 148 H290" stroke="#e2f0fb" strokeWidth="4" strokeLinecap="round" />
        <path d="M40 132 L60 108 L80 132 Z" fill="#f09a74" />
        <path d="M70 132 L86 114 L102 132 Z" fill="#f2c14e" />
      </svg>
    )
  if (kind === 'wedding')
    return (
      <svg {...common}>
        <rect width="320" height="200" fill="#fde6da" />
        <path d="M90 200 V100 C90 50 230 50 230 100 V200" fill="none" stroke="#f09a74" strokeWidth="14" />
        {[...Array(9)].map((_, i) => (
          <circle key={i} cx={96 + i * 16} cy={i < 5 ? 92 - i * 8 : 60 + (i - 4) * 8} r="9" fill={i % 2 ? '#f7b5c8' : '#fff'} />
        ))}
        <circle cx="146" cy="140" r="20" fill="none" stroke="#f2c14e" strokeWidth="7" />
        <circle cx="174" cy="140" r="20" fill="none" stroke="#e0b24a" strokeWidth="7" />
        {[...Array(14)].map((_, i) => (
          <rect key={i} x={(i * 47) % 320} y={(i * 31) % 90} width="6" height="6" rx="1" fill={['#8f7fe0', '#7fd1ae', '#f2c14e'][i % 3]} transform={`rotate(${i * 25} ${(i * 47) % 320} ${(i * 31) % 90})`} />
        ))}
      </svg>
    )
  if (kind === 'graduation')
    return (
      <svg {...common}>
        <rect width="320" height="200" fill="#ece8fb" />
        <path d="M160 50 L240 82 L160 114 L80 82 Z" fill="#2d2547" />
        <path d="M110 94 V128 C130 146 190 146 210 128 V94 L160 114 Z" fill="#3d335f" />
        <path d="M236 84 V128" stroke="#f2c14e" strokeWidth="4" />
        <circle cx="236" cy="132" r="6" fill="#f2c14e" />
        <rect x="60" y="150" width="90" height="26" rx="13" fill="#fff" />
        <rect x="64" y="154" width="10" height="18" rx="5" fill="#e06c75" />
        {[...Array(6)].map((_, i) => (
          <path key={i} d={`M${40 + i * 50} ${30 + (i % 2) * 18} l4 8 l9 1 l-7 6 l2 9 l-8 -5 l-8 5 l2 -9 l-7 -6 l9 -1 Z`} fill="#f2c14e" opacity="0.8" />
        ))}
      </svg>
    )
  if (kind === 'baby')
    return (
      <svg {...common}>
        <rect width="320" height="200" fill="#fcf1d2" />
        <path d="M230 40 A30 30 0 1 0 262 76 A24 24 0 1 1 230 40 Z" fill="#f2c14e" />
        <rect x="70" y="90" width="180" height="80" rx="36" fill="#f6dc96" />
        <path d="M70 120 H250" stroke="#fff" strokeWidth="4" strokeDasharray="6 8" />
        <circle cx="120" cy="96" r="26" fill="#f7d9c2" />
        <path d="M100 86 C110 70 132 70 140 86" fill="#4a2e1f" />
        <circle cx="112" cy="98" r="2.5" fill="#2a1f1a" />
        <circle cx="128" cy="98" r="2.5" fill="#2a1f1a" />
        {[...Array(5)].map((_, i) => (
          <circle key={i} cx={40 + i * 60} cy={30 + (i % 2) * 20} r="3" fill="#e0b24a" />
        ))}
      </svg>
    )
  if (kind === 'dastarkhan')
    return (
      <svg {...common}>
        <rect width="320" height="200" fill="#e1f5ea" />
        <ellipse cx="160" cy="140" rx="150" ry="50" fill="#c8577a" />
        <ellipse cx="160" cy="136" rx="138" ry="42" fill="#f7efe2" />
        <ellipse cx="160" cy="132" rx="34" ry="14" fill="#fff" stroke="#5aa7dc" strokeWidth="4" />
        {[...Array(9)].map((_, i) => (
          <circle key={i} cx={148 + (i % 3) * 12} cy={126 + Math.floor(i / 3) * 5} r="6" fill="#e0a45a" />
        ))}
        <ellipse cx="80" cy="136" rx="22" ry="9" fill="#fff" stroke="#5aa7dc" strokeWidth="3" />
        <ellipse cx="240" cy="136" rx="22" ry="9" fill="#fff" stroke="#5aa7dc" strokeWidth="3" />
        <path d="M222 92 C222 76 258 76 258 92 L262 112 H218 Z" fill="#5aa7dc" />
        <path d="M258 96 C272 96 272 108 262 110" stroke="#5aa7dc" strokeWidth="4" fill="none" />
        <path d="M100 60 Q110 40 100 24 M120 60 Q130 40 120 24" stroke="#9cbf9f" strokeWidth="3" fill="none" opacity="0.6" />
      </svg>
    )
  return (
    <svg {...common}>
      <rect width="320" height="200" fill="#e4eee2" />
      <circle cx="160" cy="100" r="40" fill="#9cbf9f" />
    </svg>
  )
}

/** Photo slot that understands illu:scene:*, illu:avatar:* and signed URLs. */
export function Photo({ src, alt = '', className = '' }: { src?: string | null; alt?: string; className?: string }) {
  if (src?.startsWith('illu:scene:')) return <div className={`overflow-hidden ${className}`} role="img" aria-label={alt}><Scene kind={src.slice(11)} /></div>
  if (src?.startsWith('illu:avatar:'))
    return (
      <div className={`overflow-hidden ${className}`} role="img" aria-label={alt}>
        <Avatar src={src} size={9999} className="!w-full !h-full !rounded-none" />
      </div>
    )
  if (src) return <img src={src} alt={alt} className={`object-cover ${className}`} loading="lazy" />
  return <div className={`bg-bg-2 ${className}`} />
}
