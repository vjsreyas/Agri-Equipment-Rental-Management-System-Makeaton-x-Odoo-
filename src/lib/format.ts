// Money, area, and IST time formatting utilities matching OpenAPI conventions

export function formatINR(paise: number, showSign = false): string {
  const isNeg = paise < 0;
  const absRupees = Math.round(Math.abs(paise) / 100);
  const formatted = absRupees.toLocaleString('en-IN');
  if (isNeg) return `-₹${formatted}`;
  if (showSign && paise > 0) return `+₹${formatted}`;
  return `₹${formatted}`;
}

export function paiseToRupees(paise: number): number {
  return Math.round(paise / 100);
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export const INDORE_BIGHA_TO_ACRE = 0.625;

export function bighaToAcres(bigha: number): string {
  return (bigha * INDORE_BIGHA_TO_ACRE).toFixed(1);
}

export function acresToBigha(acres: number): string {
  return (acres / INDORE_BIGHA_TO_ACRE).toFixed(1);
}

export function formatISTTime(date: Date = new Date()): string {
  return date.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).toUpperCase();
}

export function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export const SERVICE_LABELS: Record<string, string> = {
  seed_drill: 'Seed Drill',
  rotavator: 'Rotavator',
  combine: 'Harvester',
  straw_reaper: 'Straw Reaper',
  small_tool: 'Small Tool',
};

export const OVERRIDE_REASON_LABELS: Record<string, string> = {
  medical_urgency: 'Medical urgency',
  crop_loss_risk: 'Crop loss risk',
  pre_agreed_group_slot: 'Pre-agreed group slot',
  staff_error: 'Staff error correction',
};
