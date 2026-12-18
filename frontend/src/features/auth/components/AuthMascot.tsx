import type { CSSProperties } from 'react'

export type AuthMascotMood = 'waving' | 'idle' | 'watching' | 'covering' | 'peeking' | 'worried'

export interface AuthMascotProps {
  mood: AuthMascotMood
  lookX: number
}

export function AuthMascot({ mood, lookX }: AuthMascotProps) {
  return (
    <svg
      viewBox="0 0 120 80"
      fill="none"
      aria-hidden="true"
      data-mood={mood}
      style={{ '--look-x': `${lookX * 3}px`, '--look-tilt': `${lookX * 4}deg` } as CSSProperties}
      className="auth-mascot h-24 w-auto"
    >
      <rect x="28" y="62" width="64" height="30" rx="16" className="fill-brand-500" />
      <rect x="40" y="62" width="6" height="18" rx="3" className="fill-brand-spark" />
      <rect x="74" y="62" width="6" height="18" rx="3" className="fill-brand-spark" />
      <g className="mascot-head">
        <circle cx="60" cy="40" r="22" className="fill-[#f2c49b]" />
        <path
          d="M38.4 37.6A22 22 0 0 1 81.8 36.4C70.5 37.2 61.6 33 56 26.4 52.6 33.4 46.6 37.2 38.4 37.6Z"
          className="fill-[#202b2a]"
        />
        <circle cx="47" cy="49" r="3.5" className="fill-[#eaa985] opacity-60" />
        <circle cx="73" cy="49" r="3.5" className="fill-[#eaa985] opacity-60" />
        <g className="mascot-brows stroke-[#202b2a]" strokeWidth={2} strokeLinecap="round">
          <path d="M48 36.5l6 1.5" />
          <path d="M72 36.5l-6 1.5" />
        </g>
        <g className="mascot-eyes">
          <g className="mascot-pupils fill-[#202b2a]">
            <ellipse cx="52" cy="42" rx="2.6" ry="3.2" />
            <ellipse cx="68" cy="42" rx="2.6" ry="3.2" />
          </g>
        </g>
        <path d="M54 51q6 5 12 0" strokeWidth={2.2} strokeLinecap="round" className="mascot-smile stroke-[#202b2a]" />
        <path d="M54 54q6-4 12 0" strokeWidth={2.2} strokeLinecap="round" className="mascot-frown stroke-[#202b2a]" />
      </g>
      <g className="mascot-hand mascot-hand-left">
        <rect x="40" y="92" width="14" height="22" rx="7" className="fill-brand-500" />
        <circle cx="47" cy="92" r="7.5" className="fill-[#f2c49b]" />
      </g>
      <g className="mascot-hand mascot-hand-right">
        <g className="mascot-wave">
          <rect x="66" y="92" width="14" height="22" rx="7" className="fill-brand-500" />
          <circle cx="73" cy="92" r="7.5" className="fill-[#f2c49b]" />
        </g>
      </g>
    </svg>
  )
}
