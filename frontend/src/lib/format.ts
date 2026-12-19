import { useMemo } from 'react';
import { useI18n } from '../i18n';

let TZ = 'Asia/Kolkata';
export function setDisplayTimezone(tz: string | null | undefined) { if (tz) TZ = tz; }
export function displayTimezone() { return TZ; }

export function localDate(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function tzOffsetMinutes(at: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at);
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'));
  return Math.round((asUtc - at.getTime()) / 60000);
}

export function localToInstant(date: string, time = '00:00'): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  return new Date(guess.getTime() - tzOffsetMinutes(guess) * 60000);
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return x.toISOString().slice(0, 10);
}

export function useFmt() {
  const { locale, t } = useI18n();
  return useMemo(() => {
    const inr0 = new Intl.NumberFormat(locale, { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
    const inr2 = new Intl.NumberFormat(locale, { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
    const time = new Intl.DateTimeFormat(locale, { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
    const date = new Intl.DateTimeFormat(locale, { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric' });
    const short = new Intl.DateTimeFormat(locale, { timeZone: TZ, day: '2-digit', month: 'short' });
    const weekday = new Intl.DateTimeFormat(locale, { timeZone: TZ, weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' });
    const valid = (s?: string | null) => !!s && !Number.isNaN(new Date(s).getTime());
    const dash = '—';
    return {
      money: (p: number | null | undefined) => (p == null ? dash : p % 100 === 0 ? inr0.format(p / 100) : inr2.format(p / 100)),
      num: (v: number | string | null | undefined) => (v == null || v === '' ? dash : num.format(Number(v))),
      acres: (v: number | string | null | undefined) => (v == null || v === '' ? dash : t('common.acres', { v: num.format(Number(v)) })),
      time: (s?: string | null) => (valid(s) ? time.format(new Date(s!)) : dash),
      date: (s?: string | null) => (valid(s) ? date.format(new Date(s!.length === 10 ? `${s}T12:00:00Z` : s!)) : dash),
      short: (s?: string | null) => (valid(s) ? short.format(new Date(s!.length === 10 ? `${s}T12:00:00Z` : s!)) : dash),
      dayTitle: (s: string) => weekday.format(new Date(`${s}T12:00:00Z`)),
      dateTime: (s?: string | null) => (valid(s) ? `${short.format(new Date(s!))}, ${time.format(new Date(s!))}` : dash),
      pct: (v: number | null | undefined) => (v == null ? dash : `${num.format(Math.round(v * 100))}%`),
      age: (sec: number | null | undefined) => {
        if (sec == null) return dash;
        if (sec < 3600) return t('common.ago', { v: t('common.min', { v: Math.max(1, Math.floor(sec / 60)) }) });
        if (sec < 86400) return t('common.ago', { v: t('common.hours', { v: Math.floor(sec / 3600) }) });
        return short.format(new Date(Date.now() - sec * 1000));
      },
      ageSince: (iso?: string | null) => (valid(iso) ? Math.max(0, Math.floor((Date.now() - new Date(iso!).getTime()) / 1000)) : null),
    };
  }, [locale, t]);
}
