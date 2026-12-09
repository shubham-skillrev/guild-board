'use client'

import { MotionConfig } from 'framer-motion'
import { ToastProvider } from '@/hooks/useToast'
import { useReduceMotionSetting } from '@/lib/a11y/motionPreference'
import { ServiceWorkerRegister } from '@/components/pwa/ServiceWorkerRegister'
import { InstallPrompt } from '@/components/pwa/InstallPrompt'
import { PushOptIn } from '@/components/pwa/PushOptIn'
import { OverlaySlotProvider } from '@/components/ui/OverlaySlot'

export function Providers({ children }: { children: React.ReactNode }) {
  // Above everything that animates, toasts included. "user" follows the OS;
  // the in-app Reduce motion switch forces it on. Either way framer drops
  // transforms and keeps fades, so arrival is still legible.
  const reduceMotion = useReduceMotionSetting()
  return (
    <MotionConfig reducedMotion={reduceMotion ? 'always' : 'user'}>
      <ToastProvider>
        <OverlaySlotProvider>
          {children}
          <ServiceWorkerRegister />
          <InstallPrompt />
          <PushOptIn />
        </OverlaySlotProvider>
      </ToastProvider>
    </MotionConfig>
  )
}
