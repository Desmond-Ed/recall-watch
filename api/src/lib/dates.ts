const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const FDA_DATE_PATTERN = /^(\d{4})(\d{2})(\d{2})$/;

function isRealCalendarDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    return false;
  }
  return isRealCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

export function isValidFdaDate(value: string): boolean {
  const match = FDA_DATE_PATTERN.exec(value);
  if (!match) {
    return false;
  }
  return isRealCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

export function fdaDateToIso(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!isValidFdaDate(trimmed)) {
    return null;
  }
  return `${trimmed.slice(0, 4)}-${trimmed.slice(4, 6)}-${trimmed.slice(6, 8)}`;
}

export function isoDateToFdaDate(value: string): string | null {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match || !isRealCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]))) {
    return null;
  }
  return `${match[1]}${match[2]}${match[3]}`;
}

export function formatFdaDate(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}
