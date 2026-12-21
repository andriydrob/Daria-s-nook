import { BookCover } from './BookCover'

export type BookPose = 'closed' | 'open' | 'paused'

type Props = { title: string; author: string; coverUrl: string | null; page: number; pose: BookPose }

// Cover angle and how far the whole book slides right so the open spread stays centred
const POSES: Record<BookPose, { cover: number; shift: string }> = {
  closed: { cover: 0, shift: '0%' },
  open: { cover: -180, shift: '50%' },
  paused: { cover: -125, shift: '30%' }, // half-closed, like a book put down for a moment
}

const EASE = 'duration-[900ms] ease-[cubic-bezier(0.45,0,0.2,1)] motion-reduce:duration-0'

/** Lines of text drawn as bars: the pages only hint at text, like an illustration. */
function PageLines({ count, from }: { count: number; from: number }) {
  return (
    <span aria-hidden="true" className="flex flex-col gap-[7px]">
      {Array.from({ length: count }, (_, i) => (
        // Fixed pseudo-random widths: the same book looks the same on every render
        <span key={i} className="h-[2px] rounded-full bg-ink/12" style={{ width: `${[92, 100, 84, 96, 70, 100, 88, 60][(i + from) % 8]}%` }} />
      ))}
    </span>
  )
}

/**
 * A book drawn with CSS 3D: the cover is a card hinged on the spine. Opening turns it 180°
 * so its back becomes the left page (title and author); the right page stays in place.
 * The pose changes with the timer: open while reading, half-closed on pause, closed when finished.
 */
export function OpenBook({ title, author, coverUrl, page, pose }: Props) {
  const { cover, shift } = POSES[pose]
  return (
    // Same view-transition name as the cover on the book page: the browser glides one into the other
    <div className="w-36 [perspective:1400px]" style={{ viewTransitionName: 'book-cover' }} role="img" aria-label={`${title}, ${author}`}>
      <div className={`relative aspect-[2/3] transition-transform [transform-style:preserve-3d] ${EASE}`} style={{ transform: `translateX(${shift})` }}>
        {/* Back cover peeking out behind the pages, then the right page with a few page edges for thickness */}
        <div aria-hidden="true" className="absolute -inset-y-1 left-0 -right-1 rounded-r-md bg-wood-dark shadow-[6px_10px_18px_rgb(0_0_0/0.22)]" />
        <div className="absolute inset-0 rounded-r-sm bg-surface shadow-[2px_1px_0_var(--color-surface-2),3px_2px_0_var(--color-line)]">
          {/* Gutter shade: pages curve into the spine */}
          <span aria-hidden="true" className="absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-ink/15 to-transparent" />
          <div className="relative flex h-full flex-col justify-between px-3 pt-6 pb-2">
            <PageLines count={13} from={3} />
            <span className="self-end text-[0.6rem] text-ink-muted tabular-nums">{page + 1}</span>
          </div>
        </div>

        {/* The cover: front = the real cover, back = the inside cover with the first page */}
        <div className={`absolute inset-0 origin-left transition-transform [transform-style:preserve-3d] ${EASE}`} style={{ transform: `rotateY(${cover}deg)` }}>
          <div className="absolute inset-0 [backface-visibility:hidden]">
            <BookCover title={title} author={author} url={coverUrl} className="w-full" />
          </div>
          <div className="absolute -inset-y-1 -left-1 right-0 rounded-l-md bg-wood-dark p-1 pr-0 [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <div className="relative flex h-full flex-col justify-between rounded-l-sm bg-surface px-3 pt-3 pb-1">
              <span aria-hidden="true" className="absolute inset-y-0 right-0 w-5 bg-gradient-to-l from-ink/15 to-transparent" />
              <div className="relative">
                <p className="line-clamp-2 text-center font-serif text-[0.7rem] leading-tight font-semibold">{title}</p>
                <p className="mt-0.5 mb-3 line-clamp-1 text-center text-[0.6rem] text-ink-muted">{author}</p>
                <PageLines count={9} from={0} />
              </div>
              <span className="text-[0.6rem] text-ink-muted tabular-nums">{page}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
