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

  useEffect(() => {
    let active = true;
    api
      .search({ status: ['needs_review'], limit: 100 })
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
        <div className="topbar__avatar" aria-hidden="true">
          {(me?.user.displayName || me?.user.email || '?').slice(0, 1).toUpperCase()}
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
          <span aria-hidden="true">▣</span>
          <span>Capture</span>
          {queue.count > 0 && <span className="badge">{queue.count}</span>}
        </NavLink>
        <NavLink to="/review" className={tabClass}>
          <span aria-hidden="true">✓</span>
          <span>Review</span>
          {reviewCount > 0 && <span className="badge">{reviewCount}</span>}
        </NavLink>
        <NavLink to="/archive" className={tabClass}>
          <span aria-hidden="true">⌕</span>
          <span>Archive</span>
        </NavLink>
        <NavLink to="/me" className={tabClass}>
          <span aria-hidden="true">◉</span>
          <span>Household</span>
        </NavLink>
      </nav>
    </div>
  );
}

function tabClass({ isActive }: { isActive: boolean }) {
  return `tabbar__link${isActive ? ' tabbar__link--active' : ''}`;
}
