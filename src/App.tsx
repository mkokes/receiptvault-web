import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api } from './api/client';
import { Spinner } from './components/Ui';
import { AuthCallbackScreen } from './screens/AuthCallbackScreen';
import { ArchiveScreen } from './screens/ArchiveScreen';
import { CaptureScreen } from './screens/CaptureScreen';
import { MeScreen } from './screens/MeScreen';
import { ReceiptScreen } from './screens/ReceiptScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { SignInScreen } from './screens/SignInScreen';
import { AuthProvider, useAuth } from './state/AuthContext';
import { QueueProvider, useQueue } from './state/QueueContext';

export default function App() {
  return (
    <Routes>
      <Route path="/auth/callback" element={<AuthCallbackScreen />} />
      <Route
        path="/*"
        element={
          <AuthProvider>
            <AuthenticatedApp />
          </AuthProvider>
        }
      />
    </Routes>
  );
}

function AuthenticatedApp() {
  const { status } = useAuth();
  if (status === 'loading') return <Spinner label="Opening ReceiptVault…" />;
  if (status === 'signedOut') return <SignInScreen />;
  return (
    <QueueProvider>
      <Shell />
    </QueueProvider>
  );
}

function Shell() {
  const { me } = useAuth();
  const queue = useQueue();
  const location = useLocation();
  const [reviewCount, setReviewCount] = useState(0);
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    api
      .search({ status: ['needs_review', 'failed'], limit: 100 })
      .then((page) => {
        if (active) setReviewCount(page.items.length);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [location.pathname, queue.uploadedIds.length]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar__brand">
          <img src="/icon.svg" alt="" />
          <div>
            <span className="topbar__name">ReceiptVault</span>
            {me?.household.name && <span className="topbar__household">{me.household.name}</span>}
          </div>
        </div>
        <div className="topbar__right">
          {!online && (
            <span className="topbar__offline-pill" role="status">
              <span className="topbar__offline-dot" aria-hidden="true" />
              Offline
            </span>
          )}
          <div className="topbar__avatar" aria-hidden="true">
            {(me?.user.displayName || me?.user.email || '?').slice(0, 1).toUpperCase()}
          </div>
        </div>
      </header>

      <main className="content">
        <Routes>
          <Route path="/" element={<Navigate to="/capture" replace />} />
          <Route path="/capture" element={<CaptureScreen />} />
          <Route path="/review" element={<ReviewScreen />} />
          <Route path="/review/:id" element={<ReceiptScreen mode="review" />} />
          <Route path="/archive" element={<ArchiveScreen />} />
          <Route path="/receipts/:id" element={<ReceiptScreen mode="view" />} />
          <Route path="/me" element={<MeScreen />} />
          <Route path="*" element={<Navigate to="/capture" replace />} />
        </Routes>
      </main>

      <nav className="tabbar" aria-label="Main navigation">
        <NavLink to="/capture" className={tabClass} end>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
          <span className="tabbar__label">Capture</span>
          {queue.count > 0 && <span className="badge">{queue.count}</span>}
        </NavLink>
        <NavLink to="/review" className={tabClass}>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="m8 12 2.5 2.5L16.5 9" />
          </svg>
          <span className="tabbar__label">Review</span>
          {reviewCount > 0 && <span className="badge">{reviewCount}</span>}
        </NavLink>
        <NavLink to="/archive" className={tabClass}>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="10.8" cy="10.8" r="6.8" />
            <path d="m16 16 4.5 4.5" />
          </svg>
          <span className="tabbar__label">Archive</span>
        </NavLink>
        <NavLink to="/me" className={tabClass}>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="9" cy="8" r="3.5" />
            <path d="M2.5 20c.5-3.6 2.8-5.5 6.5-5.5s6 1.9 6.5 5.5M16 5.2a3.5 3.5 0 0 1 0 6.6M17 14.8c2.5.7 4 2.4 4.5 5.2" />
          </svg>
          <span className="tabbar__label">Household</span>
        </NavLink>
      </nav>
    </div>
  );
}

function tabClass({ isActive }: { isActive: boolean }) {
  return `tabbar__link${isActive ? ' tabbar__link--active' : ''}`;
}
