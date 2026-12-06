export type View =
  { name: 'search' } | { name: 'detail'; recallNumber: string } | { name: 'summary'; drug: string };

function decodeSegment(segment: string): string | null {
  try {
    const decoded = decodeURIComponent(segment).trim();
    return decoded ? decoded : null;
  } catch {
    return null;
  }
}

export function parseHash(hash: string): View {
  const normalized = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!normalized || normalized === '/') {
    return { name: 'search' };
  }
  if (normalized.startsWith('/recalls/')) {
    const recallNumber = decodeSegment(normalized.slice('/recalls/'.length));
    return recallNumber ? { name: 'detail', recallNumber } : { name: 'search' };
  }
  if (normalized.startsWith('/drugs/')) {
    const drug = decodeSegment(normalized.slice('/drugs/'.length));
    return drug ? { name: 'summary', drug } : { name: 'search' };
  }
  return { name: 'search' };
}

export function viewToHash(view: View): string {
  if (view.name === 'detail') {
    return `#/recalls/${encodeURIComponent(view.recallNumber)}`;
  }
  if (view.name === 'summary') {
    return `#/drugs/${encodeURIComponent(view.drug)}`;
  }
  return '#/';
}
