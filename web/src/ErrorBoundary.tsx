import { Component, type ReactNode } from 'react'

/** Shows a way out instead of a blank page if something on a page breaks. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    const home = location.pathname.startsWith('/rehearsal') ? '/rehearsal' : '/'
    const organiser = /^(\/rehearsal)?\/admin(\/|$)/.test(location.pathname)
    return (
      <div role="alert" className="mx-auto max-w-lg px-4 py-12 text-center">
        <h1 className="text-3xl font-bold">This page couldn't be shown</h1>
        <p className="mt-2 text-dim">The scores are safe. Reload the page, or go back and try again.</p>
        <div className="mt-6 flex justify-center gap-3">
          <button onClick={() => location.reload()} className="key key-go min-h-12 px-5 font-semibold">Reload</button>
          <a href={organiser ? home.replace(/\/$/, '') + '/admin' : home} className="key min-h-12 content-center px-5 font-semibold">{organiser ? 'All matches' : 'Live scores'}</a>
        </div>
      </div>
    )
  }
}
