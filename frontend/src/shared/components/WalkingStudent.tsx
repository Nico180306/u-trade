interface WalkingStudentProps {
  className?: string
  pose?: 'walk' | 'wave'
}

export function WalkingStudent({ className, pose = 'walk' }: WalkingStudentProps) {
  const isWaving = pose === 'wave'

  return (
    <svg viewBox="0 0 48 72" fill="none" aria-hidden="true" className={className}>
      <g strokeLinecap="round">
        <line
          x1="24"
          y1="44"
          x2="24"
          y2="66"
          strokeWidth={6}
          className={isWaving ? 'stroke-ink-700' : 'walker-swing stroke-ink-700'}
          transform={isWaving ? 'rotate(8 24 44)' : undefined}
        />
        <line
          x1="24"
          y1="28"
          x2="24"
          y2="42"
          strokeWidth={5}
          className={isWaving ? 'stroke-brand-700' : 'walker-swing-reverse stroke-brand-700'}
        />
        <rect x="10" y="24" width="12" height="18" rx="4" className="fill-brand-spark" />
        <rect x="17" y="23" width="14" height="24" rx="6" className="fill-brand-500" />
        <line x1="19" y1="26" x2="20" y2="40" strokeWidth={2.5} className="stroke-[#c96f2b]" />
        <circle cx="25" cy="13" r="7.5" className="fill-[#f2c49b]" />
        <path
          d="M17.6 12.2A7.5 7.5 0 0 1 32.4 11.6C28.5 11.8 25.5 10.4 23.6 8.2 22.4 10.6 20.4 12 17.6 12.2Z"
          className="fill-[#202b2a]"
        />
        <line
          x1="24"
          y1="44"
          x2="24"
          y2="66"
          strokeWidth={6}
          className={isWaving ? 'stroke-ink-900' : 'walker-swing-reverse stroke-ink-900'}
          transform={isWaving ? 'rotate(-8 24 44)' : undefined}
        />
        {isWaving ? (
          <g className="walker-wave">
            <line x1="28" y1="28" x2="38" y2="16" strokeWidth={5} className="stroke-brand-700" />
            <circle cx="39.5" cy="14" r="3.5" className="fill-[#f2c49b]" />
          </g>
        ) : (
          <line x1="24" y1="28" x2="24" y2="42" strokeWidth={5} className="walker-swing stroke-brand-700" />
        )}
      </g>
    </svg>
  )
}
