import { useState, useEffect } from 'react';
import { api } from '../lib/api.ts';
import { bighaToAcres, formatINR, getInitials } from '../lib/format.ts';
import { TopHeader } from '../components/TopHeader.tsx';
import { Modal } from '../components/Modal.tsx';
import type { AuthUser, Farmer, FarmerField, PaymentMethod, UserRole } from '../types/api.ts';

interface FarmersPageProps {
  user: AuthUser;
  onSwitchRole: (role: UserRole) => void;
  onToggleSidebar: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning' | 'danger') => void;
}

export function FarmersPage({
  user,
  onSwitchRole,
  onToggleSidebar,
  onToast,
}: FarmersPageProps) {
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [totalRegistered, setTotalRegistered] = useState(1204);
  const [villages, setVillages] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string>('f-ramu');
  const [search, setSearch] = useState('');
  const [villageFilter, setVillageFilter] = useState('All 40 Villages');
  const [statusFilter, setStatusFilter] = useState('All Farmers');

  const [newFarmerOpen, setNewFarmerOpen] = useState(false);
  const [newFarmerForm, setNewFarmerForm] = useState({
    name: '',
    hindi_name: '',
    phone: '+91 ',
    village: 'Rampur',
    group_badge: '',
  });

  const [fieldModalOpen, setFieldModalOpen] = useState(false);
  const [editingField, setEditingField] = useState<FarmerField | null>(null);
  const [fieldForm, setFieldForm] = useState({
    name: '',
    area_bigha: '8',
    crops: 'Soybean & Wheat',
    landmark: '',
  });

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [paymentRef, setPaymentRef] = useState('');

  const loadFarmers = async () => {
    try {
      const res = await api.getFarmers(search, villageFilter, statusFilter);
      setFarmers(res.items);
      setTotalRegistered(res.total_registered);
      setVillages(res.villages);
      if (res.items.length > 0 && !res.items.some((f) => f.id === selectedId)) {
        setSelectedId(res.items[0].id);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load farmers.', 'danger');
    }
  };

  useEffect(() => {
    loadFarmers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, villageFilter, statusFilter]);

  const selected = farmers.find((f) => f.id === selectedId) || farmers[0];

  const handleCreateFarmer = async () => {
    if (!newFarmerForm.name.trim() || !newFarmerForm.phone.trim()) {
      onToast('Name and phone are required.', 'warning');
      return;
    }
    try {
      const created = await api.createFarmer(newFarmerForm);
      setNewFarmerOpen(false);
      setNewFarmerForm({ name: '', hindi_name: '', phone: '+91 ', village: 'Rampur', group_badge: '' });
      await loadFarmers();
      setSelectedId(created.id);
      onToast(`Registered ${created.name} (${created.village}).`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not register farmer.', 'danger');
    }
  };

  const openAddField = () => {
    setEditingField(null);
    setFieldForm({ name: '', area_bigha: '8', crops: 'Soybean & Wheat', landmark: '' });
    setFieldModalOpen(true);
  };

  const openEditField = (fld: FarmerField) => {
    setEditingField(fld);
    setFieldForm({
      name: fld.name,
      area_bigha: fld.area_bigha,
      crops: fld.crops,
      landmark: fld.landmark,
    });
    setFieldModalOpen(true);
  };

  const saveField = async () => {
    if (!selected || !fieldForm.name.trim()) {
      onToast('Field name is required.', 'warning');
      return;
    }
    try {
      const updated = editingField
        ? await api.updateField(editingField.id, fieldForm)
        : await api.addField(selected.id, fieldForm);
      setFarmers((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
      setFieldModalOpen(false);
      onToast(editingField ? 'Field updated.' : 'New field added.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save field.', 'danger');
    }
  };

  const handleRecordPayment = async () => {
    if (!selected) return;
    const rupees = Number(paymentAmount);
    if (!rupees || rupees <= 0) {
      onToast('Enter a valid payment amount.', 'warning');
      return;
    }
    try {
      const res = await api.recordPayment({
        farmer_id: selected.id,
        amount_paise: Math.round(rupees * 100),
        method: paymentMethod,
        reference: paymentRef || undefined,
      });
      setPaymentModalOpen(false);
      setPaymentAmount('');
      setPaymentRef('');
      await loadFarmers();
      onToast(`Recorded ${formatINR(Math.round(rupees * 100))} (${res.receipt_ref}).`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Payment failed.', 'danger');
    }
  };

  const duesBadgeClass = (f: Farmer) => {
    if (f.outstanding_paise > 900000 || f.overdue) {
      return 'bg-danger-container text-on-danger-container';
    }
    return 'bg-warning-container text-on-warning-container';
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-light-surface-container-low">
      <TopHeader
        title="Farmers & Registered Fields • CRM Directory"
        isHeading
        searchPlaceholder="Search farmer, village..."
        searchValue={search}
        onSearchChange={setSearch}
        searchWidthClass="w-56"
        user={user}
        onSwitchRole={onSwitchRole}
        onToggleSidebar={onToggleSidebar}
        hideProfilePill
        rightControls={
          <>
            <select
              value={villageFilter}
              onChange={(e) => setVillageFilter(e.target.value)}
              aria-label="Filter by village"
              className="px-gutter-md py-1 rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md text-light-on-surface"
            >
              <option value="All 40 Villages">All 40 Villages</option>
              {villages.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter farmers"
              className="px-gutter-md py-1 rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md text-light-on-surface"
            >
              <option value="All Farmers">All Farmers</option>
              <option value="With Dues">With Dues</option>
              <option value="Overdue">Overdue</option>
              <option value="Co-op Members">Co-op Members</option>
            </select>
            <button
              type="button"
              onClick={() => setNewFarmerOpen(true)}
              className="px-gutter-md py-1.5 rounded bg-brand-green text-on-brand-green font-label text-label-md hover:bg-action-green transition-colors"
            >
              + Register New Farmer
            </button>
          </>
        }
      />

      <main className="p-page-margin grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        {/* Left Directory List */}
        <section className="lg:col-span-4 bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-sm text-light-on-surface tabular-nums">
            Farmers ({totalRegistered.toLocaleString('en-IN')} registered)
          </h2>

          <div className="flex flex-col gap-gutter-sm">
            {farmers.map((f) => {
              const isSelected = f.id === selected?.id;
              return (
                <article
                  key={f.id}
                  onClick={() => setSelectedId(f.id)}
                  className={`rounded-lg p-gutter-md cursor-pointer border transition-colors ${
                    isSelected
                      ? 'bg-light-primary-container border-action-green'
                      : 'border-card-border hover:border-action-green'
                  }`}
                >
                  <div className="font-title text-title-md text-light-on-surface">
                    {f.name} • {f.village}
                  </div>
                  <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    {f.phone}
                  </div>
                  <div className="font-body text-body-sm text-light-on-surface-variant">
                    {f.fields_summary}
                  </div>
                  <span
                    className={`inline-block mt-1 px-gutter-sm py-0.5 rounded font-label text-label-sm tabular-nums ${duesBadgeClass(f)}`}
                  >
                    Dues: {formatINR(f.outstanding_paise)}
                    {f.overdue ? ' (Overdue)' : ''}
                  </span>
                  {f.active_booking_label ? (
                    <div className="font-body text-body-sm text-action-green mt-1">
                      {f.active_booking_label}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        </section>

        {/* Right Detail Profile */}
        {selected ? (
          <section className="lg:col-span-8 bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-xl flex flex-col gap-gutter-xl">
            <div className="border-b border-card-border pb-gutter-md">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Farmer Profile: {selected.name}
                {selected.hindi_name ? (
                  <>
                    {' '}
                    (<span className="font-hindi">{selected.hindi_name}</span>)
                  </>
                ) : null}
              </h2>
            </div>

            {/* Top Profile & KPIs */}
            <div className="flex flex-wrap items-start justify-between gap-gutter-lg">
              <div className="flex items-start gap-gutter-md">
                <div className="w-12 h-12 rounded-full bg-light-primary-container text-action-green flex items-center justify-center font-headline text-headline-sm shrink-0">
                  {getInitials(selected.name)}
                </div>
                <div className="flex flex-col gap-1">
                  <div className="font-title text-title-md text-light-on-surface">
                    {selected.name}
                    {selected.hindi_name ? (
                      <>
                        {' '}
                        (<span className="font-hindi">{selected.hindi_name}</span>)
                      </>
                    ) : null}
                  </div>
                  <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    {selected.phone} (
                    <span className="text-brand-green">
                      {selected.otp_verified ? '✓ OTP Verified' : 'Pending OTP'}
                    </span>
                    )
                  </div>
                  <div className="font-body text-body-sm text-light-on-surface-variant">
                    {selected.district_label}
                  </div>
                  {selected.group_badge ? (
                    <span className="inline-block self-start px-gutter-sm py-0.5 rounded bg-success-container text-on-success-container font-label text-label-sm mt-1">
                      {selected.group_badge}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-stretch gap-gutter-md">
                <div className="border border-card-border rounded-lg px-gutter-lg py-gutter-md text-center">
                  <div className="font-label text-label-sm text-light-on-surface-variant">
                    Total Earned
                  </div>
                  <div className="font-headline text-headline-md text-light-on-surface tabular-nums">
                    {formatINR(selected.total_earned_paise)}
                  </div>
                </div>
                <div className="border border-card-border rounded-lg px-gutter-lg py-gutter-md text-center">
                  <div className="font-label text-label-sm text-light-on-surface-variant">
                    Collected
                  </div>
                  <div className="font-headline text-headline-md text-light-on-surface tabular-nums">
                    {formatINR(selected.collected_paise)}
                  </div>
                </div>
                <div
                  className={`rounded-lg px-gutter-lg py-gutter-md text-center border ${
                    selected.outstanding_paise > 0
                      ? 'border-danger bg-danger-container text-on-danger-container'
                      : 'border-action-green bg-success-container text-on-success-container'
                  }`}
                >
                  <div className="font-label text-label-sm">Outstanding Khata</div>
                  <div className="font-headline text-headline-md tabular-nums">
                    {formatINR(selected.outstanding_paise)}
                  </div>
                  {selected.due_label ? (
                    <div className="font-label text-label-sm">{selected.due_label}</div>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-col gap-gutter-xs shrink-0 w-44">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentAmount(
                      selected.outstanding_paise > 0
                        ? String(Math.round(selected.outstanding_paise / 100))
                        : ''
                    );
                    setPaymentModalOpen(true);
                  }}
                  className="w-full py-gutter-xs rounded bg-brand-green text-on-brand-green font-label text-label-md hover:bg-action-green"
                >
                  Record Payment
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await api.shareFarmerStatement(selected.id);
                    onToast(res.message, 'success');
                  }}
                  className="w-full py-gutter-xs rounded border border-card-border font-label text-label-md hover:bg-light-surface-container-low"
                >
                  Share Statement (WhatsApp)
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="w-full py-gutter-xs rounded border border-card-border font-label text-label-md hover:bg-light-surface-container-low"
                >
                  PDF Statement
                </button>
              </div>
            </div>

            {/* Registered Fields */}
            <div className="flex flex-col gap-gutter-md">
              <h3 className="font-headline text-headline-sm text-light-on-surface">
                Fields ({selected.fields.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
                {selected.fields.map((fld) => (
                  <article
                    key={fld.id}
                    className="border border-card-border rounded-lg p-gutter-lg flex items-center justify-between gap-gutter-md"
                  >
                    <div>
                      <div className="font-title text-title-md text-light-on-surface">
                        {fld.name}
                      </div>
                      <div className="font-body text-body-sm text-light-on-surface mt-1">
                        {fld.area_acres} acres • {fld.crops}
                      </div>
                      <div className="font-body text-body-sm text-light-on-surface-variant">
                        {fld.landmark}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditField(fld)}
                      className="px-gutter-sm py-0.5 rounded border border-card-border font-label text-label-sm shrink-0 hover:bg-light-surface-container-low"
                    >
                      Edit
                    </button>
                  </article>
                ))}
              </div>
              <div>
                <button
                  type="button"
                  onClick={openAddField}
                  className="px-gutter-md py-gutter-xs rounded border border-card-border font-label text-label-md hover:bg-light-surface-container-low"
                >
                  + Add New Field
                </button>
              </div>
            </div>

            {/* Likely This Season */}
            <div className="flex flex-col gap-gutter-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  Likely to Book This Season
                </h3>
                <span className="px-gutter-sm py-0.5 rounded-full bg-light-primary-container text-action-green font-label text-label-sm">
                  Based on past bookings &amp; crops
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
                {selected.predictions.map((pred, idx) => (
                  <article
                    key={pred.service}
                    className={`rounded-lg p-gutter-md flex flex-col justify-between gap-gutter-sm border ${
                      idx === 0
                        ? 'bg-light-primary-container border-action-green'
                        : 'border-card-border bg-light-surface-container-lowest'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-gutter-xs">
                        <span className="font-title text-title-md text-light-on-surface">
                          {pred.service}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-label text-label-sm ${
                            pred.confidence === 'High'
                              ? 'bg-success-container text-on-success-container'
                              : pred.confidence === 'Likely'
                                ? 'bg-warning-container text-on-warning-container'
                                : 'bg-light-surface-container text-light-on-surface-variant'
                          }`}
                        >
                          {pred.confidence}
                        </span>
                      </div>
                      <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                        {pred.reason}
                      </p>
                    </div>
                    <div
                      className={`font-label text-label-sm tabular-nums ${
                        idx === 0 ? 'text-action-green' : 'text-light-on-surface-variant'
                      }`}
                    >
                      Est. {formatINR(pred.estimated_paise)}
                    </div>
                  </article>
                ))}
              </div>
            </div>

            {/* Previous Purchases */}
            <div className="flex flex-col gap-gutter-sm">
              <h3 className="font-headline text-headline-sm text-light-on-surface">
                Previous Purchases
              </h3>
              <div className="border border-card-border rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-card-border font-label text-label-sm text-light-on-surface-variant">
                    <tr>
                      <th className="px-gutter-md py-gutter-sm">Date</th>
                      <th className="px-gutter-md py-gutter-sm">Service</th>
                      <th className="px-gutter-md py-gutter-sm">Field</th>
                      <th className="px-gutter-md py-gutter-sm">Area</th>
                      <th className="px-gutter-md py-gutter-sm">Amount</th>
                      <th className="px-gutter-md py-gutter-sm">Payment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-card-border font-body text-body-sm tabular-nums">
                    {selected.purchases.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-gutter-md py-4 text-center text-light-on-surface-variant">
                          No past bookings recorded yet.
                        </td>
                      </tr>
                    ) : (
                      selected.purchases.map((p) => (
                        <tr key={p.id}>
                          <td className="px-gutter-md py-gutter-sm">{p.date_label}</td>
                          <td className="px-gutter-md py-gutter-sm font-label">{p.service}</td>
                          <td className="px-gutter-md py-gutter-sm">{p.field_name}</td>
                          <td className="px-gutter-md py-gutter-sm">{p.area_label}</td>
                          <td className="px-gutter-md py-gutter-sm font-label">
                            {formatINR(p.amount_paise)}
                          </td>
                          <td className="px-gutter-md py-gutter-sm">
                            <span
                              className={`px-1.5 py-0.5 rounded font-label text-label-sm ${
                                p.status === 'Paid'
                                  ? 'bg-success-container text-on-success-container'
                                  : 'bg-warning-container text-on-warning-container'
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ) : null}
      </main>

      {/* Register Farmer Modal */}
      <Modal
        open={newFarmerOpen}
        title="Register New Farmer"
        subtitle="Adds farmer profile to Indore Hub CRM directory"
        onClose={() => setNewFarmerOpen(false)}
      >
        <div className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Full Name</span>
              <input
                type="text"
                value={newFarmerForm.name}
                onChange={(e) => setNewFarmerForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Mahesh Verma"
                className="px-3 py-2 rounded border border-card-border text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Name (Hindi)</span>
              <input
                type="text"
                value={newFarmerForm.hindi_name}
                onChange={(e) => setNewFarmerForm((f) => ({ ...f, hindi_name: e.target.value }))}
                placeholder="महेश वर्मा"
                className="px-3 py-2 rounded border border-card-border font-hindi text-body-md"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Mobile Phone</span>
              <input
                type="text"
                value={newFarmerForm.phone}
                onChange={(e) => setNewFarmerForm((f) => ({ ...f, phone: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Village</span>
              <select
                value={newFarmerForm.village}
                onChange={(e) => setNewFarmerForm((f) => ({ ...f, village: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md bg-white"
              >
                {(villages.length ? villages : ['Rampur', 'Kampel', 'Sanwer', 'Bicholi']).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Co-op Group (Optional)</span>
            <input
              type="text"
              value={newFarmerForm.group_badge}
              onChange={(e) => setNewFarmerForm((f) => ({ ...f, group_badge: e.target.value }))}
              placeholder="e.g. Rampur Farmers Co-op Member (10% group rate)"
              className="px-3 py-2 rounded border border-card-border text-body-md"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewFarmerOpen(false)}
              className="px-4 py-2 rounded border border-card-border font-label text-label-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCreateFarmer}
              className="px-4 py-2 rounded bg-brand-green text-on-brand-green font-label text-label-md hover:bg-action-green"
            >
              Register Farmer
            </button>
          </div>
        </div>
      </Modal>

      {/* Add/Edit Field Modal */}
      <Modal
        open={fieldModalOpen}
        title={editingField ? 'Edit Registered Field' : 'Add New Field'}
        subtitle="Uses Indore district conversion factor: 1 bigha = 0.6250 acre"
        onClose={() => setFieldModalOpen(false)}
      >
        <div className="flex flex-col gap-gutter-md">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Field Name</span>
            <input
              type="text"
              value={fieldForm.name}
              onChange={(e) => setFieldForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. South Well Plot"
              className="px-3 py-2 rounded border border-card-border text-body-md"
            />
          </label>
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Area (Bigha)</span>
              <input
                type="number"
                step="0.5"
                value={fieldForm.area_bigha}
                onChange={(e) => setFieldForm((f) => ({ ...f, area_bigha: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md tabular-nums"
              />
              <span className="font-body text-body-sm text-brand-green tabular-nums">
                = {bighaToAcres(Number(fieldForm.area_bigha || 0))} acres
              </span>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Primary Crops</span>
              <input
                type="text"
                value={fieldForm.crops}
                onChange={(e) => setFieldForm((f) => ({ ...f, crops: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Landmark</span>
            <input
              type="text"
              value={fieldForm.landmark}
              onChange={(e) => setFieldForm((f) => ({ ...f, landmark: e.target.value }))}
              placeholder="Near school, canal, or tube well"
              className="px-3 py-2 rounded border border-card-border text-body-md"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFieldModalOpen(false)}
              className="px-4 py-2 rounded border border-card-border font-label text-label-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveField}
              className="px-4 py-2 rounded bg-brand-green text-on-brand-green font-label text-label-md hover:bg-action-green"
            >
              Save Field
            </button>
          </div>
        </div>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={paymentModalOpen}
        title="Record Payment"
        subtitle={selected ? `${selected.name} • Outstanding: ${formatINR(selected.outstanding_paise)}` : ''}
        onClose={() => setPaymentModalOpen(false)}
      >
        <div className="flex flex-col gap-gutter-md">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Amount (₹)</span>
            <input
              type="number"
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              className="px-3 py-2 rounded border border-card-border text-body-md tabular-nums"
            />
          </label>
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Method</span>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="px-3 py-2 rounded border border-card-border text-body-md bg-white"
              >
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Reference / UTR</span>
              <input
                type="text"
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
                placeholder="Optional"
                className="px-3 py-2 rounded border border-card-border text-body-md tabular-nums"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPaymentModalOpen(false)}
              className="px-4 py-2 rounded border border-card-border font-label text-label-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleRecordPayment}
              className="px-4 py-2 rounded bg-brand-green text-on-brand-green font-label text-label-md hover:bg-action-green"
            >
              Post to Ledger
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
