import { ReactNode } from 'react'
import { useBreakpoint } from '@/lib/breakpoint'
import { TopBar } from '@/components/app/top-bar'
import { HealthBanner } from '@/components/app/health-banner'
import { SideBar } from '@/components/app/side-bar'
import { MobileTabBar } from '@/components/app/mobile-tab-bar'
import { cn } from '@/lib/utils'

export function Shell({ children }: { children: ReactNode }) {
  const bp = useBreakpoint()

  return (
    <div
      className={cn(
        'min-h-screen-sv terminal-bg text-foreground',
        'flex flex-col',
      )}
    >
      <TopBar />
      <HealthBanner />
      <div className="flex-1 flex">
        {bp !== 'mobile' && (
          <aside className="hidden md:flex w-56 lg:w-64 shrink-0 border-r border-border bg-card/40 backdrop-blur-sm">
            <SideBar />
          </aside>
        )}
        <main
          className={cn(
            'flex-1 min-w-0',
            'px-3 sm:px-4 lg:px-6 py-4 lg:py-6',
            'pb-24 md:pb-6', // breathing room above the mobile tab bar
          )}
        >
          {children}
        </main>
      </div>
      {bp === 'mobile' && <MobileTabBar />}
    </div>
  )
}
