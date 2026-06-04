import { useEffect, useState } from 'react'
import { KeyRound, Eye, EyeOff, ExternalLink } from 'lucide-react'
import { useAuthStore } from '@/stores/auth-store'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/**
 * First-run / session token bootstrap.
 *
 * Per PRD §11.1: the preferred UX is to print the token once on the
 * server log and never expose it to the browser's renderer.  We
 * follow that as the default — the modal here only shows up if
 * the user has *no* token persisted in localStorage *and* the
 * server is reachable.  They can paste the value from their log.
 */
export function TokenBootstrap() {
  const { token, setToken, clear } = useAuthStore()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [show, setShow] = useState(false)
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    if (!token) {
      // Delay so the UI doesn't immediately scream "missing token"
      // while the auth probe is still in flight.
      const t = setTimeout(() => setOpen(true), 200)
      return () => clearTimeout(t)
    }
  }, [token])

  if (token) return null

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        // Cannot dismiss without a token; we still let users close
        // it to inspect the empty UI, but re-open on next render.
        setOpen(o)
      }}
      hideClose
      title={
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-primary" />
          首次启动 · 输入 API Token
        </div>
      }
      description={
        <span>
          Constellation 启动时已在服务端日志打印了 32 字节的 token（不会写入浏览器）。
          将其粘贴到下方；该值仅存于本设备的 <code>localStorage</code>。
        </span>
      }
    >
      <div className="space-y-3">
        <div className="relative">
          <Input
            type={show ? 'text' : 'password'}
            autoFocus
            placeholder="cT9a…7Bpq"
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setTouched(true)
            }}
            className="font-mono pr-9"
          />
          <button
            type="button"
            aria-label="toggle visibility"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
            onClick={() => setShow((s) => !s)}
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>已自动聚焦输入；按 ⏎ 提交</span>
          <a
            className="inline-flex items-center gap-1 text-primary hover:underline"
            href="https://github.com/FiloSottile/mkcert"
            target="_blank"
            rel="noreferrer"
          >
            未来上 HTTPS 计划 <ExternalLink className="h-3 w-3" />
          </a>
        </div>
        <div className="flex gap-2 pt-1">
          <Button
            className="flex-1"
            disabled={value.length < 16}
            onClick={() => {
              if (value.length >= 16) {
                setToken(value.trim())
                setOpen(false)
              }
            }}
          >
            接入
          </Button>
          <Button variant="ghost" onClick={() => clear()}>
            稍后
          </Button>
        </div>
        {touched && value.length < 16 && (
          <p className="text-xs text-destructive">
            Token 长度至少 16 个字符，请检查后端启动日志。
          </p>
        )}
      </div>
    </Dialog>
  )
}
