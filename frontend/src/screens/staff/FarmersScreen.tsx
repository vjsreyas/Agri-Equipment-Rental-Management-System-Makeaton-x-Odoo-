import { useState } from 'react';
import type { S } from '../../api/client';
import { useApi, useApiMutation } from '../../api/hooks';
import { ServiceName, villageName } from '../../api/shared';
import { Field, DataTable, PagedTable, useVillages } from '../../components/data';
import { Input, QueryState, Select, useToast } from '../../components/kit';
import { Button, Modal, Panel, StatusTag } from '../../components/ui';
import { useI18n } from '../../i18n';
import { useFmt } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';

type Farmer = S<'FarmerOut'>;

export function FarmersScreen() {
  const { t, pick } = useI18n();
  const fmt = useFmt();
  const villages = useVillages();
  const [q, setQ] = useState('');
  const [village, setVillage] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  return (
    <Panel title={t('nav.farmers')} action={<Button variant="primary" size="sm" onClick={() => setAdding(true)}>{t('b.add')}</Button>}>
      <div className="flex flex-wrap gap-2 mb-3">
        <Input className="max-w-xs" placeholder={t('b.search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="max-w-xs" value={village} onChange={(e) => setVillage(e.target.value)}>
          <option value="">{t('b.all')}</option>
          {villages.map((v) => <option key={v.id} value={v.id}>{pick(v.name, v.name_hi)}</option>)}
        </Select>
      </div>
      <PagedTable path="/api/v1/farmers" query={{ q, village_id: village }} rowKey={(r) => r.id} onRow={(r) => setOpen(r.id)}
        cols={[
          { head: t('b.name'), cell: (r) => <span className="font-medium">{r.name}</span> },
          { head: t('b.phone'), cell: (r) => r.phone },
          { head: t('b.village'), cell: (r) => villageName(r.village, pick) },
          { head: t('farmers.balance'), cell: (r) => <span className="tabular-nums">{fmt.money(r.balance_paise)}</span>, className: 'text-right' },
        ]} />
      {open && <FarmerDetail id={open} onClose={() => setOpen(null)} />}
      {adding && <FarmerForm onClose={() => setAdding(false)} />}
    </Panel>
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

function FarmerDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, pick, e } = useI18n();
  const fmt = useFmt();
  const { can } = useAuth();
  const d = useApi('/api/v1/farmers/{farmer_id}', { path: { farmer_id: id } });
  const [editing, setEditing] = useState(false);
  const [fieldEdit, setFieldEdit] = useState<S<'FieldOut'> | 'new' | null>(null);
  const f = d.data;
  return (
    <Modal open title={f?.name ?? t('nav.farmers')} subtitle={f ? `${f.phone} · ${villageName(f.village, pick)}` : undefined} onClose={onClose} width="max-w-3xl">
      <QueryState q={d}>
        {f && (
          <div className="space-y-4 text-[13px]">
            <div className="flex flex-wrap gap-4 items-center">
              <span>{t('farmers.balance')}: <b className="tabular-nums">{fmt.money(f.balance_paise)}</b></span>
              <span>{t('farmers.deposit')}: <b className="tabular-nums">{fmt.money(f.deposit_held_paise)}</b></span>
              <Button size="sm" onClick={() => setEditing(true)}>{t('b.edit')}</Button>
            </div>
            <section>
              <div className="flex justify-between mb-1"><h3 className="font-semibold">{t('farmers.fields')}</h3><Button size="sm" onClick={() => setFieldEdit('new')}>{t('b.add')}</Button></div>
              <DataTable rows={f.fields} rowKey={(r) => r.id} onRow={(r) => setFieldEdit(r)} cols={[
                { head: t('farmers.label'), cell: (r) => r.label ?? '' },
                { head: t('b.village'), cell: (r) => villageName(r.village, pick) },
                { head: t('farmers.area'), cell: (r) => `${fmt.num(r.raw_area)} ${e('land_unit', r.raw_unit)}` },
                { head: t('farmers.acres'), cell: (r) => fmt.acres(r.acres) },
              ]} />
            </section>
            <section>
              <h3 className="font-semibold mb-1">{t('farmers.bookings')}</h3>
              <DataTable rows={f.recent_bookings} rowKey={(r) => r.id} cols={[
                { head: t('farmers.ref'), cell: (r) => r.ref },
                { head: t('b.service'), cell: (r) => <ServiceName code={r.service_code} /> },
                { head: t('b.status'), cell: (r) => <StatusTag label={e('booking_state', r.state)} /> },
                { head: t('b.date'), cell: (r) => fmt.dateTime(r.job_start) },
                { head: t('farmers.acres'), cell: (r) => fmt.acres(r.acres) },
              ]} />
            </section>
            <section>
              <h3 className="font-semibold mb-1">{t('farmers.messages')}</h3>
              <ul className="space-y-1.5 max-h-52 overflow-auto">
                {f.messages.map((m) => (
                  <li key={m.id} className="border border-[#E0E6DF] rounded-lg p-2">
                    <div className="text-[11px] text-[#738279]">{fmt.dateTime(m.created_at)} · {e('outbox_state', m.state)}</div>
                    <div>{m.body}</div>
                  </li>
                ))}
              </ul>
            </section>
            {can('payments.record') || can('khata.read') ? <StatementLink id={f.id} /> : null}
          </div>
        )}
      </QueryState>
      {editing && f && <FarmerForm farmer={f as unknown as Farmer} onClose={() => setEditing(false)} />}
      {fieldEdit && <FieldForm farmerId={id} field={fieldEdit === 'new' ? undefined : fieldEdit} onClose={() => setFieldEdit(null)} />}
    </Modal>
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
