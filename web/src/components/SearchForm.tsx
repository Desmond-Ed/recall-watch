import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { RecallListQuery } from '../api/RecallDataSource';

const CLASSIFICATIONS = ['Class I', 'Class II', 'Class III'];
const STATUSES = ['Ongoing', 'Completed', 'Terminated'];

export interface SearchFilters {
  drug: string;
  classification: string;
  status: string;
  since: string;
}

export const EMPTY_SEARCH_FILTERS: SearchFilters = {
  drug: '',
  classification: '',
  status: '',
  since: '',
};

export interface SampleSearch {
  label: string;
  filters: SearchFilters;
}

export const SAMPLE_SEARCHES: readonly SampleSearch[] = [
  { label: 'semaglutide', filters: { ...EMPTY_SEARCH_FILTERS, drug: 'semaglutide' } },
  { label: 'metformin', filters: { ...EMPTY_SEARCH_FILTERS, drug: 'metformin' } },
  { label: 'ibuprofen', filters: { ...EMPTY_SEARCH_FILTERS, drug: 'ibuprofen' } },
  {
    label: 'Class I: Ongoing',
    filters: { ...EMPTY_SEARCH_FILTERS, classification: 'Class I', status: 'Ongoing' },
  },
];

export function filtersToQuery(filters: SearchFilters): RecallListQuery {
  const query: RecallListQuery = { pageSize: 20 };
  if (filters.drug.trim()) {
    query.drug = filters.drug.trim();
  }
  if (filters.classification) {
    query.classification = filters.classification;
  }
  if (filters.status) {
    query.status = filters.status;
  }
  if (filters.since) {
    query.since = filters.since;
  }
  return query;
}

export interface SearchFormProps {
  disabled?: boolean;
  filters?: SearchFilters;
  onFiltersChange?: (filters: SearchFilters) => void;
  onSearch: (query: RecallListQuery) => void;
  onQuickSearch?: (filters: SearchFilters) => void;
  onReset?: () => void;
}

export function SearchForm({
  disabled = false,
  filters: controlledFilters,
  onFiltersChange,
  onSearch,
  onQuickSearch,
  onReset,
}: SearchFormProps) {
  const [internalFilters, setInternalFilters] = useState<SearchFilters>(EMPTY_SEARCH_FILTERS);
  const filters = controlledFilters ?? internalFilters;

  function updateField(field: keyof SearchFilters, value: string) {
    const next = { ...filters, [field]: value };
    if (onFiltersChange) {
      onFiltersChange(next);
    } else {
      setInternalFilters(next);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearch(filtersToQuery(filters));
  }

  function handleReset() {
    if (onFiltersChange) {
      onFiltersChange(EMPTY_SEARCH_FILTERS);
    } else {
      setInternalFilters(EMPTY_SEARCH_FILTERS);
    }
    onReset?.();
  }

  function handleFieldChange(field: keyof SearchFilters) {
    return (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      updateField(field, event.target.value);
    };
  }

  const hasFilters = Boolean(
    filters.drug || filters.classification || filters.status || filters.since,
  );

  return (
    <form className="search-form" onSubmit={handleSubmit} aria-label="Recall search">
      <div className="search-form-grid">
        <label className="field field-drug">
          <span>Drug name</span>
          <input
            type="search"
            value={filters.drug}
            onChange={handleFieldChange('drug')}
            placeholder="Search drug name, firm, active ingredient (e.g. semaglutide)..."
            maxLength={200}
            autoComplete="off"
          />
        </label>
        <label className="field">
          <span>Classification</span>
          <select value={filters.classification} onChange={handleFieldChange('classification')}>
            <option value="">Any</option>
            {CLASSIFICATIONS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Status</span>
          <select value={filters.status} onChange={handleFieldChange('status')}>
            <option value="">Any</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Reported on or after</span>
          <input type="date" value={filters.since} onChange={handleFieldChange('since')} />
        </label>
        <div className="search-actions">
          <button type="submit" className="button-primary" disabled={disabled}>
            Search
          </button>
          <button type="button" onClick={handleReset} disabled={disabled || !hasFilters}>
            Reset
          </button>
        </div>
      </div>
      {onQuickSearch && (
        <div className="quick-searches" aria-label="Sample searches">
          <span className="quick-searches-label">Quick filters:</span>
          <div className="quick-searches-list">
            {SAMPLE_SEARCHES.map((sample) => (
              <button
                key={sample.label}
                type="button"
                className="chip-button"
                disabled={disabled}
                onClick={() => onQuickSearch(sample.filters)}
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}
