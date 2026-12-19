import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes, Outlet } from 'react-router';
import { ApiError } from './api/client';
import { AuthProvider, RequireAuth } from './auth/AuthContext';
import { I18nProvider } from './i18n';
import { ToastProvider } from './components/kit';
import { Layout } from './components/Layout';
import { LoginScreen } from './screens/staff/LoginScreen';
import { TodayScreen } from './screens/staff/TodayScreen';
import { InboxScreen } from './screens/staff/InboxScreen';
import { ChatsScreen } from './screens/staff/ChatsScreen';
import { BoardScreen } from './screens/staff/BoardScreen';
import { QueueScreen } from './screens/staff/QueueScreen';
import { FarmersScreen } from './screens/staff/FarmersScreen';
import { JobsScreen } from './screens/staff/JobsScreen';
import { ToolsScreen } from './screens/staff/ToolsScreen';
import { ToolsCustodyScreen } from './screens/staff/ToolsCustodyScreen';
import { KnowMoreScreen } from './screens/staff/KnowMoreScreen';
import { FleetScreen } from './screens/staff/FleetScreen';
import { KhataScreen } from './screens/staff/KhataScreen';
import { AnalyticsScreen } from './screens/staff/AnalyticsScreen';
import { SettingsScreen } from './screens/staff/SettingsScreen';
import { SystemScreen } from './screens/staff/SystemScreen';
import { BillPage } from './screens/public/BillPage';
import { OpApp } from './screens/op/OpApp';
import { QueuePage } from './screens/public/QueuePage';
import { SnapshotPage } from './screens/public/SnapshotPage';
//IMPORTS

const qc = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
    },
  },
});

const STAFF_ROLES = ['owner', 'manager', 'mechanic'] as const;

function StaffShell() {
  return (
    <RequireAuth login="/login" roles={[...STAFF_ROLES]}>
      <Layout>
        <Outlet />
      </Layout>
    </RequireAuth>
  );
}

export function App() {
  return (
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <I18nProvider surface="staff">
          <ToastProvider>
            <AuthProvider>
              <Routes>
                <Route path="/p/bill/:token" element={<I18nProvider surface="farmer"><BillPage /></I18nProvider>} />
                <Route path="/op/*" element={<I18nProvider surface="operator"><OpApp /></I18nProvider>} />
                <Route path="/p/queue/:token" element={<I18nProvider surface="farmer"><QueuePage /></I18nProvider>} />
                <Route path="/p/snapshot/:token" element={<I18nProvider surface="staff"><SnapshotPage /></I18nProvider>} />
                <Route path="/login" element={<LoginScreen />} />
                <Route element={<StaffShell />}>
                  <Route index element={<TodayScreen />} />
                  <Route path="inbox" element={<RequireAuth login="/login" perm="inbox.manage"><InboxScreen /></RequireAuth>} />
                  <Route path="chats" element={<RequireAuth login="/login" perm="inbox.manage"><ChatsScreen /></RequireAuth>} />
                  <Route path="board" element={<RequireAuth login="/login" perm="board.read"><BoardScreen /></RequireAuth>} />
                  <Route path="queue" element={<RequireAuth login="/login" perm="bookings.manage"><QueueScreen /></RequireAuth>} />
                  <Route path="farmers" element={<RequireAuth login="/login" perm="farmers.manage"><FarmersScreen /></RequireAuth>} />
                  <Route path="jobs" element={<RequireAuth login="/login" perm="jobs.read"><JobsScreen /></RequireAuth>} />
                    <Route path="tools" element={<RequireAuth login="/login" perm="tools.manage"><ToolsScreen /></RequireAuth>} />
                  <Route path="tools/custody" element={<RequireAuth login="/login" perm="tools.manage"><ToolsCustodyScreen /></RequireAuth>} />
                  <Route path="know-more" element={<KnowMoreScreen />} />
                  <Route path="fleet" element={<RequireAuth login="/login" perm="fleet.read"><FleetScreen /></RequireAuth>} />
                    <Route path="khata" element={<RequireAuth login="/login" perm="khata.read"><KhataScreen /></RequireAuth>} />
                    <Route path="analytics" element={<RequireAuth login="/login" perm="analytics.read"><AnalyticsScreen /></RequireAuth>} />
                    <Route path="settings" element={<RequireAuth login="/login" perm="settings.write"><SettingsScreen /></RequireAuth>} />
                  <Route path="system" element={<RequireAuth login="/login" perm="settings.write"><SystemScreen /></RequireAuth>} />
                  {/*ROUTES*/}
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AuthProvider>
          </ToastProvider>
        </I18nProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
