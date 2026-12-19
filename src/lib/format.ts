import type {
  BookingState,
  InboundSource,
  JobState,
  QueueOverrideReason,
  ServiceCode,
  ServiceStatus,
  TicketState,
  ToolStatus,
} from '../api/types';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const inrPreciseFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Format integer paise to INR string, e.g. 1270000 -> "₹12,700" */
export function formatINR(paise: number, showDecimals = false): string {
  const rupees = paise / 100;
  if (showDecimals || (paise % 100 !== 0 && Math.abs(paise) < 10000000)) {
    return inrPreciseFormatter.format(rupees);
  }
  return inrFormatter.format(rupees);
}

/** Compact Indian notation: ₹1.84L, ₹24.5k */
export function formatCompactINR(paise: number): string {
  const r = paise / 100;
  const sign = r < 0 ? '-' : '';
  const abs = Math.abs(r);
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  return inrFormatter.format(r);
}

export function formatISTTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

export function formatISTDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatISTShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
  }).format(d);
}

export function formatISTDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return `${formatISTShortDate(iso)}, ${formatISTTime(iso)} IST`;
}

export function formatRelativeAge(seconds: number): string {
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

export function formatAcres(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'string' ? parseFloat(value) : value;
  if (Number.isNaN(n)) return String(value);
  return `${Number(n.toFixed(2))} ac`;
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const SERVICE_LABELS: Record<ServiceCode, { en: string; hi: string; short: string }> = {
  rotavator: { en: 'Tractor + Rotavator', hi: 'ट्रैक्टर + रोटावेटर', short: 'Rotavator' },
  seed_drill: { en: 'Seed Drill', hi: 'सीड ड्रिल (बुवाई)', short: 'Seed Drill' },
  combine: { en: 'Combine Harvester', hi: 'कंबाइन हार्वेस्टर', short: 'Combine' },
  straw_reaper: { en: 'Straw Reaper', hi: 'स्ट्रॉ रीपर (भूसा)', short: 'Straw Reaper' },
  small_tool: { en: 'Small Tool Rental', hi: 'छोटे कृषि उपकरण', short: 'Small Tool' },
};

export const SOURCE_LABELS: Record<InboundSource, string> = {
  whatsapp_voice: 'WhatsApp Voice',
  whatsapp_text: 'WhatsApp Text',
  missed_call: 'Missed Call',
  voice_call: 'Voice Call',
  walk_in: 'Walk-in',
  phone_entry: 'Phone Entry',
};

export const BOOKING_STATE_LABELS: Record<BookingState, { label: string; tone: 'emerald' | 'blue' | 'amber' | 'red' | 'slate' }> = {
  waitlisted: { label: 'Waitlisted', tone: 'amber' },
  confirmed: { label: 'Confirmed', tone: 'emerald' },
  dispatched: { label: 'Dispatched', tone: 'blue' },
  in_progress: { label: 'In Progress', tone: 'blue' },
  completed: { label: 'Completed', tone: 'emerald' },
  verified: { label: 'Verified', tone: 'emerald' },
  invoiced: { label: 'Invoiced', tone: 'slate' },
  closed: { label: 'Closed', tone: 'slate' },
  rescheduled: { label: 'Rescheduled', tone: 'amber' },
  cancelled: { label: 'Cancelled', tone: 'slate' },
  interrupted: { label: 'Interrupted', tone: 'red' },
  disputed: { label: 'Disputed', tone: 'red' },
};

export const JOB_STATE_LABELS: Record<JobState, string> = {
  assigned: 'Scheduled',
  travelling: 'En Route',
  arrived: 'Arrived',
  working: 'In Progress',
  work_ended: 'Awaiting Sign-off',
  verified: 'Verified',
  disputed: 'Disputed',
  interrupted: 'Interrupted',
  cancelled: 'Cancelled',
};

export const OVERRIDE_REASON_LABELS: Record<QueueOverrideReason, string> = {
  medical_urgency: 'Medical urgency',
  crop_loss_risk: 'Crop loss / rot risk',
  pre_agreed_group_slot: 'Pre-agreed group slot',
  staff_error: 'Staff entry error',
};

export const TOOL_STATUS_LABELS: Record<ToolStatus, { label: string; tone: 'emerald' | 'blue' | 'red' | 'amber' }> = {
  available: { label: 'Available', tone: 'emerald' },
  out: { label: 'Checked Out', tone: 'blue' },
  overdue: { label: 'Overdue', tone: 'red' },
  damaged: { label: 'Damaged', tone: 'amber' },
};

export const SERVICE_STATUS_LABELS: Record<ServiceStatus, { label: string; tone: 'emerald' | 'amber' | 'red' }> = {
  ok: { label: 'Healthy', tone: 'emerald' },
  due_soon: { label: 'Due Soon', tone: 'amber' },
  overdue: { label: 'Service Overdue', tone: 'red' },
};

export const TICKET_STATE_LABELS: Record<TicketState, string> = {
  open: 'Open',
  in_progress: 'In Repair',
  waiting_parts: 'Waiting Parts',
  resolved: 'Resolved',
  released: 'Released',
};
