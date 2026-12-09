'use client'

import { SignOut } from '@phosphor-icons/react/dist/ssr'

export function LogoutButton() {
  return (
    <form action="/api/auth/logout" method="POST">
      <button
        type="submit"
        // The button stays compact in the header; hit-area makes it 44px to tap.
        className="hit-area relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-(--radius-control) text-[13px] text-cha hover:bg-vermillion-light hover:text-vermillion-text transition-all"
      >
        <SignOut aria-hidden className="w-4 h-4 sm:hidden" />
        <span className="hidden sm:inline">Sign out</span>
        <span className="sm:hidden">Out</span>
      </button>
    </form>
  )
}
