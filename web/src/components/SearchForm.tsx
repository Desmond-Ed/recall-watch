import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { RecallListQuery } from '../api/RecallDataSource';

const CLASSIFICATIONS = ['Class I', 'Class II', 'Class III'];
const STATUSES = ['Ongoing', 'Completed', 'Terminated'];

export interface SearchFormProps {
  disabled?: boolean;
  onSearch: (query: RecallListQuery) => void;
}

export function SearchForm({ disabled = false, onSearch }: SearchFormProps) {
  const [drug, setDrug] = useState('');
  const [classification, setClassification] = useState('');
  const [status, setStatus] = useState('');
  const [since, setSince] = useState('');

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query: RecallListQuery = { pageSize: 20 };
    if (drug.trim()) {
      query.drug = drug.trim();
    }
    if (classification) {
      query.classification = classification;
    }
    if (status) {
      query.status = status;
    }
    if (since) {
      query.since = since;
    }
    onSearch(query);
  }

  function handleTextChange(setter: (value: string) => void) {
    return (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      setter(event.target.value);
    };
  }

  return (
    <form className="search-form" onSubmit={handleSubmit} aria-label="Recall search">
      <label className="field field-grow">
        <span>Drug name</span>
        <input
          type="text"
          value={drug}
          onChange={handleTextChange(setDrug)}
          placeholder="e.g. semaglutide"
          maxLength={200}
        />
      </label>
      <label className="field">
        <span>Classification</span>
        <select value={classification} onChange={handleTextChange(setClassification)}>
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
        <select value={status} onChange={handleTextChange(setStatus)}>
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
        <input type="date" value={since} onChange={handleTextChange(setSince)} />
      </label>
      <button type="submit" className="button-primary" disabled={disabled}>
        Search
      </button>
    </form>
  );
}
