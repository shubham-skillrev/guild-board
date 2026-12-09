'use client'

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'

/**
 * 8-bit blips for the arcade look, made with WebAudio (no audio files): on
 * the presenter's laptop only, never a phone (phones vibrate, as before).
 * The browser lets audio start only after a key or a click, so the first
 * one unlocks it. On by default; M mutes (kept in this browser).
 */
export type Blip = 'coin' | 'time' | 'shipped' | 'allGreen' | 'fanfare' | 'step' | 'stepUp'

/** [frequency Hz, seconds] per note; square waves, the chime a triangle. */
const TUNES: Record<Blip, [number, number][]> = {
  coin: [[988, 0.05], [1319, 0.11]],
  time: [[880, 0.09], [740, 0.09], [587, 0.09], [440, 0.26]],
  shipped: [[523, 0.07], [659, 0.07], [784, 0.07], [1047, 0.16]],
  allGreen: [[784, 0.09], [988, 0.09], [1175, 0.09], [1568, 0.3]],
  fanfare: [[523, 0.11], [523, 0.11], [523, 0.11], [698, 0.34], [880, 0.13], [1047, 0.5]],
  // The podium's 3rd and 2nd blocks landing: a short step up, the second a step higher.
  step: [[392, 0.06], [523, 0.13]],
  stepUp: [[523, 0.06], [659, 0.13]],
}
const VOLUME = 0.05
/** At most one coin blip this often, however fast answers land. */
const COIN_GAP_MS = 160

let ctx: AudioContext | null = null

function unlock() {
  try {
    if (!ctx) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!C) return
      ctx = new C()
    }
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {}
}

function play(kind: Blip) {
  if (!ctx || ctx.state !== 'running') return
  let at = ctx.currentTime + 0.01
  for (const [freq, dur] of TUNES[kind]) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = kind === 'allGreen' ? 'triangle' : 'square'
    osc.frequency.setValueAtTime(freq, at)
    gain.gain.setValueAtTime(VOLUME, at)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur)
    osc.connect(gain).connect(ctx.destination)
    osc.start(at)
    osc.stop(at + dur + 0.02)
    at += dur * 0.92
  }
}

/** A blip asked for by something on the stage (the podium's reveal), heard only where useChiptune is on. */
const CUE = 'gb-meet-blip'

/**
 * Ask for a blip from anywhere on the presenter screen, without holding the
 * sound: the screen's useChiptune plays it (or doesn't: muted, off, a phone
 * or the remote, where nothing listens).
 */
export function cueBlip(kind: Blip) {
  window.dispatchEvent(new CustomEvent<Blip>(CUE, { detail: kind }))
}

const KEY = 'gb-meet-sound'
const EVENT = 'gb-meet-sound'
const subscribe = (on: () => void) => {
  window.addEventListener(EVENT, on)
  window.addEventListener('storage', on)
  return () => {
    window.removeEventListener(EVENT, on)
    window.removeEventListener('storage', on)
  }
}
const readMuted = () => {
  try {
    return localStorage.getItem(KEY) === 'off'
  } catch {
    return false
  }
}

/**
 * The presenter's sound: `play` (silent when muted, off, or not unlocked
 * yet), `muted` and `toggle`. `on`: this screen makes sound at all (the
 * arcade look, on the laptop, not the phone remote).
 */
export function useChiptune(on: boolean) {
  const muted = useSyncExternalStore(subscribe, readMuted, () => false)
  useEffect(() => {
    if (!on) return
    const go = () => unlock()
    window.addEventListener('keydown', go)
    window.addEventListener('pointerdown', go)
    return () => {
      window.removeEventListener('keydown', go)
      window.removeEventListener('pointerdown', go)
    }
  }, [on])
  const lastCoin = useRef(0)
  const blip = useCallback(
    (kind: Blip) => {
      if (!on || muted) return
      if (kind === 'coin') {
        const t = Date.now()
        if (t - lastCoin.current < COIN_GAP_MS) return
        lastCoin.current = t
      }
      play(kind)
    },
    [on, muted],
  )
  useEffect(() => {
    if (!on) return
    const heard = (e: Event) => blip((e as CustomEvent<Blip>).detail)
    window.addEventListener(CUE, heard)
    return () => window.removeEventListener(CUE, heard)
  }, [on, blip])
  const toggle = useCallback(() => {
    try {
      localStorage.setItem(KEY, readMuted() ? 'on' : 'off')
    } catch {}
    window.dispatchEvent(new Event(EVENT))
  }, [])
  return { play: blip, muted, toggle }
}
