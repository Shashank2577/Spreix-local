import tile from '../../../../build/icons/128x128.png'

/** The Spreix mark: an S on a rounded square, in the text colour (white on the recording pill). */
export function Logo({ size = 28, className = 'text-ink' }: { size?: number; className?: string }) {
  return (
    <svg data-testid="logo" role="img" aria-label="Spreix Local" width={size} height={size} viewBox="0 0 100 100" className={`shrink-0 ${className}`}>
      <rect width="100" height="100" rx="24" fill="currentColor" />
      <text x="50" y="72" textAnchor="middle" fontFamily="Plus Jakarta Sans, system-ui, sans-serif" fontWeight="700" fontSize="64" className="fill-bg">S</text>
    </svg>
  )
}

/** The mark with the name next to it, as on spreix.xyz. Sized by its height. */
export function Wordmark({ height = 32 }: { height?: number }) {
  return (
    <span data-testid="wordmark" role="img" aria-label="Spreix Local" className="inline-flex shrink-0 items-center text-ink" style={{ height, gap: height * 0.35 }}>
      <Logo size={height} />
      <span style={{ fontSize: height * 0.72, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1 }}>spreix</span>
      <span style={{ fontSize: height * 0.72, fontWeight: 500, letterSpacing: '-0.02em', lineHeight: 1, color: 'var(--muted)' }}>local</span>
    </span>
  )
}

/** The app tile used by the call prompt and its onboarding illustration. */
export function AppIcon({ className }: { className: string }) {
  return <picture className={className}>
    <source media="(prefers-color-scheme: dark)" srcSet="./prompt-icon-dark.png" />
    <img src={tile} alt="" className="size-full" />
  </picture>
}
