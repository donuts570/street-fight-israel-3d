import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };

  static getDerivedStateFromError(error: Error) {
    return { error: error?.message || 'Unknown application error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Street Fight render error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <main dir="rtl" style={{ minHeight: '100vh', padding: 24, background: '#071018', color: '#f4f7fb', fontFamily: 'Arial, sans-serif' }}>
          <h1>המשחק לא הצליח להיטען</h1>
          <p>זיהינו שגיאה בזמן פתיחת המשחק במקום להציג מסך לבן.</p>
          <button onClick={() => window.location.reload()} style={{ padding: '12px 18px', borderRadius: 10, border: 0, fontWeight: 700 }}>
            טען מחדש
          </button>
          <details style={{ marginTop: 18, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            <summary>פרטי שגיאה לשליחה לתמיכה</summary>
            <pre>{this.state.error}</pre>
          </details>
        </main>
      );
    }
    return this.props.children;
  }
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </StrictMode>
  );
}
