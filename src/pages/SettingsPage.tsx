import { useState, useEffect } from 'react';
import { api } from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';
import { TopHeader } from '../components/TopHeader.tsx';
import type { AuthUser, HubSettings, UserRole } from '../types/api.ts';

interface SettingsPageProps {
  mode: 'settings' | 'help';
  user: AuthUser;
  onSwitchRole: (role: UserRole) => void;
  onToggleSidebar: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning' | 'danger') => void;
}

export function SettingsPage({
  mode,
  user,
  onSwitchRole,
  onToggleSidebar,
  onToast,
}: SettingsPageProps) {
  const [settings, setSettings] = useState<HubSettings | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then(setSettings)
      .catch((err) => onToast(err instanceof Error ? err.message : 'Failed to load settings.', 'danger'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleSurge = async () => {
    if (!settings) return;
    const next = !settings.surge_enabled;
    try {
      await api.toggleSurge(next, settings.surge_note);
      setSettings({ ...settings, surge_enabled: next });
      onToast(`Surge mode ${next ? 'enabled' : 'disabled'}.`, next ? 'warning' : 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to toggle surge mode.', 'danger');
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-light-surface-container-low">
      <TopHeader
        title={mode === 'settings' ? 'Settings — Hub Configuration' : 'Help — Operations & API Guide'}
        user={user}
        onSwitchRole={onSwitchRole}
        onToggleSidebar={onToggleSidebar}
      />

      <main className="p-page-margin flex flex-col gap-gutter-xl">
        {mode === 'settings' ? (
          <>
            <section className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-headline text-headline-md text-light-on-surface">
                    Hub Configuration &amp; Surge Mode
                  </h1>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {settings?.hub_name || 'Dharti Hub'} • {settings?.region_label || 'Indore • Agri Rentals'} •{' '}
                    {settings?.working_hours_label || '7:00 AM – 7:00 PM IST'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={toggleSurge}
                  className={`px-4 py-2 rounded font-label text-label-md transition-colors ${
                    settings?.surge_enabled
                      ? 'bg-warning text-white'
                      : 'border border-card-border bg-light-surface hover:bg-light-surface-container'
                  }`}
                >
                  {settings?.surge_enabled ? 'Surge Mode: ON' : 'Enable Surge Mode'}
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md pt-2">
                <div className="border border-card-border rounded-lg p-gutter-md">
                  <div className="font-label text-label-sm text-light-on-surface-variant">
                    District Land Unit (Indore)
                  </div>
                  <div className="font-title text-title-md tabular-nums mt-1">
                    1 bigha = {settings?.default_bigha_to_acre || '0.6250'} acre
                  </div>
                </div>
                <div className="border border-card-border rounded-lg p-gutter-md">
                  <div className="font-label text-label-sm text-light-on-surface-variant">
                    Travel Speed Assumption
                  </div>
                  <div className="font-title text-title-md tabular-nums mt-1">
                    {settings?.travel_speed_kmph || 18} km/h average
                  </div>
                </div>
                <div className="border border-card-border rounded-lg p-gutter-md">
                  <div className="font-label text-label-sm text-light-on-surface-variant">
                    WhatsApp Default Language
                  </div>
                  <div className="font-title text-title-md font-hindi mt-1">
                    {settings?.whatsapp_language || 'Hindi (हिन्दी)'}
                  </div>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-xl">
              <section className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-md">
                <h2 className="font-headline text-headline-sm">Service Tariffs</h2>
                <table className="w-full text-left border-collapse text-body-sm tabular-nums">
                  <thead className="border-b border-card-border font-label text-label-sm text-light-on-surface-variant">
                    <tr>
                      <th className="py-2">Service</th>
                      <th className="py-2">Unit</th>
                      <th className="py-2 text-right">Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-card-border">
                    {(settings?.tariffs || []).map((t) => (
                      <tr key={t.service}>
                        <td className="py-2.5 font-label">{t.label}</td>
                        <td className="py-2.5 text-light-on-surface-variant">{t.unit}</td>
                        <td className="py-2.5 text-right font-label">{formatINR(t.rate_paise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-md">
                <h2 className="font-headline text-headline-sm">Integrations &amp; Templates</h2>
                <div className="flex flex-col gap-gutter-sm">
                  {(settings?.integrations || []).map((intg) => (
                    <div
                      key={intg.name}
                      className="border border-card-border rounded-lg p-gutter-md flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-label text-label-md">{intg.name}</div>
                        <div className="font-body text-body-sm text-light-on-surface-variant">
                          {intg.detail}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full font-label text-label-sm capitalize shrink-0 ${
                          intg.status === 'connected'
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {intg.status}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </>
        ) : (
          <section className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-lg max-w-3xl">
            <div>
              <h1 className="font-headline text-headline-md text-light-on-surface">
                Help &amp; Quick Reference
              </h1>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                Press <kbd className="px-1.5 py-0.5 rounded bg-light-surface-container border border-card-border font-label text-label-sm">⌘K</kbd> anywhere to jump between operations, fleet, and finance screens.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md text-body-sm">
              <div className="border border-card-border rounded-lg p-gutter-md">
                <div className="font-title text-title-md mb-1">Demo Accounts</div>
                <ul className="flex flex-col gap-1 text-light-on-surface-variant">
                  <li><strong>Owner:</strong> owner@dharti.local</li>
                  <li><strong>Manager:</strong> manager@dharti.local</li>
                  <li><strong>Mechanic:</strong> mechanic@dharti.local</li>
                  <li><strong>Operator OP-04:</strong> +919000000104 (PIN 1234)</li>
                </ul>
              </div>
              <div className="border border-card-border rounded-lg p-gutter-md">
                <div className="font-title text-title-md mb-1">Data Conventions</div>
                <ul className="flex flex-col gap-1 text-light-on-surface-variant">
                  <li>Money stored in integer paise, displayed in ₹ INR.</li>
                  <li>Indore area rule: 1 bigha = 0.6250 acre.</li>
                  <li>All times rendered in IST (Asia/Kolkata).</li>
                  <li>Ledger entries are immutable; corrections use reversals.</li>
                </ul>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  const created = await api.simulateMissedCall();
                  onToast(`Simulated missed call ${created.ref} in Inbox.`, 'info');
                }}
                className="px-4 py-2 rounded border border-card-border font-label text-label-md hover:bg-light-surface-container"
              >
                Simulate Missed Call in Inbox
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
