import { t } from '../i18n/uk'
import { useState, type CSSProperties } from 'react'

type Props = { title: string; author?: string; url?: string | null; className?: string; style?: CSSProperties }

/**
 * Book cover with a fixed 2:3 ratio (no layout jump while loading).
 * Many Open Library books have no cover, so we fall back to a "cloth-bound" cover with the title.
 */
export function BookCover({ title, author, url, className = 'w-28', style }: Props) {
  const [failed, setFailed] = useState(false)
  const showImage = url && !failed

  return (
    <div style={style} className={`relative aspect-[2/3] shrink-0 overflow-hidden rounded-r-md rounded-l-sm shadow-cover ${className}`}>
      {showImage ? (
        <img
          src={url}
          alt={t.common.coverAlt(title)}
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full bg-surface-2 object-cover"
        />
      ) : (
        <div role="img" aria-label={t.common.coverAlt(title)} className="flex h-full w-full flex-col justify-between bg-forest p-2.5 text-bg">
          <span className="line-clamp-4 font-serif text-sm leading-tight font-semibold">{title}</span>
          {author && <span className="line-clamp-2 text-[0.65rem] opacity-80">{author}</span>}
        </div>
      )}
      {/* Spine highlight: a thin gradient on the left edge makes flat images look like real books */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/25 to-transparent" />
    </div>
  )
}
