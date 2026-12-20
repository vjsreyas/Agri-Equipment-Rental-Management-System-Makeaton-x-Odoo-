import { useState } from 'react';
import type { S } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { ServiceName, villageName } from '../../api/shared';
import { Field, DataTable, usePaged, useVillages } from '../../components/data';
import { Input, QueryState, Select, useToast } from '../../components/kit';
import { Button, EmptyState, Modal, PageHeader, SidePane, StatusTag } from '../../components/ui';
import { ListBody, useEscClose, usePanePref } from '../../components/L3Parts';
import { CalendarX, MapPin, MessageSquare, Plus, Search, Users } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';

type Farmer = S<'FarmerOut'>;

export function FarmersScreen() {
  const { t } = useI18n();
  const fmt = useFmt();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [pane, setPane] = usePanePref('farmers', 'detail', true);
  const list = usePaged('/api/v1/farmers', { q });
  const filtered = !!q;
  useEscClose(pane && !!open, () => setPane(false));
  const addBtn = <Button variant="primary" size="sm" onClick={() => setAdding(true)}><Plus className="w-4 h-4" />{t('b.add')}</Button>;
  return (
    <>
      <PageHeader title={t('nav.farmers')} subtitle={t('l3.farmers.sub')} actions={addBtn} />
      <div className="flex flex-col xl:flex-row gap-4 items-stretch xl:items-start">
        <div className="flex-1 min-w-0 bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
          <div className="flex flex-wrap gap-2 p-3 border-b border-[#E5E7EB]">
            <Input className="flex-1 min-w-[10rem] max-w-xs" placeholder={t('b.search')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <ListBody q={list} empty={filtered
            ? { icon: Search, title: t('l3.farmers.noMatch'), description: t('l3.farmers.noMatchHint'), action: <Button size="sm" onClick={() => { setQ(''); }}>{t('l3.clearFilters')}</Button> }
            : { icon: Users, title: t('l3.farmers.empty'), description: t('l3.farmers.emptyHint'), action: addBtn }}>
            <ul className="divide-y divide-[#F3F4F6]">
              {list.items.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => { setOpen(r.id); setPane(true); }}
                    className={`w-full text-left px-4 py-3 flex items-center gap-3 cursor-pointer hover:bg-[#F9FAFB] ${open === r.id ? 'bg-[#F0F7F2]' : ''}`}>
                    <span className="w-9 h-9 shrink-0 rounded-full bg-[#E8F1EB] text-[#17452C] flex items-center justify-center text-[13px] font-semibold">{(r.name.trim()[0] ?? '?').toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium text-[#111827] truncate">{r.name}</span>
                      <span className="block text-[12px] text-[#6B7280] truncate">{r.phone}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-[11px] text-[#6B7280]">{t('farmers.balance')}</span>
                      <span className="block text-[13px] font-medium tabular-nums">{fmt.money(r.balance_paise)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </ListBody>
        </div>
        <SidePane open={pane} onToggle={() => setPane(!pane)} title={t('l3.farmers.pane')} width="xl:w-[420px] w-full" closeLabel={t('common.close')} openLabel={t('l3.open')}>
          {open ? <FarmerDetail key={open} id={open} /> : <EmptyState icon={Users} compact title={t('l3.farmers.pick')} description={t('l3.farmers.pickHint')} />}
        </SidePane>
      </div>
      {adding && <FarmerForm onClose={() => setAdding(false)} />}
    </>
  );
}

function FarmerForm({ onClose, farmer }: { onClose: () => void; farmer?: Farmer }) {
  const { t, pick } = useI18n();
  const toast = useToast();
  const villages = useVillages();
  const [name, setName] = useState(farmer?.name ?? '');
  const [phone, setPhone] = useState(farmer?.phone ?? '');
  const [village, setVillage] = useState(farmer?.village?.id ?? '');
  const { lang } = useI18n();
  const create = useApiMutation('post', '/api/v1/farmers', ['/api/v1/farmers']);
  const patch = useApiMutation('patch', '/api/v1/farmers/{farmer_id}', ['/api/v1/farmers']);
  const done = { onSuccess: onClose, onError: toast.error };
  const submit = () => farmer
    ? patch.mutate({ path: { farmer_id: farmer.id }, body: { name, village_id: village || undefined } }, done)
    : create.mutate({ body: { name, phone, language: lang, village_id: village || undefined } }, done);
  return (
    <Modal open title={farmer ? t('b.edit') : t('b.add')} onClose={onClose}>
      <div className="space-y-3">
        <Field label={t('b.name')}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        {!farmer && <Field label={t('b.phone')}><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>}
        <Field label={t('b.village')}>
          <Select value={village} onChange={(e) => setVillage(e.target.value)}>
            <option value="" />
            {villages.map((v) => <option key={v.id} value={v.id}>{pick(v.name, v.name_hi)}</option>)}
          </Select>
        </Field>
        <Button variant="primary" disabled={!name || (!farmer && !phone) || create.isPending || patch.isPending} onClick={submit}>{t('b.save')}</Button>
      </div>
    </Modal>
  );
}

function FieldForm({ farmerId, field, onClose }: { farmerId: string; field?: S<'FieldOut'>; onClose: () => void }) {
  const { t, pick, e } = useI18n();
  const toast = useToast();
  const villages = useVillages();
  const units = useApi('/api/v1/meta/enums', {}, { staleTime: Infinity });
  const [village, setVillage] = useState(field?.village?.id ?? '');
  const [label, setLabel] = useState(field?.label ?? '');
  const [area, setArea] = useState(field?.raw_area ?? '');
  const [unit, setUnit] = useState<S<'LandUnit'> | ''>(field?.raw_unit ?? '');
  const create = useApiMutation('post', '/api/v1/farmers/{farmer_id}/fields', ['/api/v1/farmers']);
  const patch = useApiMutation('patch', '/api/v1/fields/{field_id}', ['/api/v1/farmers']);
  const opts = { onSuccess: onClose, onError: toast.error };
  const submit = () => {
    if (!unit) return;
    const body = { village_id: village, label: label || undefined, raw_area: area, raw_unit: unit };
    if (field) patch.mutate({ path: { field_id: field.id }, body }, opts);
    else create.mutate({ path: { farmer_id: farmerId }, body }, opts);
  };
  return (
    <Modal open title={t('farmers.field')} onClose={onClose}>
      <div className="space-y-3">
        <Field label={t('b.village')}>
          <Select value={village} onChange={(ev) => setVillage(ev.target.value)}>
            <option value="" />
            {villages.map((v) => <option key={v.id} value={v.id}>{pick(v.name, v.name_hi)}</option>)}
          </Select>
        </Field>
        <Field label={t('farmers.label')}><Input value={label} onChange={(ev) => setLabel(ev.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('farmers.area')}><Input inputMode="decimal" value={area} onChange={(ev) => setArea(ev.target.value)} /></Field>
          <Field label={t('farmers.unit')}>
            <Select value={unit} onChange={(ev) => setUnit(ev.target.value as S<'LandUnit'>)}>
              <option value="" />
              {(units.data?.land_units ?? []).map((u) => <option key={u} value={u}>{e('land_unit', u)}</option>)}
            </Select>
          </Field>
        </div>
        <Button variant="primary" disabled={!village || !area || !unit || create.isPending || patch.isPending} onClick={submit}>{t('b.save')}</Button>
      </div>
    </Modal>
  );
}

function FarmerDetail({ id }: { id: string }) {
  const { t, pick, e } = useI18n();
  const fmt = useFmt();
  const { can } = useAuth();
  const d = useApi('/api/v1/farmers/{farmer_id}', { path: { farmer_id: id } });
  const [editing, setEditing] = useState(false);
  const [fieldEdit, setFieldEdit] = useState<S<'FieldOut'> | 'new' | null>(null);
  const f = d.data;
  const [vsel, setVsel] = useState('');
  const vlist = f ? [...new Map(f.fields.filter((x) => x.village).map((x) => [x.village!.id, x.village!])).values()] : [];
  const shownFields = f ? (vsel ? f.fields.filter((x) => x.village?.id === vsel) : f.fields) : [];
  return (
    <div className="p-4 min-w-0">
      <QueryState q={d}>
        {f && (
          <div className="space-y-4 text-[13px] min-w-0 break-words">
            <div>
              <div className="text-[16px] font-semibold text-[#111827] break-words">{f.name}</div>
              <div className="text-[12px] text-[#6B7280] break-words">{f.phone}</div>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2 items-center">
              <span>{t('farmers.balance')}: <b className="tabular-nums">{fmt.money(f.balance_paise)}</b></span>
              <span>{t('farmers.deposit')}: <b className="tabular-nums">{fmt.money(f.deposit_held_paise)}</b></span>
              <Button size="sm" onClick={() => setEditing(true)}>{t('b.edit')}</Button>
            </div>
            <section>
              <div className="flex justify-between mb-1"><h3 className="font-semibold">{t('farmers.fields')}</h3><Button size="sm" onClick={() => setFieldEdit('new')}>{t('b.add')}</Button></div>
              {vlist.length > 1 && (
                <div className="flex flex-wrap gap-1.5 mb-2" role="tablist">
                  {[{ id: '', label: t('b.all') }, ...vlist.map((v) => ({ id: v.id, label: villageName(v, pick) }))].map((o) => (
                    <button key={o.id} type="button" onClick={() => setVsel(o.id)}
                      className={`px-2.5 py-0.5 rounded-full text-[12px] border cursor-pointer ${vsel === o.id ? 'bg-[#17452C] text-white border-[#17452C]' : 'bg-white text-[#374151] border-[#D1D5DB] hover:bg-[#F9FAFB]'}`}>{o.label}</button>
                  ))}
                </div>
              )}
              {f.fields.length === 0 ? <EmptyState compact icon={MapPin} title={t('l3.farmers.noFields')} description={t('l3.farmers.noFieldsHint')} /> : <DataTable rows={shownFields} rowKey={(r) => r.id} onRow={(r) => setFieldEdit(r)} cols={[
                { head: t('farmers.label'), cell: (r) => r.label ?? '' },
                { head: t('b.village'), cell: (r) => villageName(r.village, pick) },
                { head: t('farmers.area'), cell: (r) => `${fmt.num(r.raw_area)} ${e('land_unit', r.raw_unit)}` },
                { head: t('farmers.acres'), cell: (r) => fmt.acres(r.acres) },
              ]} />}
            </section>
            <section>
              <h3 className="font-semibold mb-1">{t('farmers.bookings')}</h3>
              {f.recent_bookings.length === 0 ? <EmptyState compact icon={CalendarX} title={t('l3.farmers.noBookings')} /> : <DataTable rows={f.recent_bookings} rowKey={(r) => r.id} cols={[
                { head: t('farmers.ref'), cell: (r) => r.ref },
                { head: t('b.service'), cell: (r) => <ServiceName code={r.service_code} /> },
                { head: t('b.status'), cell: (r) => <StatusTag label={e('booking_state', r.state)} /> },
                { head: t('b.date'), cell: (r) => fmt.dateTime(r.job_start) },
                { head: t('farmers.acres'), cell: (r) => fmt.acres(r.acres) },
              ]} />}
            </section>
            <section>
              <h3 className="font-semibold mb-1">{t('farmers.messages')}</h3>
              {f.messages.length === 0 ? <EmptyState compact icon={MessageSquare} title={t('l3.farmers.noMessages')} /> : <ul className="space-y-1.5 max-h-52 overflow-auto">
                {f.messages.map((m) => (
                  <li key={m.id} className="border border-[#E5E7EB] rounded-lg p-2">
                    <div className="text-[11px] text-[#6B7280]">{fmt.dateTime(m.created_at)} · {e('outbox_state', m.state)}</div>
                    <div>{m.body}</div>
                  </li>
                ))}
              </ul>}
            </section>
            {can('payments.record') || can('khata.read') ? <StatementLink id={f.id} /> : null}
          </div>
        )}
      </QueryState>
      {editing && f && <FarmerForm farmer={f as unknown as Farmer} onClose={() => setEditing(false)} />}
      {fieldEdit && <FieldForm farmerId={id} field={fieldEdit === 'new' ? undefined : fieldEdit} onClose={() => setFieldEdit(null)} />}
    </div>
  );
}

function StatementLink({ id }: { id: string }) {
  const { t } = useI18n();
  const fmt = useFmt();
  const [show, setShow] = useState(false);
  const s = useApi('/api/v1/farmers/{farmer_id}/statement', { path: { farmer_id: id } }, { enabled: show });
  return (
    <section>
      <Button size="sm" onClick={() => setShow((v) => !v)}>{t('khata.statement')}</Button>
      {show && (
        <QueryState q={s}>
          {s.data && (
            <div className="mt-2">
              <DataTable rows={s.data.lines} rowKey={(r) => `${r.date}${r.kind}${r.ref ?? ''}${r.description}${r.balance_paise}`} cols={[
                { head: t('b.date'), cell: (r) => fmt.date(r.date) },
                { head: t('b.reason'), cell: (r) => r.description },
                { head: t('khata.debit'), cell: (r) => fmt.money(r.debit_paise), className: 'text-right' },
                { head: t('khata.credit'), cell: (r) => fmt.money(r.credit_paise), className: 'text-right' },
                { head: t('farmers.balance'), cell: (r) => fmt.money(r.balance_paise), className: 'text-right' },
              ]} />
            </div>
          )}
        </QueryState>
      )}
    </section>
  );
}
