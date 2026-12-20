import { lazy, Suspense } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes, Outlet } from 'react-router';
import { ApiError } from './api/client';
import { AuthProvider, RequireAuth } from './auth/AuthContext';
import { I18nProvider } from './i18n';
import { ToastProvider } from './components/kit';
import { Layout } from './components/Layout';
import { LoginScreen } from './screens/staff/LoginScreen';

// Every screen is its own chunk: the browser downloads a screen only when it is opened.
const lz = (f: () => Promise<Record<string, unknown>>, k: string) => lazy(() => f().then((m) => ({ default: m[k] as React.ComponentType })));
const TodayScreen = lz(() => import('./screens/staff/TodayScreen'), 'TodayScreen');
const InboxScreen = lz(() => import('./screens/staff/InboxScreen'), 'InboxScreen');
const ChatsScreen = lz(() => import('./screens/staff/ChatsScreen'), 'ChatsScreen');
const BoardScreen = lz(() => import('./screens/staff/BoardScreen'), 'BoardScreen');
const QueueScreen = lz(() => import('./screens/staff/QueueScreen'), 'QueueScreen');
const FarmersScreen = lz(() => import('./screens/staff/FarmersScreen'), 'FarmersScreen');
const JobsScreen = lz(() => import('./screens/staff/JobsScreen'), 'JobsScreen');
const ToolsScreen = lz(() => import('./screens/staff/ToolsScreen'), 'ToolsScreen');
const ToolsCustodyScreen = lz(() => import('./screens/staff/ToolsCustodyScreen'), 'ToolsCustodyScreen');
const FleetScreen = lz(() => import('./screens/staff/FleetScreen'), 'FleetScreen');
const CollectionsShell = lz(() => import('./screens/staff/CollectionsShell'), 'CollectionsShell');
const KhataScreen = lz(() => import('./screens/staff/KhataScreen'), 'KhataScreen');
const PayrollScreen = lz(() => import('./screens/staff/PayrollScreen'), 'PayrollScreen');
const ExpensesScreen = lz(() => import('./screens/staff/ExpensesScreen'), 'ExpensesScreen');
const AnalyticsScreen = lz(() => import('./screens/staff/AnalyticsScreen'), 'AnalyticsScreen');
const FeedbackScreen = lz(() => import('./screens/staff/FeedbackScreen'), 'FeedbackScreen');
const SettingsScreen = lz(() => import('./screens/staff/SettingsScreen'), 'SettingsScreen');
const SystemScreen = lz(() => import('./screens/staff/SystemScreen'), 'SystemScreen');
const BillPage = lz(() => import('./screens/public/BillPage'), 'BillPage');
const BookingPage = lz(() => import('./screens/public/BookingPage'), 'BookingPage');
const OpApp = lz(() => import('./screens/op/OpApp'), 'OpApp');
const QueuePage = lz(() => import('./screens/public/QueuePage'), 'QueuePage');
const SnapshotPage = lz(() => import('./screens/public/SnapshotPage'), 'SnapshotPage');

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
        <Suspense fallback={<div className="py-16 text-center text-[13px] text-[#6B7280]">…</div>}><Outlet /></Suspense>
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
              <Suspense fallback={null}>
              <Routes>
                <Route path="/p/bill/:token" element={<I18nProvider surface="farmer"><BillPage /></I18nProvider>} />
                <Route path="/p/booking/:token" element={<I18nProvider surface="farmer"><BookingPage /></I18nProvider>} />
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
                    <Route path="collections" element={<RequireAuth login="/login" perm="fleet.read"><CollectionsShell /></RequireAuth>}>
                    <Route index element={<Navigate to="fleet" replace />} />
                    <Route path="fleet" element={<FleetScreen />} />
                    <Route path="tools" element={<RequireAuth login="/login" perm="tools.manage"><ToolsScreen /></RequireAuth>} />
                    <Route path="tools/custody" element={<RequireAuth login="/login" perm="tools.manage"><ToolsCustodyScreen /></RequireAuth>} />
                  </Route>
                  <Route path="fleet" element={<Navigate to="/collections/fleet" replace />} />
                  <Route path="tools" element={<Navigate to="/collections/tools" replace />} />
                  <Route path="tools/custody" element={<Navigate to="/collections/tools/custody" replace />} />
                  <Route path="feedback" element={<RequireAuth login="/login" perm="feedback.manage"><FeedbackScreen /></RequireAuth>} />
                  <Route path="khata" element={<RequireAuth login="/login" perm="khata.read"><KhataScreen /></RequireAuth>} />
                  <Route path="payroll" element={<RequireAuth login="/login" perm="payroll.read"><PayrollScreen /></RequireAuth>} />
                  <Route path="expenses" element={<RequireAuth login="/login" perm="analytics.read"><ExpensesScreen /></RequireAuth>} />
                  <Route path="analytics" element={<RequireAuth login="/login" perm="analytics.read"><AnalyticsScreen /></RequireAuth>} />
                    <Route path="feedback" element={<RequireAuth login="/login" perm="inbox.manage"><FeedbackScreen /></RequireAuth>} />
                    <Route path="settings" element={<RequireAuth login="/login" perm="settings.write"><SettingsScreen /></RequireAuth>} />
                  <Route path="system" element={<RequireAuth login="/login" perm="settings.write"><SystemScreen /></RequireAuth>} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              </Suspense>
            </AuthProvider>
          </ToastProvider>
        </I18nProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
