import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface AuthState {
  token: string | null
  bootstrapped: boolean
  setToken: (t: string) => void
  clear: () => void
  markBootstrapped: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      bootstrapped: false,
      setToken: (t) => set({ token: t, bootstrapped: true }),
      clear: () => set({ token: null, bootstrapped: false }),
      markBootstrapped: () => set({ bootstrapped: true }),
    }),
    {
      name: 'constellation.token',
      partialize: (s) => ({ token: s.token }),
    },
  ),
)
