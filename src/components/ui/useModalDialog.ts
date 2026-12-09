'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * What a modal dialog owes keyboard and screen-reader users (WCAG 2.1.2,
 * 2.4.3, 2.4.11), in one place so Modal and Sheet cannot drift apart:
 *
 *   - focus moves in on open: to an `autoFocus` field if the dialog has one,
 *     else its first control (not the close button), else its heading;
 *   - Tab and Shift+Tab wrap inside it;
 *   - everything else in <body> is `inert`, so a screen reader cannot wander
 *     out behind the scrim and a click cannot land there;
 *   - Escape closes it, unless something inside already handled the key
 *     (`e.defaultPrevented`), and only the topmost dialog reacts;
 *   - on close, focus returns to whatever opened it.
 *
 * Returns a callback ref for the dialog element. The dialog must be rendered
 * as a direct child of <body> (BodyPortal), so its siblings are "the rest of
 * the page". Elements marked `data-keep-interactive` (the toast region) are
 * left alone, so a confirmation raised from inside a dialog is still heard.
 */

const FOCUSABLE = [
  'a[href]', 'area[href]', 'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])', 'select:not([disabled])',
  'textarea:not([disabled])', 'iframe', 'summary',
  '[contenteditable]:not([contenteditable="false"])', '[tabindex]:not([tabindex="-1"])',
].join(',')

export function focusablesIn(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    el => !el.closest('[inert]') && el.getClientRects().length > 0,
  )
}

// Open dialogs, innermost last. Only the top one handles keys.
const stack: HTMLElement[] = []

export function useModalDialog(onClose: () => void) {
  const [node, setNode] = useState<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })

  useEffect(() => {
    if (!node) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    stack.push(node)

    // The rest of the page goes inert. Walk up to the dialog's <body> child.
    let top: HTMLElement = node
    while (top.parentElement && top.parentElement !== document.body) top = top.parentElement
    const inerted: Element[] = []
    if (top.parentElement === document.body) {
      for (const el of Array.from(document.body.children)) {
        if (el === top || el.hasAttribute('inert') || el.hasAttribute('data-keep-interactive')) continue
        if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue
        el.setAttribute('inert', '')
        inerted.push(el)
      }
    }

    // Focus in, unless a child already took it (an autoFocus field).
    if (!node.contains(document.activeElement)) {
      const first =
        node.querySelector<HTMLElement>('[autofocus]') ??
        focusablesIn(node).find(el => !el.hasAttribute('data-dialog-close'))
      const heading = node.querySelector<HTMLElement>('h1, h2, h3')
      const target = first ?? heading ?? node
      if (target === heading && !heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1')
      if (target === node && !node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1')
      target.focus({ preventScroll: true })
    }

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== node) return
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return
        e.preventDefault()
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab') return
      const items = focusablesIn(node)
      if (items.length === 0) { e.preventDefault(); return }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === first || !node.contains(active))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (active === last || !node.contains(active))) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)

    return () => {
      document.removeEventListener('keydown', onKey)
      const i = stack.indexOf(node)
      if (i >= 0) stack.splice(i, 1)
      for (const el of inerted) el.removeAttribute('inert')
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [node])

  return setNode
}

/**
 * The lighter contract for a non-modal popover (a bell's dropdown, a chat
 * panel): Escape closes it, unless something inside handled the key, and
 * focus goes back to the button that opened it if it was inside the popover.
 */
export function usePopoverDismiss(open: boolean, onClose: () => void, trigger: React.RefObject<HTMLElement | null>, panel: React.RefObject<HTMLElement | null>) {
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      const hadFocus = panel.current?.contains(document.activeElement) ?? false
      onCloseRef.current()
      if (hadFocus || document.activeElement === document.body) trigger.current?.focus({ preventScroll: true })
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, trigger, panel])
}
