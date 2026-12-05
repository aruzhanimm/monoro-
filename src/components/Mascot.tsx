import { motion, AnimatePresence } from 'framer-motion'
import { useEffect, useState } from 'react'

export type MascotState = 'idle' | 'greeting' | 'listening' | 'thinking' | 'speaking' | 'reminding' | 'celebrating' | 'supporting' | 'sleeping'
type Props = {
  state?: MascotState
  size?: number
  accessory?: 'none' | 'scarf' | 'flower' | 'glasses' | 'cap'
  color?: string
  className?: string
  level?: number
}

const INK = '#1f2a24'
const fb = { transformBox: 'fill-box' as const, transformOrigin: 'center' }

/** Memoro — a soft "memory sprout" creature. Pure SVG + framer-motion, respects reduced motion. */
export function Mascot({ state = 'idle', size = 160, accessory = 'scarf', color, className, level = 0 }: Props) {
  const [blink, setBlink] = useState(false)
  useEffect(() => {
    if (state === 'sleeping') return
    let t: number
    const loop = () => {
      t = window.setTimeout(() => {
        setBlink(true)
        window.setTimeout(() => setBlink(false), 140)
        loop()
      }, 2600 + Math.random() * 2600)
    }
    loop()
    return () => clearTimeout(t)
  }, [state])

  const happy = state === 'celebrating' || state === 'greeting'
  const look = state === 'thinking' ? { x: 3, y: -4 } : state === 'listening' ? { x: 0, y: -1 } : { x: 0, y: 0 }
  const eyesClosed = state === 'sleeping' || blink

  return (
    <div className={className} style={{ width: size, height: size }} data-color={color} aria-hidden>
      <svg viewBox="0 0 200 200" width="100%" height="100%" style={{ overflow: 'visible' }}>
        <defs>
          <linearGradient id="m-body" x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" stopColor="var(--mascot)" />
            <stop offset="1" stopColor="var(--mascot-2)" />
          </linearGradient>
          <radialGradient id="m-shine" cx="0.35" cy="0.25" r="0.5">
            <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* ground shadow */}
        <motion.ellipse cx="100" cy="190" rx="46" ry="6" fill={INK} opacity={0.1} animate={state === 'celebrating' ? { rx: [46, 34, 46] } : { rx: 46 }} transition={{ duration: 0.8, repeat: Infinity }} />

        {/* listening rings */}
        <AnimatePresence>
          {state === 'listening' &&
            [0, 1, 2].map((i) => (
              <motion.circle
                key={i}
                cx="100"
                cy="115"
                r="70"
                fill="none"
                stroke="var(--mascot-2)"
                strokeWidth="3"
                initial={{ opacity: 0.5, scale: 0.85 }}
                animate={{ opacity: 0, scale: 1.35 + level * 0.3 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 1.8, repeat: Infinity, delay: i * 0.6, ease: 'easeOut' }}
                style={fb}
              />
            ))}
        </AnimatePresence>

        <motion.g
          style={fb}
          animate={
            state === 'celebrating'
              ? { y: [0, -16, 0], scaleY: [1, 1.03, 0.97, 1] }
              : state === 'sleeping'
                ? { scaleY: [1, 1.02, 1], y: 0 }
                : { scaleY: [1, 1.025, 1], y: [0, -1.5, 0] }
          }
          transition={{ duration: state === 'celebrating' ? 0.8 : state === 'sleeping' ? 4.2 : 3.2, repeat: Infinity, ease: 'easeInOut' }}
        >
          {/* sprout */}
          <motion.g
            style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
            animate={state === 'listening' ? { rotate: [0, -8, 8, 0], scaleY: 1.15 } : state === 'sleeping' ? { rotate: 18, scaleY: 0.9 } : { rotate: [-4, 4, -4] }}
            transition={{ duration: state === 'listening' ? 1.4 : 3.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            <path d="M100 46 C100 36 101 28 100 20" stroke="#3f9a6b" strokeWidth="5" strokeLinecap="round" fill="none" />
            <path d="M100 26 C88 10 70 14 70 25 C80 33 92 32 100 26 Z" fill="#6cc28f" />
            <path d="M100 24 C110 6 130 8 131 20 C122 30 108 30 100 24 Z" fill="#86d3a3" />
          </motion.g>

          {/* feet */}
          <ellipse cx="80" cy="182" rx="15" ry="7.5" fill="var(--mascot-2)" />
          <ellipse cx="120" cy="182" rx="15" ry="7.5" fill="var(--mascot-2)" />

          {/* left arm */}
          <motion.ellipse
            cx="38"
            cy="128"
            rx="11"
            ry="18"
            fill="var(--mascot-2)"
            style={{ transformBox: 'fill-box', transformOrigin: '70% 15%' }}
            animate={state === 'supporting' ? { rotate: -55, x: 22, y: 4 } : state === 'celebrating' ? { rotate: [20, 60, 20] } : { rotate: 12 }}
            transition={{ duration: 0.6, repeat: state === 'celebrating' ? Infinity : 0 }}
          />

          {/* body */}
          <path d="M100 42 C150 42 170 82 168 122 C166 164 136 184 100 184 C64 184 34 164 32 122 C30 82 50 42 100 42 Z" fill="url(#m-body)" />
          <path d="M100 42 C150 42 170 82 168 122 C166 164 136 184 100 184 C64 184 34 164 32 122 C30 82 50 42 100 42 Z" fill="url(#m-shine)" />
          <ellipse cx="100" cy="146" rx="42" ry="30" fill="var(--mascot-belly)" opacity="0.9" />

          {/* right arm (waves / holds bell) */}
          <motion.g
            style={{ transformBox: 'fill-box', transformOrigin: '25% 85%' }}
            animate={
              state === 'greeting' || state === 'reminding'
                ? { rotate: [-150, -120, -150] }
                : state === 'supporting'
                  ? { rotate: 55, x: -22, y: 4 }
                  : state === 'celebrating'
                    ? { rotate: [-20, -60, -20] }
                    : { rotate: -12 }
            }
            transition={{ duration: state === 'greeting' || state === 'reminding' ? 0.7 : 0.6, repeat: ['greeting', 'reminding', 'celebrating'].includes(state) ? Infinity : 0, ease: 'easeInOut' }}
          >
            <ellipse cx="162" cy="128" rx="11" ry="18" fill="var(--mascot-2)" />
          </motion.g>

          {/* cheeks */}
          <ellipse cx="64" cy="124" rx="10" ry="6" fill="#f4907e" opacity={happy ? 0.7 : 0.45} />
          <ellipse cx="136" cy="124" rx="10" ry="6" fill="#f4907e" opacity={happy ? 0.7 : 0.45} />

          {/* eyes */}
          {eyesClosed || state === 'celebrating' ? (
            <g stroke={INK} strokeWidth="4.5" strokeLinecap="round" fill="none">
              {state === 'celebrating' ? (
                <>
                  <path d="M68 108 Q78 96 88 108" />
                  <path d="M112 108 Q122 96 132 108" />
                </>
              ) : (
                <>
                  <path d="M68 104 Q78 112 88 104" />
                  <path d="M112 104 Q122 112 132 104" />
                </>
              )}
            </g>
          ) : (
            <g>
              {[78, 122].map((cx) => (
                <g key={cx}>
                  <ellipse cx={cx} cy="102" rx="13" ry={state === 'listening' ? 16 : 15} fill="#fff" />
                  <motion.circle cx={cx} cy="104" r="8.5" fill={INK} animate={{ cx: cx + look.x, cy: 104 + look.y }} transition={{ type: 'spring', stiffness: 120, damping: 14 }} />
                  <motion.circle cx={cx + 3} cy="100" r="3" fill="#fff" animate={{ cx: cx + 3 + look.x, cy: 100 + look.y }} />
                </g>
              ))}
            </g>
          )}

          {/* mouth */}
          {state === 'speaking' ? (
            <motion.ellipse cx="100" cy="132" rx="9" fill="#7a2e2a" animate={{ ry: [2.5, 8, 4, 9, 3] }} transition={{ duration: 0.9, repeat: Infinity }} />
          ) : happy ? (
            <path d="M86 126 Q100 146 114 126 Z" fill="#7a2e2a" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          ) : state === 'sleeping' ? (
            <ellipse cx="100" cy="132" rx="4" ry="3" fill="#7a2e2a" />
          ) : state === 'thinking' ? (
            <path d="M92 132 Q100 128 108 132" stroke={INK} strokeWidth="3.5" strokeLinecap="round" fill="none" />
          ) : (
            <path d="M89 127 Q100 138 111 127" stroke={INK} strokeWidth="3.5" strokeLinecap="round" fill="none" />
          )}

          {/* accessories */}
          {accessory === 'scarf' && (
            <g>
              <path d="M50 150 Q100 176 150 150 L152 162 Q100 190 48 162 Z" fill="#f09a74" />
              <path d="M128 164 L140 192 L126 190 L118 168 Z" fill="#e67f57" />
              <path d="M54 156 Q100 180 146 156" stroke="#fde6da" strokeWidth="2" strokeDasharray="4 5" fill="none" />
            </g>
          )}
          {accessory === 'flower' && (
            <g transform="translate(132 52)">
              {[0, 72, 144, 216, 288].map((a) => (
                <ellipse key={a} cx="0" cy="-9" rx="6" ry="9" fill="#f7b5c8" transform={`rotate(${a})`} />
              ))}
              <circle r="5" fill="#f2c14e" />
            </g>
          )}
          {accessory === 'glasses' && (
            <g stroke={INK} strokeWidth="3.5" fill="none">
              <circle cx="78" cy="103" r="17" />
              <circle cx="122" cy="103" r="17" />
              <path d="M95 101 Q100 97 105 101" />
            </g>
          )}
          {accessory === 'cap' && (
            <g>
              <path d="M56 70 Q100 18 144 70 Q100 58 56 70 Z" fill="#8f7fe0" />
              <path d="M54 70 Q100 58 146 70 L146 78 Q100 66 54 78 Z" fill="#b4a8f0" />
              <circle cx="100" cy="34" r="9" fill="#f2c14e" />
            </g>
          )}
        </motion.g>

        {/* state props */}
        <AnimatePresence>
          {state === 'thinking' && (
            <motion.g key="think" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {[0, 1, 2].map((i) => (
                <motion.circle key={i} cx={150 + i * 13} cy={44 - i * 6} r={4 + i} fill="var(--mascot-2)" animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.25 }} />
              ))}
            </motion.g>
          )}
          {state === 'reminding' && (
            <motion.g key="bell" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, rotate: [-14, 14, -14] }} exit={{ opacity: 0 }} transition={{ rotate: { duration: 0.5, repeat: Infinity } }} style={{ transformBox: 'fill-box', transformOrigin: '50% 0%' }}>
              <path d="M38 40 Q38 22 52 22 Q66 22 66 40 L70 48 L34 48 Z" fill="#f2c14e" stroke="#c99a25" strokeWidth="2" />
              <circle cx="52" cy="52" r="5" fill="#c99a25" />
            </motion.g>
          )}
          {state === 'supporting' && (
            <motion.path
              key="heart"
              d="M100 30 C92 18 74 22 76 36 C78 48 100 58 100 58 C100 58 122 48 124 36 C126 22 108 18 100 30 Z"
              fill="#f08a96"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: [0.7, 1, 0.7], scale: [0.9, 1.05, 0.9], y: [-2, -8, -2] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.6, repeat: Infinity }}
              style={fb}
            />
          )}
          {state === 'sleeping' && (
            <motion.g key="z" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {[0, 1, 2].map((i) => (
                <motion.text key={i} x={140 + i * 12} y={50 - i * 12} fontSize={14 + i * 4} fontWeight="800" fill="var(--mascot-2)" animate={{ opacity: [0, 1, 0], y: [0, -10] }} transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.7 }}>
                  z
                </motion.text>
              ))}
            </motion.g>
          )}
          {state === 'celebrating' && (
            <motion.g key="spark" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {[
                [30, 50, '#f2c14e'],
                [170, 46, '#8f7fe0'],
                [20, 120, '#f09a74'],
                [182, 112, '#5aa7dc'],
                [56, 18, '#7fd1ae'],
                [148, 14, '#f08a96'],
              ].map(([x, y, c], i) => (
                <motion.path
                  key={i}
                  d={`M${x} ${(y as number) - 8} L${(x as number) + 2.5} ${(y as number) - 2.5} L${(x as number) + 8} ${y} L${(x as number) + 2.5} ${(y as number) + 2.5} L${x} ${(y as number) + 8} L${(x as number) - 2.5} ${(y as number) + 2.5} L${(x as number) - 8} ${y} L${(x as number) - 2.5} ${(y as number) - 2.5} Z`}
                  fill={c as string}
                  animate={{ scale: [0.4, 1.2, 0.4], rotate: [0, 90] }}
                  transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.15 }}
                  style={fb}
                />
              ))}
            </motion.g>
          )}
        </AnimatePresence>
      </svg>
    </div>
  )
}
