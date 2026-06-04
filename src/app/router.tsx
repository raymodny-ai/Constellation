import { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { ThemeProvider } from '@/app/theme-provider'
import { Shell } from '@/app/shell'
import { DashboardPage } from '@/pages/dashboard-page'
import { ActionsPage } from '@/pages/actions-page'
import { SecretsPage } from '@/pages/secrets-page'
import { SettingsPage } from '@/pages/settings-page'
import { AuditPage } from '@/pages/audit-page'
import { TokenBootstrap } from '@/components/app/token-bootstrap'
import { CommandPalette } from '@/components/app/command-palette'
import { ShortcutHelpDialog } from '@/components/app/shortcut-help-dialog'
import { ToastHost, toastBus } from '@/components/app/toast-host'
import { useModuleSync } from '@/hooks/use-module-sync'
import { useHealthSync } from '@/hooks/use-health-sync'
import { useSecretsSync } from '@/hooks/use-secrets-sync'
import { useGlobalShortcuts } from '@/hooks/use-global-shortcuts'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export function App() {
  useModuleSync()
  useHealthSync()
  useSecretsSync()
  const { paletteOpen, setPaletteOpen, helpOpen, setHelpOpen } = useGlobalShortcuts()

  return (
    <ThemeProvider>
      <BrowserRouter>
        <ScrollToTop />
        <Shell>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/actions" element={<ActionsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/settings/secrets" element={<SecretsPage />} />
            <Route path="/settings/audit" element={<AuditPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Shell>
        <TokenBootstrap />
        <CommandPalette />
        <ShortcutHelpDialog open={helpOpen} onOpenChange={setHelpOpen} />
        <ToastHost bus={toastBus} />
      </BrowserRouter>
    </ThemeProvider>
  )
}
