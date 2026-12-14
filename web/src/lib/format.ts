export function displayValue(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : 'Not provided';
}

export function formatDate(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : 'Unknown date';
}

export function formatSnapshotDate(value: string | null | undefined): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    return 'Recent';
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed.slice(0, 10);
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export function joinNames(names: string[] | null | undefined): string {
  if (!names) {
    return '';
  }
  return names
    .map((name) => name.trim())
    .filter(Boolean)
    .join(', ');
}
