import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { WatchlistPanel } from '../src/components/WatchlistPanel';
import { createFakeDataSource } from './fakeDataSource';
import { makeRecall, makeWatchlistAlerts, makeWatchlistItem } from './fixtures';

describe('WatchlistPanel', () => {
  it('lists watched drugs and adds a trimmed term', async () => {
    const { dataSource, listWatchlist, addToWatchlist } = createFakeDataSource();
    listWatchlist
      .mockResolvedValueOnce([])
      .mockResolvedValue([makeWatchlistItem({ drugTerm: 'metformin' })]);
    addToWatchlist.mockResolvedValue(makeWatchlistItem({ drugTerm: 'metformin' }));

    render(<WatchlistPanel dataSource={dataSource} onOpenRecall={() => {}} />);

    expect(await screen.findByText(/No drugs saved yet/)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Track a drug or ingredient'), '  metformin ');
    await user.click(screen.getByRole('button', { name: '+ Add' }));

    expect(addToWatchlist).toHaveBeenCalledWith('metformin');
    expect(await screen.findByText('metformin')).toBeInTheDocument();
    expect(screen.getByText('Now watching metformin.')).toBeInTheDocument();
  });

  it('removes a watched drug', async () => {
    const { dataSource, listWatchlist, removeFromWatchlist } = createFakeDataSource();
    listWatchlist.mockResolvedValueOnce([makeWatchlistItem()]).mockResolvedValue([]);

    render(<WatchlistPanel dataSource={dataSource} onOpenRecall={() => {}} />);

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Stop watching semaglutide' }));

    expect(removeFromWatchlist).toHaveBeenCalledWith('semaglutide');
    expect(await screen.findByText(/No drugs saved yet/)).toBeInTheDocument();
  });

  it('shows new and updated alerts, passes checkedAt on mark seen, and shows truncation notice', async () => {
    const { dataSource, getWatchlistAlerts, markWatchlistSeen } = createFakeDataSource();
    getWatchlistAlerts.mockResolvedValue(
      makeWatchlistAlerts({
        checkedAt: '2026-02-02T00:00:00.000Z',
        truncated: { newRecalls: true, updatedRecalls: false },
        newRecalls: [
          { drugTerm: 'semaglutide', recall: makeRecall({ recallNumber: 'D-NEW-2026' }) },
        ],
        updatedRecalls: [
          {
            drugTerm: 'metformin',
            changedAt: '2026-02-01T00:00:00.000Z',
            changes: [{ field: 'status', before: 'Ongoing', after: 'Terminated' }],
            recall: makeRecall({ recallNumber: 'D-UPD-2026' }),
          },
        ],
      }),
    );
    const onOpenRecall = vi.fn();

    render(<WatchlistPanel dataSource={dataSource} onOpenRecall={onOpenRecall} />);

    expect(await screen.findByText('2 alert(s) since you last checked')).toBeInTheDocument();
    expect(screen.getByText(/Showing the newest 100 alerts/)).toBeInTheDocument();
    expect(screen.getByText('D-NEW-2026')).toBeInTheDocument();
    expect(screen.getByText('D-UPD-2026')).toBeInTheDocument();
    expect(screen.getByText(/Status: Ongoing to Terminated/)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'View recall D-NEW-2026' }));
    expect(onOpenRecall).toHaveBeenCalledWith('D-NEW-2026');

    await user.click(screen.getByRole('button', { name: 'Mark as seen' }));
    expect(markWatchlistSeen).toHaveBeenCalledWith('2026-02-02T00:00:00.000Z');
    expect(getWatchlistAlerts).toHaveBeenCalledTimes(2);
  });

  it('renders multiple watched terms matching the same recall without duplicate key errors', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { dataSource, getWatchlistAlerts } = createFakeDataSource();
    getWatchlistAlerts.mockResolvedValue(
      makeWatchlistAlerts({
        newRecalls: [
          { drugTerm: 'semaglutide', recall: makeRecall({ recallNumber: 'D-SHARED-2026' }) },
          { drugTerm: 'ozempic', recall: makeRecall({ recallNumber: 'D-SHARED-2026' }) },
        ],
        updatedRecalls: [
          {
            drugTerm: 'semaglutide',
            changedAt: '2026-02-01T00:00:00.000Z',
            changes: [{ field: 'status', before: 'Ongoing', after: 'Terminated' }],
            recall: makeRecall({ recallNumber: 'D-SHARED-UPD-2026' }),
          },
          {
            drugTerm: 'ozempic',
            changedAt: '2026-02-01T00:00:00.000Z',
            changes: [{ field: 'status', before: 'Ongoing', after: 'Terminated' }],
            recall: makeRecall({ recallNumber: 'D-SHARED-UPD-2026' }),
          },
        ],
      }),
    );

    render(<WatchlistPanel dataSource={dataSource} onOpenRecall={() => {}} />);

    expect(await screen.findByText('4 alert(s) since you last checked')).toBeInTheDocument();
    const keyErrors = errorSpy.mock.calls.filter((args) =>
      args.some((value) => String(value).includes('same key')),
    );
    expect(keyErrors).toHaveLength(0);
    errorSpy.mockRestore();
  });

  it('shows a load error with retry and recovers when retried', async () => {
    const { dataSource, listWatchlist } = createFakeDataSource();
    listWatchlist
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce([makeWatchlistItem({ drugTerm: 'semaglutide' })]);

    render(<WatchlistPanel dataSource={dataSource} onOpenRecall={() => {}} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load the watchlist. Network down',
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('semaglutide')).toBeInTheDocument();
  });

  it('renders clean Saved Drug Watchlist framing without empty-alerts warning', async () => {
    const { dataSource } = createFakeDataSource();

    render(<WatchlistPanel dataSource={dataSource} isDemo onOpenRecall={() => {}} />);

    expect(
      await screen.findByRole('heading', { name: 'Saved Drug Watchlist' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Saved in local browser storage')).toBeInTheDocument();
    expect(screen.queryByText(/alerts are empty/i)).not.toBeInTheDocument();
  });
});
