const VARIANT_STYLES = {
  light: 'border-neutral-200/90 bg-white/94 text-neutral-900 shadow-[0_18px_38px_rgba(15,23,42,0.14)] hover:border-neutral-300 hover:bg-white',
  overlay: 'border-white/18 bg-white/14 text-white/78 shadow-[0_18px_36px_rgba(0,0,0,0.2)] hover:border-white/28 hover:bg-white/22 hover:text-white',
  dark: 'border-white/12 bg-black/30 text-white/82 shadow-[0_18px_36px_rgba(0,0,0,0.24)] hover:border-white/20 hover:bg-black/44 hover:text-white',
}

const SIZE_STYLES = {
  sm: 'h-10 w-10 rounded-[16px]',
  md: 'h-12 w-12 rounded-[18px]',
  lg: 'h-14 w-14 rounded-[20px]',
}

export default function CarouselArrowButton({
  direction = 'next',
  label,
  variant = 'light',
  size = 'md',
  disabled = false,
  className = '',
  type = 'button',
  ...props
}) {
  const isPrevious = direction === 'previous'
  const variantStyles = VARIANT_STYLES[variant] ?? VARIANT_STYLES.light
  const sizeStyles = SIZE_STYLES[size] ?? SIZE_STYLES.md

  return (
    <button
      type={type}
      disabled={disabled}
      aria-label={label}
      className={[
        'inline-flex items-center justify-center border backdrop-blur-md transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent disabled:pointer-events-none disabled:opacity-30',
        sizeStyles,
        variantStyles,
        className,
      ].join(' ')}
      {...props}
    >
      <svg className="h-4.5 w-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        {isPrevious ? (
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.85} d="M15 19l-7-7 7-7" />
        ) : (
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.85} d="M9 5l7 7-7 7" />
        )}
      </svg>
    </button>
  )
}
