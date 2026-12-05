export function displayValue(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : 'Not provided';
}

export function formatDate(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : 'Unknown date';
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
