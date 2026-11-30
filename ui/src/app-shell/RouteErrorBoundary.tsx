import { Component, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { NotFoundError, RedirectError } from '@/shims/next-navigation';

interface State { error: Error | null }

/** Turns the thrown notFound()/redirect() of ported pages into UI; anything else is shown, never swallowed. */
export class RouteErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State {
    return { error };
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (error instanceof RedirectError) return <Navigate to={error.to} replace />;
    if (error instanceof NotFoundError) return <Message title="Not found" detail="That page does not exist." />;
    return <Message title="Something went wrong" detail={error.message} />;
  }
}

function Message({ title, detail }: { title: string; detail: string }) {
  return (
    <div role="alert" style={{ padding: 24 }}>
      <h1 style={{ fontSize: 18, fontWeight: 600 }}>{title}</h1>
      <p style={{ marginTop: 8, color: '#52525b' }}>{detail}</p>
    </div>
  );
}
