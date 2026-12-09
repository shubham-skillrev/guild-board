import { Suspense } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { DesktopNavLinks, MobileBottomNav } from "@/components/layout/NavLinks";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { UsernameSetupModal } from "@/components/auth/UsernameSetupModal";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { MotionToggle } from "@/components/ui/MotionToggle";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { Wordmark } from "@/components/ui/Wordmark";
import { GuestBanner } from "@/components/layout/GuestBanner";
import { MeetingLiveBanner } from "@/components/layout/MeetingLiveBanner";
import { isGuestSession } from "@/lib/supabase/viewer";
import { GuestGateProvider } from "@/components/auth/GuestGate";
import { GuildBotChat } from "@/components/guildbot/GuildBotChat";
import { KonamiEgg } from "@/components/guildbot/KonamiEgg";
import { VisitBeacon } from "@/components/layout/VisitBeacon";

async function getUser() {
  try {
    const supabase = await createClient();
    // Local JWT check (see src/proxy.ts): the proxy already refreshed the
    // session on this request, so this costs no round trip to Supabase Auth.
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (!userId) return null;
    const { data } = await supabase
      .from("users")
      .select("username, role")
      .eq("id", userId)
      .single();
    return data;
  } catch {
    return null;
  }
}

export default async function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await getUser();
  const isGuest = !profile && (await isGuestSession());

  return (
    <GuestGateProvider isGuest={isGuest}>
      {/* --gb-drawer-w is set while the GuildBot drawer is docked (>=1280px),
          so the page narrows beside it instead of hiding under it. */}
      <div className="min-h-screen bg-parchment flex flex-col overflow-x-hidden xl:pr-[var(--gb-drawer-w,0px)] transition-[padding] duration-300">
        {/* Skip link (WCAG 2.4.1): the first thing Tab reaches, hidden until
            then. Lands on <main>, past the banners and the header's nav. */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-(--z-toast) focus:inline-flex focus:h-8 focus:items-center focus:rounded-full focus:bg-ink focus:px-3.5 focus:text-footnote focus:font-medium focus:text-parchment"
        >
          Skip to content
        </a>
        <Suspense fallback={null}>
          <UsernameSetupModal />
        </Suspense>

        {isGuest && <GuestBanner />}
        <MeetingLiveBanner />

        {/* ─── Top bar ───
          Translucent, and terminated by a real hairline. The gradient edge that
          replaced this border left the chrome with no defined bottom, so the
          header and the page read as one undifferentiated surface. */}
        <header className="bg-paper/80 backdrop-blur-xl border-b border-border sticky top-0 z-(--z-chrome)">
          <div className="flex items-center justify-between px-5 md:px-10 h-14 w-full max-w-7xl mx-auto">
            {/* Left: Logo + Nav */}
            <div className="flex items-center gap-7">
              <Link
                href="/"
                className="press"
                aria-label="GuildBoard by SkillRev"
              >
                <Wordmark />
              </Link>
              <DesktopNavLinks role={profile?.role} />
            </div>

            {/* Right: Profile + Logout */}
            <div className="flex items-center gap-2">
              {profile && (
                <Link
                  href="/profile"
                  className="hidden md:flex items-center gap-2 px-2.5 py-1.5 rounded-(--radius-control) text-[13px] text-ink-soft hover:bg-kinu transition-colors group press"
                >
                  <span className="w-7 h-7 rounded-full overflow-hidden border border-border-strong group-hover:border-saffron/40 transition-colors">
                    <UserAvatar
                      username={profile.username ?? "user"}
                      size={28}
                    />
                  </span>
                  <span className="hidden sm:inline text-ink font-medium">
                    @{profile.username}
                  </span>
                </Link>
              )}
              {profile && <NotificationBell />}
              <MotionToggle />
              <ThemeToggle />
              {isGuest ? (
                <Link
                  href="/login"
                  className="press hit-area relative inline-flex items-center h-8 px-3.5 rounded-full bg-ink text-parchment text-[13px] font-medium whitespace-nowrap hover:bg-ink/85 transition-colors"
                >
                  Sign in
                </Link>
              ) : (
                <LogoutButton />
              )}
            </div>
          </div>
        </header>

        {/* ─── Main content ─── */}
        <main id="main" tabIndex={-1} className="flex-1 min-w-0 w-full pb-24 md:pb-0 focus:outline-none">{children}</main>

        {/* ─── Footer ─── */}
        <SiteFooter className="hidden md:block" />
      </div>

      {/* GuildBot chat: on the board, topic and Bytes pages only. */}
      <GuildBotChat signedIn={!!profile} />
      <KonamiEgg />
      {/* Members only: guests have no row to write. */}
      {profile && <VisitBeacon />}

      {/* Mobile bottom nav stays outside scrolling container for stable viewport pinning */}
      <MobileBottomNav
        role={profile?.role}
        username={profile?.username}
        isGuest={isGuest}
      />
    </GuestGateProvider>
  );
}
