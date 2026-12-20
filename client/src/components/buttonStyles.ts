export type ButtonVariant = 'primary' | 'secondary' | 'ghost'

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent shadow-soft',
  secondary: 'bg-forest-soft text-forest',
  ghost: 'bg-transparent text-ink-muted',
}

/** Shared by <Button> and by links that should look like buttons. */
export const buttonClass = (variant: ButtonVariant = 'primary') =>
  // min-h-12 = 48px touch target; active:scale gives tactile feedback without relying on hover
  `inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 font-semibold transition
   active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100 ${variants[variant]}`
