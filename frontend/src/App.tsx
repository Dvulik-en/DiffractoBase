import React, { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AdvinBackdrop } from './components/layout/AdvinBackdrop';
import { Topbar } from './components/layout/Topbar';
import { Sidebar, type NavTab } from './components/layout/Sidebar';
import { UpdateBanner } from './components/UpdateBanner';
import { LoginPage } from './pages/LoginPage';
import { DevicesPage } from './pages/DevicesPage';
import { AccessoriesPage } from './pages/AccessoriesPage';
import { DictionariesPage } from './pages/DictionariesPage';
import { TrashPage } from './pages/TrashPage';
import { UsersPage } from './pages/UsersPage';
import { AuditPage } from './pages/AuditPage';
import { SettingsBackupsPage } from './pages/SettingsBackupsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const Workspace: React.FC = () => {
  const { user, loading, isAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('devices');
  const [globalSearch, setGlobalSearch] = useState('');

  if (loading) {
    return (
      <div className="h-full w-full flex items-center justify-center">
        <AdvinBackdrop />
        <div className="relative z-10 glass-panel rounded-2xl px-6 py-4 text-sm text-[#455C4F]">
          Загрузка DiffractoBase…
        </div>
      </div>
    );
  }

  if (!user) return <LoginPage />;

  return (
    <div className="relative h-full w-full p-4 flex flex-col gap-4 overflow-hidden">
      <AdvinBackdrop />
      <div className="relative z-10 flex flex-col gap-4 h-full min-h-0">
        <UpdateBanner />
        <Topbar globalSearch={globalSearch} onGlobalSearchChange={setGlobalSearch} onNavigate={setActiveTab} />
        <div className="flex-1 flex gap-4 min-h-0 min-w-0">
          <Sidebar active={activeTab} onSelect={setActiveTab} />
          <main key={activeTab} className="flex-1 flex min-w-0 min-h-0 animate-page-enter">
            {activeTab === 'devices' && <DevicesPage globalSearch={globalSearch} />}
            {activeTab === 'accessories' && <AccessoriesPage />}
            {activeTab === 'dictionaries' && <DictionariesPage />}
            {activeTab === 'trash' && <TrashPage />}
            {activeTab === 'users' && isAdmin && <UsersPage />}
            {activeTab === 'audit' && isAdmin && <AuditPage />}
            {activeTab === 'settings' && <SettingsBackupsPage />}
          </main>
        </div>
      </div>
    </div>
  );
};

export const App: React.FC = () => (
  <QueryClientProvider client={queryClient}>
    <ToastProvider>
      <AuthProvider>
        <Workspace />
      </AuthProvider>
    </ToastProvider>
  </QueryClientProvider>
);

export default App;
