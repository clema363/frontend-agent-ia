import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

// Column width (w-80) plus the gap (gap-3): one arrow click moves the board by one column.
const COLUMN_STEP = 320 + 12

// Horizontal board container. The board moves left and right with:
// - a horizontal swipe, Shift + wheel, or a plain vertical wheel outside a scrollable column;
// - click-and-drag on the board background (not on a card);
// - the arrow buttons shown on each edge while there is more board on that side.
export function BoardScroller({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; scrollLeft: number; pointerId: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [edges, setEdges] = useState({ left: false, right: false })

  useEffect(() => {
    const board = ref.current
    if (!board) return
    const update = () =>
      setEdges({
        left: board.scrollLeft > 1,
        right: board.scrollLeft + board.clientWidth < board.scrollWidth - 1,
      })
    update()
    // React's onWheel is passive, so preventDefault needs a native listener.
    const onWheel = (event: WheelEvent) => {
      if (event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return
      const list = (event.target as HTMLElement).closest<HTMLElement>('[data-column-list]')
      if (list && list.scrollHeight > list.clientHeight) return
      if (board.scrollWidth <= board.clientWidth) return
      event.preventDefault()
      board.scrollLeft += event.deltaY
    }
    const observer = new ResizeObserver(update)
    observer.observe(board)
    for (const child of board.children) observer.observe(child)
    board.addEventListener('scroll', update, { passive: true })
    board.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      observer.disconnect()
      board.removeEventListener('scroll', update)
      board.removeEventListener('wheel', onWheel)
    }
  }, [])

  function scrollBy(direction: -1 | 1) {
    ref.current?.scrollBy({ left: direction * COLUMN_STEP, behavior: 'smooth' })
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.pointerType === 'touch') return
    // Only the board background pans: cards, buttons and links keep their own behavior.
    if ((event.target as HTMLElement).closest('article, button, a, input, [role="menu"]')) return
    const board = ref.current
    if (!board) return
    drag.current = { x: event.clientX, scrollLeft: board.scrollLeft, pointerId: event.pointerId }
    board.setPointerCapture(event.pointerId)
    setDragging(true)
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current || !ref.current) return
    ref.current.scrollLeft = drag.current.scrollLeft - (event.clientX - drag.current.x)
  }

  function endDrag() {
    if (drag.current && ref.current?.hasPointerCapture(drag.current.pointerId)) {
      ref.current.releasePointerCapture(drag.current.pointerId)
    }
    drag.current = null
    setDragging(false)
  }

  return (
    <div className="relative flex min-h-0 flex-1">
      <div
        ref={ref}
        className={cn(
          'flex min-h-0 flex-1 gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain scrollbar-thin',
          dragging ? 'cursor-grabbing select-none' : 'cursor-grab',
          className,
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {children}
      </div>
      <EdgeButton side="left" visible={edges.left} onClick={() => scrollBy(-1)} />
      <EdgeButton side="right" visible={edges.right} onClick={() => scrollBy(1)} />
    </div>
  )
}

function EdgeButton({ side, visible, onClick }: { side: 'left' | 'right'; visible: boolean; onClick: () => void }) {
  const Icon = side === 'left' ? ChevronLeft : ChevronRight
  return (
    <button
      type="button"
      aria-label={side === 'left' ? 'Scroll board left' : 'Scroll board right'}
      tabIndex={visible ? 0 : -1}
      onClick={onClick}
      className={cn(
        'absolute top-1/2 z-10 flex size-8 -translate-y-1/2 items-center justify-center rounded-full border bg-background/90 text-muted-foreground shadow-md backdrop-blur transition-[opacity,color] duration-150 hover:text-foreground',
        side === 'left' ? 'left-2' : 'right-2',
        visible ? 'opacity-100' : 'pointer-events-none opacity-0',
      )}
    >
      <Icon className="size-4" />
    </button>
  )
}
