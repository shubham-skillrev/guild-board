'use client'

import Link from 'next/link'
import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { enterGuestMode } from '@/app/actions/guest'

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginPageFallback />}>
      <LoginPageContent />
    </Suspense>
  )
}

function LoginPageContent() {
  const [isAuthed, setIsAuthed] = useState(false)
  const [checkingAuth, setCheckingAuth] = useState(true)
  const router = useRouter()
  const searchParams = useSearchParams()
  const oauthError = searchParams.get('error')
  const oauthErrorMessage =
    oauthError === 'domain_not_allowed'
      ? 'Only @skillrev.dev Google accounts are allowed.'
      : oauthError
        ? 'Google sign-in failed. Please try again.'
        : ''

  useEffect(() => {
    let mounted = true
    const supabase = createClient()

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!mounted) return
      setIsAuthed(!!user)
      setCheckingAuth(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsAuthed(!!session?.user)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  if (checkingAuth) {
    return <LoginPageFallback />
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-parchment pattern-asanoha glow-saffron">
      <div className="w-full max-w-sm space-y-6 p-8">
        {/* Logo */}
        <div className="text-center space-y-3">
          <div className="text-saffron-text text-2xl">◈</div>
          <h1 className="font-serif text-[2.25rem] font-normal leading-tight text-ink tracking-[-0.012em]">
            Welcome back
          </h1>
          <p className="text-sm text-ink-soft">
            Sign in to your engineering guild
          </p>
          <p className="text-[11px] text-cha">Only @skillrev.dev accounts are allowed</p>
        </div>

        {!isAuthed ? (
          <>
            <form action="/api/auth/login" method="POST" className="space-y-3">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-3 px-5 py-2.5 bg-paper border border-border-strong rounded-(--radius-control) text-ink text-sm font-medium hover:bg-kinu transition-all"
              >
                <svg className="w-4.5 h-4.5" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                </svg>
                Sign in with Google
              </button>
              {oauthErrorMessage && (
                <div className="p-3 bg-vermillion-light border border-vermillion/20 rounded-(--radius-control) text-xs text-vermillion-text">
                  {oauthErrorMessage}
                </div>
              )}
            </form>

            {/* Same guest mode as the landing page: every member page, read-only. */}
            <div className="flex items-center gap-3 text-[11px] text-cha" aria-hidden>
              <span className="h-px flex-1 bg-border" />
              or
              <span className="h-px flex-1 bg-border" />
            </div>
            <form action={enterGuestMode}>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center px-5 py-2.5 rounded-(--radius-control) text-sm font-medium text-ink-soft hover:text-ink hover:bg-kinu/50 transition-colors"
              >
                Look around as a guest
              </button>
            </form>
          </>
        ) : (
          <div className="space-y-3">
            <div className="rounded-(--radius-control) border border-border bg-paper px-4 py-3 text-center text-[13px] text-ink-soft">
              You are already signed in.
            </div>
            <button
              type="button"
              onClick={() => router.push('/board')}
              className="w-full inline-flex items-center justify-center px-5 py-2.5 bg-ink text-parchment rounded-full text-sm font-semibold hover:bg-ink/85 transition-all"
            >
              Continue to Board
            </button>
          </div>
        )}

        <p className="text-center text-[12px] text-cha">
          <Link href="/about" className="hover:text-ink transition-colors">← What is GuildBoard?</Link>
        </p>
      </div>
    </div>
  )
}

function LoginPageFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-parchment pattern-asanoha glow-saffron">
      <div className="w-full max-w-sm p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-6 w-32 mx-auto rounded bg-kinu/60" />
          <div className="h-10 rounded-(--radius-control) bg-kinu/60" />
          <div className="h-10 rounded-(--radius-control) bg-kinu/60" />
          <div className="h-10 rounded-(--radius-control) bg-kinu/60" />
        </div>
      </div>
    </div>
  )
}
