export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id="lg-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8fdcb8" />
          <stop offset="1" stopColor="#3f9a71" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="20" fill="url(#lg-mark)" />
      <path d="M32 50 C19 50 14 41 14 33 C14 23 21 17 32 17 C43 17 50 23 50 33 C50 41 45 50 32 50 Z" fill="#fff" opacity="0.95" />
      <circle cx="26" cy="32" r="3.2" fill="#1d2a23" />
      <circle cx="38" cy="32" r="3.2" fill="#1d2a23" />
      <path d="M27.5 39 Q32 43 36.5 39" stroke="#1d2a23" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M32 17 V10" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <path d="M32 12 C27 5 20 7 21 12 C25 15 29 15 32 12 Z" fill="#fff" />
      <path d="M32 11 C37 3 45 5 44 10 C40 14 35 14 32 11 Z" fill="#e1f5ea" />
    </svg>
  )
}

export function Logo({ size = 36, tag = true }: { size?: number; tag?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <LogoMark size={size} />
      <div className="font-display font-bold text-[1.35rem] leading-none tracking-tight text-ink">
        ESIM
        {tag && <span className="ml-1.5 align-middle text-[0.62rem] font-sans font-black px-1.5 py-0.5 rounded-md bg-primary text-primary-ink">AI</span>}
      </div>
    </div>
  )
}
