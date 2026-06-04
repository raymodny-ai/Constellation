import { Component, ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface State {
  hasError: boolean
  message?: string
}

interface Props {
  id: string
  children: ReactNode
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }
  static getDerivedStateFromError(err: Error): State {
    return { hasError: true, message: err.message }
  }
  componentDidCatch(err: Error) {
    // eslint-disable-next-line no-console
    console.error(`[constellation:widget:${this.props.id}] crashed`, err)
  }
  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div className="h-full w-full flex flex-col items-center justify-center text-center gap-2 p-3 text-xs text-muted-foreground">
        <AlertTriangle className="h-5 w-5 text-warning" />
        <p>该模块渲染失败</p>
        <p className="font-mono text-[10px] opacity-60 max-w-[18rem] truncate">
          {this.state.message}
        </p>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => this.setState({ hasError: false, message: undefined })}
        >
          重试
        </Button>
      </div>
    )
  }
}
