import { useEffect, useRef, useState } from 'react';
import type { RecallDataSource } from '../api/RecallDataSource';
import type { RecallDetail } from '../api/types';
import { displayValue, formatDate, joinNames } from '../lib/format';
import { SeverityBadge, StatusBadge, getClassificationDefinition } from './SeverityBadge';

export interface RecallDetailViewProps {
  dataSource: RecallDataSource;
  recallNumber: string;
  backLabel?: string;
  onBack: () => void;
}

function isAbortError(cause: unknown): boolean {
  return cause instanceof Error && cause.name === 'AbortError';
}

export function RecallDetailView({
  dataSource,
  recallNumber,
  backLabel = 'Back to search',
  onBack,
}: RecallDetailViewProps) {
  const [detail, setDetail] = useState<RecallDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, [recallNumber]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setLoading(true);
    setError(null);
    dataSource
      .getRecall(recallNumber, { signal: controller.signal })
      .then((next) => {
        if (cancelled) {
          return;
        }
        setDetail(next);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (cancelled || isAbortError(cause)) {
          return;
        }
        setError(cause instanceof Error ? cause.message : 'Something went wrong.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [dataSource, recallNumber, attempt]);

  const severityDef = detail ? getClassificationDefinition(detail.classification) : null;

  return (
    <section aria-label="Recall detail" className="detail-view">
      <div className="view-actions">
        <button type="button" onClick={onBack}>
          {backLabel}
        </button>
      </div>

      <div className="detail-header-card">
        <div className="detail-header-top">
          <h2 ref={headingRef} tabIndex={-1}>
            Recall {recallNumber}
          </h2>
          {detail && !loading && !error && (
            <div className="badge-group">
              <SeverityBadge classification={detail.classification} showShortRisk />
              <StatusBadge status={detail.status} />
            </div>
          )}
        </div>
        {detail && !loading && !error && severityDef && (
          <p className="detail-severity-note">{severityDef.description}</p>
        )}
      </div>

      {loading && (
        <div className="loading-section" aria-busy="true">
          <p className="hint" role="status">
            Loading recall...
          </p>
          <div className="skeleton-card" aria-hidden="true">
            <span className="skeleton-line skeleton-w-50" />
            <span className="skeleton-line skeleton-w-90" />
            <span className="skeleton-line skeleton-w-70" />
          </div>
        </div>
      )}

      {error && (
        <div className="state-box state-error" role="alert">
          <p>Could not load this recall. {error}</p>
          <button type="button" onClick={() => setAttempt((current) => current + 1)}>
            Retry
          </button>
        </div>
      )}

      {detail && !loading && !error && (
        <div className="detail-sections">
          <div className="detail-section-card">
            <h3>Reason and product overview</h3>
            <dl className="detail-list">
              <div className="detail-wide">
                <dt>Reason for recall</dt>
                <dd className="detail-callout">{displayValue(detail.reasonForRecall)}</dd>
              </div>
              <div className="detail-wide">
                <dt>Product description</dt>
                <dd>{displayValue(detail.productDescription)}</dd>
              </div>
              <div>
                <dt>Product type</dt>
                <dd>{displayValue(detail.productType)}</dd>
              </div>
              <div>
                <dt>Voluntary or mandated</dt>
                <dd>{displayValue(detail.voluntaryMandated)}</dd>
              </div>
            </dl>
          </div>

          <div className="detail-section-card">
            <h3>Product and lot identifiers</h3>
            <dl className="detail-list">
              <div className="detail-wide">
                <dt>Brand names</dt>
                <dd>{displayValue(joinNames(detail.brandNames))}</dd>
              </div>
              <div className="detail-wide">
                <dt>Generic names</dt>
                <dd>{displayValue(joinNames(detail.genericNames))}</dd>
              </div>
              <div>
                <dt>Event id</dt>
                <dd>{displayValue(detail.eventId)}</dd>
              </div>
              <div>
                <dt>Product quantity</dt>
                <dd>{displayValue(detail.productQuantity)}</dd>
              </div>
              <div className="detail-wide">
                <dt>Code info</dt>
                <dd className="detail-code">{displayValue(detail.codeInfo)}</dd>
              </div>
              <div className="detail-wide">
                <dt>More code info</dt>
                <dd className="detail-code">{displayValue(detail.moreCodeInfo)}</dd>
              </div>
            </dl>
          </div>

          <div className="detail-section-card">
            <h3>Firm and distribution</h3>
            <dl className="detail-list">
              <div>
                <dt>Recalling firm</dt>
                <dd>{displayValue(detail.recallingFirm)}</dd>
              </div>
              <div>
                <dt>Initial firm notification</dt>
                <dd>{displayValue(detail.initialFirmNotification)}</dd>
              </div>
              <div>
                <dt>City</dt>
                <dd>{displayValue(detail.city)}</dd>
              </div>
              <div>
                <dt>State</dt>
                <dd>{displayValue(detail.state)}</dd>
              </div>
              <div>
                <dt>Country</dt>
                <dd>{displayValue(detail.country)}</dd>
              </div>
              <div className="detail-wide">
                <dt>Distribution</dt>
                <dd>{displayValue(detail.distributionPattern)}</dd>
              </div>
            </dl>
          </div>

          <div className="detail-section-card">
            <h3>Recall timeline</h3>
            <dl className="detail-list">
              <div>
                <dt>Recall initiation date</dt>
                <dd>{formatDate(detail.recallInitiationDate)}</dd>
              </div>
              <div>
                <dt>Center classification date</dt>
                <dd>{formatDate(detail.centerClassificationDate)}</dd>
              </div>
              <div>
                <dt>Report date</dt>
                <dd>{formatDate(detail.reportDate)}</dd>
              </div>
              <div>
                <dt>Termination date</dt>
                <dd>{formatDate(detail.terminationDate)}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </section>
  );
}
