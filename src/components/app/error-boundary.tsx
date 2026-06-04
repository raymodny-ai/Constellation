import { Component, ReactNode } from 'react'
import { AlertTriangle, RotateCcw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useLayoutStore } from '@/stores/layout-store'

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
    // F5 (optimization-#5) — give the user two recovery options: retry
    // the same render, or remove the widget from the current layout.
    // The remove path goes through the layout store's `hidden` list so
    // it's reversible from the dashboard's module palette.
    return (
      <div className="h-full w-full flex flex-col items-center justify-center text-center gap-2 p-3 text-xs text-muted-foreground">
        <AlertTriangle className="h-5 w-5 text-warning" />
        <p>该模块渲染失败</p>
        <p className="font-mono text-[10px] opacity-60 max-w-[18rem] truncate">
          {this.state.message}
        </p>
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => this.setState({ hasError: false, message: undefined })}
          >
            <RotateCcw className="h-3 w-3 mr-1" />重试
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => useLayoutStore.getState().toggleHidden(this.props.id)}
            title="从当前布局移除（可从模块面板重新添加）"
          >
            <X className="h-3 w-3 mr-1" />移除
          </Button>
        </div>
      </div>
    )
  }
}
