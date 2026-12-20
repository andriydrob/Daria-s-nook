const tones = ['bg-accent-soft text-accent', 'bg-forest-soft text-forest', 'bg-surface-2 text-wood-dark dark:text-ink']

// Same name always gets the same tone, so a person's placeholder never changes color between screens
const toneFor = (name: string) => tones[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % tones.length]

const initials = (name: string) =>
  name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')

type Props = { name: string; url?: string | null; size?: number }

export function Avatar({ name, url, size = 48 }: Props) {
  const style = { width: size, height: size, fontSize: size * 0.38 }
  if (url) {
    return <img src={url} alt="" style={style} className="shrink-0 rounded-full object-cover" />
  }
  return (
    <span
      aria-hidden="true"
      style={style}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-serif font-semibold ${toneFor(name)}`}
    >
      {initials(name) || '?'}
    </span>
  )
}
