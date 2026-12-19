import { useState } from 'react';
import type { S } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { ServiceName } from '../../api/shared';
import { Field, Tabs, rupeesToPaise, useVillages } from '../../components/data';
import { Input, QueryState, Select, Toggle, useToast } from '../../components/kit';
import { PagedList } from '../../components/L6Parts';
import { Button, Modal, PageHeader, Panel, StatusTag } from '../../components/ui';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';

type Tab = 'general' | 'tariffs' | 'services' | 'units' | 'users' | 'templates';

export function SettingsScreen() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('general');
  return (
    <>
    <PageHeader title={t('nav.settings')} subtitle={t('l6.settings.subtitle')} />
    <Panel>
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'general', label: t('settings.rules') }, { key: 'tariffs', label: t('settings.tariffs') }, { key: 'services', label: t('b.service') },
        { key: 'units', label: t('settings.units') }, { key: 'users', label: t('settings.users') }, { key: 'templates', label: t('settings.templates') }]} />
      {tab === 'general' && <General />}
      {tab === 'tariffs' && <Tariffs />}
      {tab === 'services' && <Services />}
      {tab === 'units' && <Units />}
      {tab === 'users' && <Users />}
      {tab === 'templates' && <Templates />}
    </Panel>
    </>
  );
}

const NUM_FIELDS = ['depot_lat', 'depot_lng', 'road_factor', 'avg_speed_kmph', 'slot_step_minutes', 'confidence_threshold', 'tax_rate_pct'] as const;

function General() {
  const { t, e } = useI18n();
  const toast = useToast();
  const q = useApi('/api/v1/settings');
  const m = useApiMutation('patch', '/api/v1/settings', ['/api/v1/settings']);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const s = q.data;
  const val = (k: keyof S<'SettingsOut'>) => draft[k] ?? String(s?.[k] ?? '');
  const set = (k: string, v: string) => setDraft((d) => ({ ...d, [k]: v }));
  const save = () => {
    const body: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(draft)) body[k] = (NUM_FIELDS as readonly string[]).includes(k) ? Number(v) : k === 'holidays' ? v.split(',').map((x) => x.trim()).filter(Boolean) : v;
    m.mutate({ body: body as never }, { onError: toast.error, onSuccess: () => { setDraft({}); toast.push(t('common.saved')); } });
  };
  return (
    <QueryState q={q}>
      {s && (
        <div className="space-y-5 max-w-3xl">
          <Group title={t('settings.group.location')}>
            {(['depot_lat', 'depot_lng'] as const).map((k) => <Field key={k} label={t(`settings.f.${k}`)}><Input inputMode="decimal" value={val(k)} onChange={(ev) => set(k, ev.target.value)} /></Field>)}
          </Group>
          <Group title={t('settings.group.schedule')}>
            {(['working_hours_start', 'working_hours_end'] as const).map((k) => <Field key={k} label={t(`settings.f.${k}`)}><Input value={val(k)} onChange={(ev) => set(k, ev.target.value)} /></Field>)}
            {(['road_factor', 'avg_speed_kmph', 'slot_step_minutes', 'confidence_threshold'] as const).map((k) => <Field key={k} label={t(`settings.f.${k}`)}><Input inputMode="decimal" value={val(k)} onChange={(ev) => set(k, ev.target.value)} /></Field>)}
            <Field label={t('settings.f.holidays')}><Input value={draft.holidays ?? s.holidays.join(', ')} onChange={(ev) => set('holidays', ev.target.value)} /></Field>
          </Group>
          <Group title={t('settings.f.farmer_language')}>
            <Field label={t('settings.f.farmer_language')}>
              <Select value={val('farmer_language')} onChange={(ev) => set('farmer_language', ev.target.value)}>
                <option value="hi">हिन्दी (Hindi)</option>
                <option value="en">English</option>
              </Select>
            </Field>
          </Group>
          <Group title={t('settings.group.billing')}>
            {(['upi_id', 'tax_rate_pct'] as const).map((k) => <Field key={k} label={t(`settings.f.${k}`)}><Input inputMode={k === 'upi_id' ? undefined : 'decimal'} value={val(k)} onChange={(ev) => set(k, ev.target.value)} /></Field>)}
            <Field label={t('settings.f.overdue_service_policy')}>
              <Select value={val('overdue_service_policy')} onChange={(ev) => set('overdue_service_policy', ev.target.value)}>
                {(['warn', 'block'] as const).map((p) => <option key={p} value={p}>{e('overdue_policy', p)}</option>)}
              </Select>
            </Field>
          </Group>
          <div className="flex items-center gap-3 text-[13px]">
            <Toggle label={t('settings.f.downtime_default_billable')} on={(draft.downtime_default_billable ?? String(s.downtime_default_billable)) === 'true'} onChange={() => set('downtime_default_billable', String(!((draft.downtime_default_billable ?? String(s.downtime_default_billable)) === 'true')))} />
            {t('settings.f.downtime_default_billable')}
          </div>
          <ClearChats />
          <div className="sticky bottom-0 bg-white/90 backdrop-blur py-3 border-t border-[#E5E7EB]"><Button variant="primary" disabled={!Object.keys(draft).length || m.isPending} onClick={save}>{t('b.save')}</Button></div>
        </div>
      )}
    </QueryState>
  );
}

function ClearChats() {
  const { t } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const m = useApiMutation('delete', '/api/v1/chats', ['/api/v1/chats', '/api/v1/inbox', '/api/v1/callbacks', '/api/v1/requests']);
  return (
    <fieldset className="border border-[#FCA5A5] rounded-lg p-4">
      <legend className="px-1 text-[12px] font-semibold uppercase tracking-wide text-[#B91C1C]">{t('chats.clear')}</legend>
      <p className="text-[13px] text-[#4B5563] mb-3">{t('chats.clear.help')}</p>
      <Button variant="danger" onClick={() => setOpen(true)}>{t('chats.clear')}</Button>
      <Modal open={open} title={t('chats.clear')} onClose={() => setOpen(false)}>
        <p className="text-[13.5px] mb-4">{t('chats.clear.confirm')}</p>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
          <Button variant="danger" disabled={m.isPending} onClick={() => m.mutate({}, { onError: toast.error, onSuccess: () => { toast.push(t('chats.clear.done'), 'success'); setOpen(false); } })}>{t('chats.clear')}</Button>
        </div>
      </Modal>
    </fieldset>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="border border-[#E5E7EB] rounded-lg p-4">
      <legend className="px-1 text-[12px] font-semibold uppercase tracking-wide text-[#6B7280]">{title}</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{children}</div>
    </fieldset>
  );
}

function Tariffs() {
  const { t } = useI18n();
  const fmt = useFmt();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <div className="mb-2"><Button size="sm" variant="primary" onClick={() => setAdding(true)}>{t('b.add')}</Button></div>
      <PagedList path="/api/v1/tariffs" rowKey={(r) => r.id} cols={[
        { head: t('b.service'), cell: (r) => <ServiceName code={r.service_code} /> }, { head: t('settings.season'), cell: (r) => r.season },
        { head: t('settings.rate'), cell: (r) => fmt.money(r.rate_paise), className: 'text-right' }, { head: t('tools.deposit'), cell: (r) => fmt.money(r.deposit_paise), className: 'text-right' },
        { head: t('b.from'), cell: (r) => fmt.date(r.valid_from) }, { head: t('b.to'), cell: (r) => fmt.date(r.valid_to) }]} />
      {adding && <TariffForm onClose={() => setAdding(false)} />}
    </>
  );
}

function TariffForm({ onClose }: { onClose: () => void }) {
  const { t, pick } = useI18n();
  const toast = useToast();
  const svc = useApi('/api/v1/services');
  const [f, setF] = useState({ service: '', season: '', rate: '', deposit: '', from: '', to: '' });
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const m = useApiMutation('post', '/api/v1/tariffs', ['/api/v1/tariffs', '/api/v1/services']);
  return (
    <Modal open title={t('settings.tariffs')} onClose={onClose}>
      <div className="space-y-3">
        <Field label={t('b.service')}><Select value={f.service} onChange={(ev) => set('service', ev.target.value)}><option value="" />{(svc.data?.items ?? []).map((s) => <option key={s.code} value={s.code}>{pick(s.name, s.name_hi)}</option>)}</Select></Field>
        <Field label={t('settings.season')}><Input value={f.season} onChange={(ev) => set('season', ev.target.value)} /></Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Field label={t('settings.rate')}><Input inputMode="decimal" value={f.rate} onChange={(ev) => set('rate', ev.target.value)} /></Field>
          <Field label={t('tools.deposit')}><Input inputMode="decimal" value={f.deposit} onChange={(ev) => set('deposit', ev.target.value)} /></Field>
          <Field label={t('b.from')}><Input type="date" value={f.from} onChange={(ev) => set('from', ev.target.value)} /></Field>
          <Field label={t('b.to')}><Input type="date" value={f.to} onChange={(ev) => set('to', ev.target.value)} /></Field>
        </div>
        <Button variant="primary" disabled={!f.service || !f.season || !f.rate || !f.from || !f.to || m.isPending} onClick={() => m.mutate({ body: { service_code: f.service as S<'ServiceCode'>, season: f.season, rate_paise: rupeesToPaise(f.rate), deposit_paise: f.deposit ? rupeesToPaise(f.deposit) : 0, valid_from: f.from, valid_to: f.to } }, { onSuccess: onClose, onError: toast.error })}>{t('b.save')}</Button>
      </div>
    </Modal>
  );
}

function Services() {
  const { t } = useI18n();
  const fmt = useFmt();
  const toast = useToast();
  const m = useApiMutation('patch', '/api/v1/services/{code}', ['/api/v1/services']);
  return (
    <PagedList path="/api/v1/services" rowKey={(r) => r.id} cols={[
      { head: t('b.service'), cell: (r) => <ServiceName code={r.code} /> },
      { head: t('settings.rate'), cell: (r) => fmt.money(r.rate_paise), className: 'text-right' },
      { head: t('settings.workRate'), cell: (r) => fmt.num(r.work_rate_acres_per_hour), className: 'text-right' },
      { head: t('settings.setup'), cell: (r) => r.setup_minutes, className: 'text-right' },
      { head: t('settings.active'), cell: (r) => <Toggle label={r.code} on={r.active} onChange={() => m.mutate({ path: { code: r.code }, body: { active: !r.active } }, { onError: toast.error })} /> }]} />
  );
}

function Units() {
  const { t, e } = useI18n();
  const toast = useToast();
  const enums = useApi('/api/v1/meta/enums', {}, { staleTime: Infinity });
  const [f, setF] = useState({ district: '', unit: '', acres: '' });
  const m = useApiMutation('put', '/api/v1/district-units', ['/api/v1/district-units']);
  return (
    <>
      <PagedList path="/api/v1/district-units" rowKey={(r) => r.id} cols={[
        { head: t('settings.district'), cell: (r) => r.district }, { head: t('farmers.unit'), cell: (r) => e('land_unit', r.unit) }, { head: t('settings.acresPerUnit'), cell: (r) => r.acres_per_unit, className: 'text-right' }]} />
      <div className="flex flex-wrap items-end gap-2 mt-3">
        <Field label={t('settings.district')}><Input value={f.district} onChange={(ev) => setF({ ...f, district: ev.target.value })} /></Field>
        <Field label={t('farmers.unit')}><Select value={f.unit} onChange={(ev) => setF({ ...f, unit: ev.target.value })}><option value="" />{(enums.data?.land_units ?? []).map((u) => <option key={u} value={u}>{e('land_unit', u)}</option>)}</Select></Field>
        <Field label={t('settings.acresPerUnit')}><Input inputMode="decimal" value={f.acres} onChange={(ev) => setF({ ...f, acres: ev.target.value })} /></Field>
        <Button variant="primary" disabled={!f.district || !f.unit || !f.acres || m.isPending} onClick={() => m.mutate({ body: { district: f.district, unit: f.unit as S<'LandUnit'>, acres_per_unit: f.acres } }, { onError: toast.error, onSuccess: () => setF({ district: '', unit: '', acres: '' }) })}>{t('b.save')}</Button>
      </div>
    </>
  );
}

function Users() {
  const { t, e } = useI18n();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const m = useApiMutation('patch', '/api/v1/users/{user_id}', ['/api/v1/users']);
  return (
    <>
      <div className="mb-2"><Button size="sm" variant="primary" onClick={() => setAdding(true)}>{t('b.add')}</Button></div>
      <PagedList path="/api/v1/users" rowKey={(r) => r.id} cols={[
        { head: t('b.name'), cell: (r) => r.name }, { head: t('b.phone'), cell: (r) => r.phone }, { head: t('settings.role'), cell: (r) => e('role', r.role) },
        { head: t('settings.active'), cell: (r) => <Toggle label={r.name} on={r.active} onChange={() => m.mutate({ path: { user_id: r.id }, body: { active: !r.active } }, { onError: toast.error })} /> }]} />
      {adding && <UserForm onClose={() => setAdding(false)} />}
    </>
  );
}

function UserForm({ onClose }: { onClose: () => void }) {
  const { t, e, lang } = useI18n();
  const toast = useToast();
  const enums = useApi('/api/v1/meta/enums', {}, { staleTime: Infinity });
  const [f, setF] = useState({ name: '', phone: '', email: '', role: '', secret: '' });
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const m = useApiMutation('post', '/api/v1/users', ['/api/v1/users']);
  const isOp = f.role === 'operator';
  return (
    <Modal open title={t('settings.users')} onClose={onClose}>
      <div className="space-y-3">
        <Field label={t('b.name')}><Input value={f.name} onChange={(ev) => set('name', ev.target.value)} /></Field>
        <Field label={t('b.phone')}><Input value={f.phone} onChange={(ev) => set('phone', ev.target.value)} /></Field>
        <Field label={t('settings.role')}><Select value={f.role} onChange={(ev) => set('role', ev.target.value)}><option value="" />{(enums.data?.roles ?? []).map((r) => <option key={r} value={r}>{e('role', r)}</option>)}</Select></Field>
        {!isOp && <Field label="Email"><Input type="email" value={f.email} onChange={(ev) => set('email', ev.target.value)} /></Field>}
        <Field label={isOp ? 'PIN' : t('login.password')}><Input type="password" value={f.secret} onChange={(ev) => set('secret', ev.target.value)} /></Field>
        <Button variant="primary" disabled={!f.name || !f.phone || !f.role || !f.secret || m.isPending} onClick={() => m.mutate({ body: { name: f.name, phone: f.phone, language: lang, role: f.role as S<'Role'>, ...(f.email && !isOp ? { email: f.email } : {}), ...(isOp ? { pin: f.secret } : { password: f.secret }) } }, { onSuccess: onClose, onError: toast.error })}>{t('b.save')}</Button>
      </div>
    </Modal>
  );
}

function Templates() {
  const { e } = useI18n();
  return (
    <PagedList path="/api/v1/templates" rowKey={(r) => r.key} cols={[
      { head: '', cell: (r) => <StatusTag label={e('template_key', r.key)} /> }, { head: '', cell: (r) => <span lang="hi">{r.body_hi}</span> }]} />
  );
}

export function useVillageList() { return useVillages(); }
