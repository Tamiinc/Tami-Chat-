import React from 'react';
import { MotionConfig } from 'motion/react';
import { ThemeProvider } from '@/src/context/ThemeContext';
import { LanguageProvider } from '@/src/context/LanguageContext';
import { LiquidGlassProvider } from '@/src/context/LiquidGlassContext';
import { AppStateProvider, useAppState } from '@/src/context/AppStateContext';
import { AppShell } from '@/src/components/layout/AppShell';
import { TamiStatusBar } from '@/src/components/layout/TamiStatusBar';
import { ToastContainer } from '@/src/components/ui/ToastContainer';
import { CapabilityNoticeModal } from '@/src/components/ui/CapabilityNoticeModal';
import { TamiScrollbar } from '@/src/components/ui/TamiScrollbar';
import { OfflineIndicator } from '@/src/components/ui/OfflineIndicator';
import { TamiGlobalLoader } from '@/src/components/ui/TamiGlobalLoader';
import { ErrorBoundary } from '@/src/components/ui/ErrorBoundary';
import { ChatPage } from '@/src/pages/ChatPage';
import { CallsPage } from '@/src/pages/CallsPage';
import { SettingsPage } from '@/src/pages/SettingsPage';
import { ProfilePage } from '@/src/pages/ProfilePage';
import { NotificationsPage } from '@/src/pages/NotificationsPage';
import { LoginPage, RegisterPage } from '@/src/pages/AuthPages';

function TamiRouter() {
  const { route } = useAppState();

  let page: React.ReactNode;
  switch (route) {
    case 'calls':
      page = <CallsPage />;
      break;
    case 'profile':
      page = <ProfilePage />;
      break;
    case 'notifications':
      page = <NotificationsPage />;
      break;
    case 'settings':
      page = <SettingsPage />;
      break;
    case 'login':
      page = <LoginPage />;
      break;
    case 'register':
      page = <RegisterPage />;
      break;
    case 'chat':
    default:
      page = <ChatPage />;
      break;
  }

  return (
    <ErrorBoundary scope="route" resetKey={route}>
      {page}
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <LanguageProvider>
          <LiquidGlassProvider>
            <AppStateProvider>
              <div className="tami-ambient-canvas" aria-hidden="true">
                <div className="tami-ambient-orb-1" />
                <div className="tami-ambient-orb-2" />
              </div>
              <TamiStatusBar />
              <AppShell>
                <TamiRouter />
              </AppShell>
              <TamiScrollbar />
              <TamiGlobalLoader />
              <OfflineIndicator />
              <ToastContainer />
              <CapabilityNoticeModal />
            </AppStateProvider>
          </LiquidGlassProvider>
        </LanguageProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
