'use client'

import { Broadcast, ShieldCheck, SquaresFour, Trophy } from '@phosphor-icons/react/dist/ssr'
import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { UserAvatar } from '@/components/ui/UserAvatar'
import { useUnseenDigest } from '@/lib/bytes/useUnseenDigest'
import { cn } from '@/lib/utils/cn'
import { HIDE_BYTES } from '@/lib/experiment'

interface NavLinksProps {
  role?: string
  username?: string | null
  isGuest?: boolean
}

export function DesktopNavLinks({ role }: NavLinksProps) {
  const pathname = usePathname()
  const { unseen: unseenBytes } = useUnseenDigest()
  const isBoard = pathname.startsWith('/board')
  const isBytes = pathname.startsWith('/bytes')
  const isLeaders = pathname.startsWith('/leaderboard')
  const isAdmin = pathname.startsWith('/admin')

  return (
    <nav className="hidden md:flex items-center gap-0.5 text-[13px] font-medium">
      <Link
        href="/board"
        aria-current={isBoard ? 'page' : undefined}
        className={cn(
          'hit-area relative px-3 py-2 border-b-2 transition-colors press',
          isBoard ? 'text-ink border-saffron' : 'text-ink-soft border-transparent hover:text-ink'
        )}
      >
        Board
      </Link>
      {!HIDE_BYTES && <Link
        href="/bytes"
        aria-current={isBytes ? 'page' : undefined}
        className={cn(
          'hit-area relative px-3 py-2 border-b-2 transition-colors press',
          isBytes ? 'text-ink border-saffron' : 'text-ink-soft border-transparent hover:text-ink'
        )}
      >
        Bytes
        {/* A digest published since this browser last opened the page. Dropped
            the moment you are on /bytes, so it never sits there while you read
            the thing it is pointing at. */}
        {unseenBytes && !isBytes && (
          <>
            <span aria-hidden className="absolute top-1.5 right-0.5 w-1.5 h-1.5 rounded-full bg-saffron" />
            <span className="sr-only">, new digest</span>
          </>
        )}
      </Link>}
      <Link
        href="/leaderboard"
        aria-current={isLeaders ? 'page' : undefined}
        className={cn(
          'hit-area relative px-3 py-2 border-b-2 transition-colors press',
          isLeaders ? 'text-ink border-saffron' : 'text-ink-soft border-transparent hover:text-ink'
        )}
      >
        Guild hall
      </Link>
      {(role === 'admin' || role === 'viewer') && (
        <Link
          href="/admin"
          aria-current={isAdmin ? 'page' : undefined}
          className={cn(
            'hit-area relative px-3 py-2 border-b-2 transition-colors press',
            isAdmin ? 'text-saffron-text border-saffron' : 'text-saffron-text border-transparent hover:text-saffron-text'
          )}
        >
          {role === 'viewer' ? 'Analytics' : 'Admin'}
        </Link>
      )}
    </nav>
  )
}

export function MobileBottomNav({ role, username, isGuest }: NavLinksProps) {
  const pathname = usePathname()
  const isBoard = pathname.startsWith('/board')
  const isLeaders = pathname.startsWith('/leaderboard')
  const isAdmin = pathname.startsWith('/admin')
  const isProfile = pathname.startsWith('/profile')
  const isBytes = pathname.startsWith('/bytes')
  const { unseen: unseenBytes } = useUnseenDigest()

  // Board and Leaders always; Bytes, Admin and You when they apply. A
  // guest has no profile to open. Written out as literals so Tailwind
  // generates each class.
  const tabCount = 2 + (isGuest ? 0 : 1) + (HIDE_BYTES ? 0 : 1) + (role === 'admin' || role === 'viewer' ? 1 : 0)
  const cols = { 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4', 5: 'grid-cols-5' }[tabCount] ?? 'grid-cols-5'

  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  const nav = (
    /* Same material as the top bar. `material-chrome` mixes the page ground
       with transparency, and on a near-black page that lands on the ground
       colour itself, so it read as a flat opaque strip. Paper sits a step
       above the ground, so the blur is actually visible against it. */
    <nav className="md:hidden fixed inset-x-0 bottom-0 z-(--z-chrome) bg-paper/80 backdrop-blur-xl border-t border-border pb-[env(safe-area-inset-bottom)]">
      <div className={cn('grid px-2 py-1.5', cols)}>
        <Link
          href="/board"
          aria-current={isBoard ? 'page' : undefined}
          className={cn(
            'flex flex-col items-center justify-center gap-1 py-1.5 text-[12px] transition-colors rounded-(--radius-control) press-sm',
            isBoard ? 'text-ink bg-kinu/80' : 'text-ink-soft hover:text-ink'
          )}
        >
          <SquaresFour aria-hidden className="w-4.5 h-4.5" />
          <span>Board</span>
        </Link>
        {!HIDE_BYTES && (
          <Link
            href="/bytes"
            aria-current={isBytes ? 'page' : undefined}
            className={cn(
              'relative flex flex-col items-center justify-center gap-1 py-1.5 text-[12px] transition-colors rounded-(--radius-control) press-sm',
              isBytes ? 'text-ink bg-kinu/80' : 'text-ink-soft hover:text-ink'
            )}
          >
            <Broadcast aria-hidden className="w-4.5 h-4.5" />
            <span>Bytes</span>
            {/* Same "new digest" dot as the desktop nav, dropped while on /bytes. */}
            {unseenBytes && !isBytes && (
              <>
                <span aria-hidden className="absolute top-1.5 right-[calc(50%-14px)] w-1.5 h-1.5 rounded-full bg-saffron" />
                <span className="sr-only">, new digest</span>
              </>
            )}
          </Link>
        )}
        <Link
          href="/leaderboard"
          aria-current={isLeaders ? 'page' : undefined}
          className={cn(
            'flex flex-col items-center justify-center gap-1 py-1.5 text-[12px] transition-colors rounded-(--radius-control) press-sm',
            isLeaders ? 'text-ink bg-kinu/80' : 'text-ink-soft hover:text-ink'
          )}
        >
          <Trophy aria-hidden className="w-4.5 h-4.5" />
          <span>Hall</span>
        </Link>
        {(role === 'admin' || role === 'viewer') && (
          <Link
            href="/admin"
            aria-current={isAdmin ? 'page' : undefined}
            className={cn(
              'flex flex-col items-center justify-center gap-1 py-1.5 text-[12px] transition-colors rounded-(--radius-control) press-sm',
              isAdmin ? 'text-saffron-text bg-saffron-light/60' : 'text-saffron-text hover:text-saffron-text'
            )}
          >
            <ShieldCheck aria-hidden className="w-4.5 h-4.5" />
            <span>{role === 'viewer' ? 'Analytics' : 'Admin'}</span>
          </Link>
        )}
        {!isGuest && (
          <Link
            href="/profile"
            aria-current={isProfile ? 'page' : undefined}
            className={cn(
              'flex flex-col items-center justify-center gap-1 py-1 text-[12px] transition-colors rounded-(--radius-control) press-sm',
              isProfile ? 'text-ink bg-kinu/80' : 'text-ink-soft hover:text-ink'
            )}
          >
            <span aria-hidden className="w-5.5 h-5.5 rounded-full overflow-hidden border border-border-strong">
              <UserAvatar username={username ?? 'user'} size={22} />
            </span>
            <span>You</span>
          </Link>
        )}
      </div>
    </nav>
  )

  if (!mounted) return null
  return createPortal(nav, document.body)
}