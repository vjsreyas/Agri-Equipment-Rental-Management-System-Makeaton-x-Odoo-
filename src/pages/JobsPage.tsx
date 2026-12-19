import { useState, useEffect } from 'react';
import { api } from '../lib/api.ts';
import { TopHeader } from '../components/TopHeader.tsx';
import { Modal } from '../components/Modal.tsx';
import type { AuthUser, JobRecord, JobState, ServiceType, UserRole } from '../types/api.ts';

interface JobsPageProps {
  user: AuthUser;
  onSwitchRole: (role: UserRole) => void;
  onToggleSidebar: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning' | 'danger') => void;
}

export function JobsPage({
  user,
  onSwitchRole,
  onToggleSidebar,
  onToast,
}: JobsPageProps) {
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [villages, setVillages] = useState<string[]>([]);
  const [operators, setOperators] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('All Services');
  const [villageFilter, setVillageFilter] = useState('All Villages');
  const [operatorFilter, setOperatorFilter] = useState('All Operators');

  const [selectedJob, setSelectedJob] = useState<JobRecord | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newJob, setNewJob] = useState({
    farmer_name: '',
    village: 'Rampur',
    service: 'seed_drill' as ServiceType,
    area_acres: '5.0',
    resource_label: 'Tractor T-03 + SD-02',
    operator_label: 'Suresh Yadav (OP-04)',
    estimated_rupees: '4500',
  });

  const loadJobs = async () => {
    try {
      const res = await api.getJobs({
        service: serviceFilter,
        village: villageFilter,
        operator: operatorFilter,
        q: search,
      });
      setJobs(res.items);
      setVillages(res.villages);
      setOperators(res.operators);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load jobs.', 'danger');
    }
  };

  useEffect(() => {
    loadJobs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceFilter, villageFilter, operatorFilter, search]);

  const confirmed = jobs.filter((j) => j.state === 'confirmed');
  const dispatched = jobs.filter((j) => j.state === 'dispatched');
  const inProgress = jobs.filter((j) => j.state === 'in_progress');
  const verified = jobs.filter((j) => j.state === 'verified' || j.state === 'completed');
  const interrupted = jobs.filter((j) => j.state === 'interrupted' || j.state === 'disputed');

  const handleTransition = async (job: JobRecord, to: JobState) => {
    try {
      await api.transitionJob(job.id, to);
      setSelectedJob(null);
      await loadJobs();
      onToast(`${job.ref} moved to ${to.replace('_', ' ')}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Transition failed.', 'danger');
    }
  };

  const handleCreateJob = async () => {
    if (!newJob.farmer_name.trim()) {
      onToast('Farmer name is required.', 'warning');
      return;
    }
    try {
      const created = await api.createJob({
        farmer_name: newJob.farmer_name,
        village: newJob.village,
        service: newJob.service,
        area_acres: newJob.area_acres,
        resource_label: newJob.resource_label,
        operator_label: newJob.operator_label,
        estimated_paise: Math.round(Number(newJob.estimated_rupees || 0) * 100),
      });
      setCreateOpen(false);
      setNewJob((n) => ({ ...n, farmer_name: '' }));
      await loadJobs();
      onToast(`Created manual job ${created.ref}.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create job.', 'danger');
    }
  };

  const badgeCls = (tone?: JobRecord['badge_tone']) => {
    if (tone === 'success') return 'bg-success-container text-on-success-container';
    if (tone === 'info') return 'bg-light-surface-container-lowest text-on-info-container tabular-nums';
    if (tone === 'danger') return 'bg-light-surface-container-lowest text-danger';
    return 'bg-light-surface-container text-light-on-surface';
  };

  const cardSurfaceCls = (state: JobState) => {
    if (state === 'in_progress') return 'bg-info-container border-2 border-info';
    if (state === 'verified' || state === 'completed')
      return 'bg-light-surface-container-lowest border border-card-border border-l-4 border-l-action-green';
    if (state === 'interrupted' || state === 'disputed')
      return 'bg-danger-container border border-danger';
    return 'bg-light-surface-container-lowest border border-card-border';
  };

  const columns: { title: string; list: JobRecord[] }[] = [
    { title: `CONFIRMED / SCHEDULED (${confirmed.length})`, list: confirmed },
    { title: `DISPATCHED / EN ROUTE (${dispatched.length})`, list: dispatched },
    { title: `IN PROGRESS (${inProgress.length})`, list: inProgress },
    { title: `VERIFIED / COMPLETED (${verified.length})`, list: verified },
    { title: `INTERRUPTED / DISPUTED (${interrupted.length})`, list: interrupted },
  ];

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-light-surface-container-low">
      <TopHeader
        title="Jobs — Live Operations"
        searchPlaceholder="Search job, farmer, vehicle..."
        searchValue={search}
        onSearchChange={setSearch}
        searchWidthClass="w-56"
        user={user}
        onSwitchRole={onSwitchRole}
        onToggleSidebar={onToggleSidebar}
      />

      <main className="p-page-margin flex flex-col gap-gutter-lg">
        {/* Title & Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-sm">
            <h1 className="font-headline text-headline-md text-light-on-surface">
              Job Execution &amp; Tracking • Live Operations
            </h1>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <span className="px-gutter-md py-1 rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md">
                Today, 19 Dec 2026
              </span>
              <select
                value={serviceFilter}
                onChange={(e) => setServiceFilter(e.target.value)}
                aria-label="Filter by service"
                className="px-gutter-md py-1 rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md"
              >
                <option value="All Services">Service: All Services</option>
                <option value="seed_drill">Seed Drill</option>
                <option value="rotavator">Rotavator</option>
                <option value="combine">Harvester</option>
              </select>
              <select
                value={villageFilter}
                onChange={(e) => setVillageFilter(e.target.value)}
                aria-label="Filter by village"
                className="px-gutter-md py-1 rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md"
              >
                <option value="All Villages">Village: All Villages</option>
                {villages.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                value={operatorFilter}
                onChange={(e) => setOperatorFilter(e.target.value)}
                aria-label="Filter by operator"
                className="px-gutter-md py-1 rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md"
              >
                <option value="All Operators">Operator: All Operators</option>
                {operators.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex items-center gap-gutter-sm shrink-0">
            <button
              type="button"
              onClick={async () => {
                await api.downloadCsv('jobs');
                onToast('Exported job log CSV.', 'success');
              }}
              className="px-gutter-md py-gutter-sm rounded border border-card-border bg-light-surface-container-lowest font-label text-label-md hover:bg-light-surface-container"
            >
              Export Job Log
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="px-gutter-md py-gutter-sm rounded bg-brand-green text-on-brand-green font-label text-label-md hover:bg-action-green"
            >
              + Create Manual Job
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg shadow-sm">
            <div className="font-label text-label-md text-light-on-surface-variant">
              Dispatched / En Route
            </div>
            <div className="font-headline text-headline-lg text-light-on-surface tabular-nums my-1">
              {dispatched.length}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant">
              T-01 &amp; T-05 en route to fields
            </div>
          </article>
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg shadow-sm">
            <div className="font-label text-label-md text-light-on-surface-variant">
              Active Working
            </div>
            <div className="font-headline text-headline-lg text-light-on-surface tabular-nums my-1">
              {inProgress.length}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant">
              JB-1042 • Ramu Kumar • Rampur
            </div>
          </article>
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg shadow-sm">
            <div className="font-label text-label-md text-light-on-surface-variant">
              Completed &amp; Verified
            </div>
            <div className="font-headline text-headline-lg text-light-on-surface tabular-nums my-1">
              {verified.length}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant">
              OTP confirmed • Invoices generated
            </div>
          </article>
          <article className="bg-light-surface-container-lowest border border-card-border rounded-lg p-gutter-lg shadow-sm">
            <div className="font-label text-label-md text-danger">Interrupted / Alerts</div>
            <div className="font-headline text-headline-lg text-danger tabular-nums my-1">
              {interrupted.length}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant">
              CH-01: Machine breakdown mid-field
            </div>
          </article>
        </section>

        {/* 5-Column Kanban Board */}
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-gutter-lg items-start">
          {columns.map((col) => (
            <div key={col.title} className="flex flex-col gap-gutter-md">
              <h2 className="font-label text-label-md text-light-on-surface-variant uppercase tracking-wide">
                {col.title}
              </h2>
              {col.list.map((job) => (
                <article
                  key={job.id}
                  onClick={() => setSelectedJob(job)}
                  className={`${cardSurfaceCls(job.state)} rounded-lg p-gutter-md shadow-sm flex flex-col gap-1 cursor-pointer hover:opacity-95 transition-opacity`}
                >
                  <div className="font-title text-title-md text-light-on-surface">
                    {job.ref} • {job.farmer_name}
                  </div>
                  <div className="font-body text-body-sm text-light-on-surface-variant">
                    {job.field_label}
                  </div>
                  <div className="font-body text-body-sm text-light-on-surface">
                    {job.service_label} • {job.area_label}
                  </div>
                  {job.state !== 'verified' && job.state !== 'interrupted' ? (
                    <div className="font-body text-body-sm text-light-on-surface">
                      {job.state === 'confirmed' || job.state === 'in_progress'
                        ? `Resource: ${job.resource_label}`
                        : job.resource_label}
                    </div>
                  ) : null}
                  {job.meter_line && job.state === 'verified' ? (
                    <div className="font-body text-body-sm text-light-on-surface tabular-nums">
                      {job.meter_line}
                    </div>
                  ) : null}
                  <div className="font-body text-body-sm text-light-on-surface">
                    Operator: {job.operator_label}
                  </div>
                  {job.state === 'interrupted' ? (
                    <span className="self-start my-1 px-gutter-sm py-0.5 rounded bg-light-surface-container-lowest text-danger font-label text-label-sm tabular-nums">
                      {job.time_line}
                    </span>
                  ) : (
                    <div className="font-body text-body-sm text-light-on-surface tabular-nums">
                      {job.time_line}
                    </div>
                  )}
                  {job.meter_line && job.state === 'in_progress' ? (
                    <div className="font-body text-body-sm text-light-on-surface tabular-nums">
                      {job.meter_line}
                    </div>
                  ) : null}
                  {job.extra_line ? (
                    <div className="font-body text-body-sm text-light-on-surface">
                      {job.extra_line}
                    </div>
                  ) : null}
                  {job.progress_line ? (
                    <div className="font-body text-body-sm text-light-on-surface">
                      {job.progress_line}
                    </div>
                  ) : null}
                  {job.badge_label ? (
                    <span
                      className={`self-start mt-1 px-gutter-sm py-0.5 rounded font-label text-label-sm ${badgeCls(job.badge_tone)}`}
                    >
                      {job.badge_label}
                    </span>
                  ) : null}
                </article>
              ))}
            </div>
          ))}
        </section>
      </main>

      {/* Job Transition Modal */}
      <Modal
        open={Boolean(selectedJob)}
        title={selectedJob ? `${selectedJob.ref} • ${selectedJob.farmer_name}` : ''}
        subtitle={selectedJob ? `${selectedJob.service_label} • ${selectedJob.village}` : ''}
        onClose={() => setSelectedJob(null)}
      >
        {selectedJob ? (
          <div className="flex flex-col gap-gutter-md">
            <div className="bg-light-surface-container-low border border-card-border rounded-lg p-gutter-md text-body-sm flex flex-col gap-1">
              <div><strong>Machine:</strong> {selectedJob.resource_label}</div>
              <div><strong>Operator:</strong> {selectedJob.operator_label}</div>
              <div><strong>Area:</strong> {selectedJob.area_label}</div>
              <div><strong>Status:</strong> <span className="capitalize">{selectedJob.state.replace('_', ' ')}</span></div>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedJob.state === 'confirmed' ? (
                <button
                  type="button"
                  onClick={() => handleTransition(selectedJob, 'dispatched')}
                  className="px-4 py-2 rounded bg-brand-green text-on-brand-green font-label text-label-md"
                >
                  Dispatch Now
                </button>
              ) : null}
              {selectedJob.state === 'dispatched' ? (
                <button
                  type="button"
                  onClick={() => handleTransition(selectedJob, 'in_progress')}
                  className="px-4 py-2 rounded bg-info text-white font-label text-label-md"
                >
                  Start Field Work
                </button>
              ) : null}
              {selectedJob.state === 'in_progress' || selectedJob.state === 'interrupted' ? (
                <button
                  type="button"
                  onClick={() => handleTransition(selectedJob, 'verified')}
                  className="px-4 py-2 rounded bg-action-green text-white font-label text-label-md"
                >
                  Verify Complete (OTP)
                </button>
              ) : null}
              {selectedJob.state !== 'interrupted' && selectedJob.state !== 'verified' ? (
                <button
                  type="button"
                  onClick={() => handleTransition(selectedJob, 'interrupted')}
                  className="px-4 py-2 rounded border border-danger text-danger font-label text-label-md"
                >
                  Flag Breakdown
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Create Manual Job Modal */}
      <Modal
        open={createOpen}
        title="Create Manual Job"
        subtitle="Adds a confirmed job card directly to live operations"
        onClose={() => setCreateOpen(false)}
      >
        <div className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Farmer Name</span>
              <input
                type="text"
                value={newJob.farmer_name}
                onChange={(e) => setNewJob((n) => ({ ...n, farmer_name: e.target.value }))}
                placeholder="e.g. Mahesh Verma"
                className="px-3 py-2 rounded border border-card-border text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Village</span>
              <input
                type="text"
                value={newJob.village}
                onChange={(e) => setNewJob((n) => ({ ...n, village: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Service</span>
              <select
                value={newJob.service}
                onChange={(e) => setNewJob((n) => ({ ...n, service: e.target.value as ServiceType }))}
                className="px-3 py-2 rounded border border-card-border text-body-md bg-white"
              >
                <option value="seed_drill">Seed Drill</option>
                <option value="rotavator">Rotavator</option>
                <option value="combine">Combine Harvester</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Area (Acres)</span>
              <input
                type="number"
                step="0.5"
                value={newJob.area_acres}
                onChange={(e) => setNewJob((n) => ({ ...n, area_acres: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md tabular-nums"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Machine</span>
              <input
                type="text"
                value={newJob.resource_label}
                onChange={(e) => setNewJob((n) => ({ ...n, resource_label: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Est. Bill (₹)</span>
              <input
                type="number"
                value={newJob.estimated_rupees}
                onChange={(e) => setNewJob((n) => ({ ...n, estimated_rupees: e.target.value }))}
                className="px-3 py-2 rounded border border-card-border text-body-md tabular-nums"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded border border-card-border font-label text-label-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCreateJob}
              className="px-4 py-2 rounded bg-brand-green text-on-brand-green font-label text-label-md hover:bg-action-green"
            >
              Create Job
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
