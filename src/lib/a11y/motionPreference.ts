'use client'

import { useSyncExternalStore } from 'react'

/**
 * The in-app "Reduce motion" switch (WCAG 2.2.2, 2.3.3).
 *
 * Like the theme, it lives in one place: the `reduce-motion` class on <html>,
 * set before first paint by the root layout's inline script from the
 * `gb-motion` key. CSS reads the class (globals.css mirrors every
 * prefers-reduced-motion rule under `:root.reduce-motion`, and the
 * `motion-safe:` / `motion-reduce:` variants honour it); framer-motion reads
 * it through the MotionConfig in Providers. The OS setting still applies on
 * its own: this can only add reduction, never remove it.
 */
export const MOTION_KEY = 'gb-motion'

const subscribe = (onChange: () => void) => {
  const mo = new MutationObserver(onChange)
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => mo.disconnect()
}
const getSnapshot = () => document.documentElement.classList.contains('reduce-motion')

/** True when the member has switched motion off in the app. */
export function useReduceMotionSetting() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}

export function setReduceMotion(on: boolean) {
  document.documentElement.classList.toggle('reduce-motion', on)
  try { localStorage.setItem(MOTION_KEY, on ? 'reduce' : 'full') } catch {}
}

/** For effects and event handlers: the OS setting or the in-app switch. */
export function prefersReducedMotion() {
  return (
    document.documentElement.classList.contains('reduce-motion') ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}
