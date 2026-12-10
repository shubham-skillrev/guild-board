// ROUTE: /meet/mock/boss (dev only: 404 in production)
// PURPOSE: The Boss Round's write stage as an attendee sees it (a laptop, or
//          a phone with "Code here"), on fake data: the JavaScript | Python
//          picker, the editor and the tests running in this browser.
//          Nothing is sent. ?look=classic for the fallback look.

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { BossMock } from './BossMock'

export const metadata: Metadata = { title: 'Boss Round mock' }

export default async function BossMockPage({ searchParams }: { searchParams: Promise<{ look?: string; problem?: string }> }) {
  if (process.env.NODE_ENV === 'production') notFound()
  const q = await searchParams
  return <BossMock look={q.look === 'classic' ? 'classic' : 'arcade'} problem={Number(q.problem) || 4} />
}
