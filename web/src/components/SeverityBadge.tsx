import { displayValue } from '../lib/format';

export interface ClassificationDefinition {
  code: 'Class I' | 'Class II' | 'Class III';
  level: 1 | 2 | 3;
  shortRisk: string;
  description: string;
}

export const CLASSIFICATION_DEFINITIONS: readonly ClassificationDefinition[] = [
  {
    code: 'Class I',
    level: 1,
    shortRisk: 'High risk',
    description: 'Reasonable probability of serious adverse health consequences or death.',
  },
  {
    code: 'Class II',
    level: 2,
    shortRisk: 'Moderate risk',
    description: 'May cause temporary or medically reversible adverse health consequences.',
  },
  {
    code: 'Class III',
    level: 3,
    shortRisk: 'Low risk',
    description: 'Not likely to cause adverse health consequences.',
  },
];

export function getClassificationDefinition(
  classification: string | null | undefined,
): ClassificationDefinition | null {
  const normalized = classification?.trim().toLowerCase();
  if (normalized === 'class i') {
    return CLASSIFICATION_DEFINITIONS[0]!;
  }
  if (normalized === 'class ii') {
    return CLASSIFICATION_DEFINITIONS[1]!;
  }
  if (normalized === 'class iii') {
    return CLASSIFICATION_DEFINITIONS[2]!;
  }
  return null;
}

function SeverityIcon({ level }: { level: 1 | 2 | 3 | null }) {
  if (level === 1) {
    // Distinct triangle alert icon for Class I
    return (
      <svg
        className="badge-icon"
        viewBox="0 0 16 16"
        width="13"
        height="13"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M7.13 2.5a1 1 0 0 1 1.74 0l5.6 9.75A1 1 0 0 1 13.6 13.75H2.4a1 1 0 0 1-.87-1.5l5.6-9.75Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M8 6v3.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="8" cy="11.4" r="0.9" fill="currentColor" />
      </svg>
    );
  }
  if (level === 2) {
    // Distinct diamond caution icon for Class II
    return (
      <svg
        className="badge-icon"
        viewBox="0 0 16 16"
        width="13"
        height="13"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M8 1.6 14.4 8 8 14.4 1.6 8 8 1.6Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M8 5.2v3.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="8" cy="10.9" r="0.9" fill="currentColor" />
      </svg>
    );
  }
  if (level === 3) {
    // Distinct info circle icon for Class III
    return (
      <svg
        className="badge-icon"
        viewBox="0 0 16 16"
        width="13"
        height="13"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="8" cy="5.1" r="0.9" fill="currentColor" />
        <path d="M8 7.5v3.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg
      className="badge-icon"
      viewBox="0 0 16 16"
      width="12"
      height="12"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="8" cy="8" r="3.5" fill="currentColor" />
    </svg>
  );
}

export interface SeverityBadgeProps {
  classification: string | null | undefined;
  showShortRisk?: boolean;
}

export function SeverityBadge({ classification, showShortRisk = false }: SeverityBadgeProps) {
  const def = getClassificationDefinition(classification);
  const label = displayValue(classification);
  const className = def ? `badge badge-class-${def.level}` : 'badge badge-muted';
  const ariaLabel = def ? `${def.code}: ${def.shortRisk}. ${def.description}` : label;

  return (
    <span className={className} aria-label={ariaLabel} title={def?.description}>
      <SeverityIcon level={def?.level ?? null} />
      <span>{label}</span>
      {showShortRisk && def && <span className="badge-risk-note">({def.shortRisk})</span>}
    </span>
  );
}

export interface StatusBadgeProps {
  status: string | null | undefined;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const label = displayValue(status);
  const normalized = status?.trim().toLowerCase();
  let modifier = 'badge-status-other';
  if (normalized === 'ongoing') {
    modifier = 'badge-status-ongoing';
  } else if (normalized === 'completed') {
    modifier = 'badge-status-completed';
  } else if (normalized === 'terminated') {
    modifier = 'badge-status-terminated';
  }

  return (
    <span className={`badge ${modifier}`}>
      <span className="status-dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
