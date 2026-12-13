import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { createFakeDataSource } from './fakeDataSource';
import {
  makeDrugSummary,
  makeRecall,
  makeRecallDetail,
  makeRecallPage,
  makeWatchlistItem,
} from './fixtures';

async function searchForDrug(drug: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Drug name'), drug);
  await user.click(screen.getByRole('button', { name: 'Search' }));
  return user;
}

describe('App search results', () => {
  it('renders matching recalls after a search', async () => {
    const { dataSource, listRecalls } = createFakeDataSource();
    listRecalls.mockResolvedValue(
      makeRecallPage({ recalls: [makeRecall({ recallNumber: 'D-9999-2026' })] }),
    );

    render(<App dataSource={dataSource} />);
    await searchForDrug('semaglutide');

    expect(await screen.findByText('D-9999-2026')).toBeInTheDocument();
    expect(screen.getByText('Example Pharma')).toBeInTheDocument();
    expect(listRecalls).toHaveBeenCalledWith(
      {
        pageSize: 20,
        drug: 'semaglutide',
        page: 1,
      },
      { signal: expect.any(AbortSignal) },
    );
  });

  it('shows an empty state when no recalls match', async () => {
    const { dataSource, listRecalls } = createFakeDataSource();
    listRecalls.mockResolvedValue(makeRecallPage({ recalls: [], total: 0, totalPages: 0 }));

    render(<App dataSource={dataSource} />);
    await searchForDrug('nothing-matches');

    expect(await screen.findByText(/No recalls found/)).toBeInTheDocument();
  });

  it('shows an error with a retry that reloads results', async () => {
    const { dataSource, listRecalls } = createFakeDataSource();
    listRecalls.mockRejectedValueOnce(new Error('Server exploded'));
    listRecalls.mockResolvedValueOnce(
      makeRecallPage({ recalls: [makeRecall({ recallNumber: 'D-2222-2026' })] }),
    );

    render(<App dataSource={dataSource} />);
    const user = await searchForDrug('semaglutide');

    expect(await screen.findByRole('alert')).toHaveTextContent('Server exploded');
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('D-2222-2026')).toBeInTheDocument();
    expect(listRecalls).toHaveBeenCalledTimes(2);
  });

  it('requests the next page when Next is clicked', async () => {
    const { dataSource, listRecalls } = createFakeDataSource();
    listRecalls.mockImplementation((query) =>
      Promise.resolve(
        makeRecallPage({
          page: query.page ?? 1,
          recalls: [makeRecall({ recallNumber: `D-000${query.page ?? 1}-2026` })],
          total: 42,
          totalPages: 3,
        }),
      ),
    );

    render(<App dataSource={dataSource} />);
    const user = await searchForDrug('semaglutide');

    expect(await screen.findByText('D-0001-2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByText('D-0002-2026')).toBeInTheDocument();
    expect(listRecalls).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }), {
      signal: expect.any(AbortSignal),
    });
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
  });

  it('preserves search inputs and watchlist state across detail navigation and supports reset', async () => {
    const { dataSource, listRecalls, getRecall, listWatchlist } = createFakeDataSource();
    listRecalls.mockResolvedValue(makeRecallPage());
    getRecall.mockResolvedValue(makeRecallDetail({ recallNumber: 'D-0001-2026' }));

    render(<App dataSource={dataSource} />);
    const user = await searchForDrug('semaglutide');
    await user.click(await screen.findByRole('button', { name: 'View recall' }));

    expect(await screen.findByText('LOT 1')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Recall D-0001-2026/ })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/recalls/D-0001-2026');

    await user.click(screen.getByRole('button', { name: 'Back to search' }));
    expect(screen.getByLabelText('Drug name')).toHaveValue('semaglutide');
    expect(listWatchlist).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByLabelText('Drug name')).toHaveValue('');
    expect(screen.getByText(/Search by drug name/)).toBeInTheDocument();
  });

  it('opens a recall from drug summary, watches the drug, and returns to the summary', async () => {
    const { dataSource, listRecalls, getDrugSummary, getRecall, addToWatchlist } =
      createFakeDataSource();
    listRecalls.mockResolvedValue(makeRecallPage());
    getDrugSummary.mockResolvedValue(makeDrugSummary());
    getRecall.mockResolvedValue(makeRecallDetail({ recallNumber: 'D-0001-2026' }));
    addToWatchlist.mockResolvedValue(makeWatchlistItem({ drugTerm: 'semaglutide' }));

    render(<App dataSource={dataSource} />);
    const user = await searchForDrug('semaglutide');
    await user.click(
      await screen.findByRole('button', { name: 'View drug summary for semaglutide' }),
    );

    expect(
      await screen.findByRole('heading', { name: /Summary for semaglutide/ }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe('#/drugs/semaglutide');
    expect(getDrugSummary).toHaveBeenCalledWith('semaglutide', {
      signal: expect.any(AbortSignal),
    });

    await user.click(screen.getByRole('button', { name: 'Watch this drug' }));
    expect(addToWatchlist).toHaveBeenCalledWith('semaglutide');
    expect(await screen.findByText('Now watching semaglutide.')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'View recall' })[0]!);
    expect(await screen.findByRole('heading', { name: /Recall D-0001-2026/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Back to summary' }));
    expect(
      await screen.findByRole('heading', { name: /Summary for semaglutide/ }),
    ).toBeInTheDocument();
  });

  it('handles detail and summary errors with retry and supports hash navigation', async () => {
    const { dataSource, getRecall, getDrugSummary } = createFakeDataSource();
    getRecall
      .mockRejectedValueOnce(new Error('Detail failed'))
      .mockResolvedValueOnce(makeRecallDetail({ recallNumber: 'D-HASH-2026' }));
    getDrugSummary
      .mockRejectedValueOnce(new Error('Summary failed'))
      .mockResolvedValueOnce(makeDrugSummary({ drug: 'metformin' }));

    window.location.hash = '#/recalls/D-HASH-2026';
    render(<App dataSource={dataSource} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Detail failed');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('LOT 1')).toBeInTheDocument();

    act(() => {
      window.location.hash = '#/drugs/metformin';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('Summary failed');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(
      await screen.findByRole('heading', { name: /Summary for metformin/ }),
    ).toBeInTheDocument();
  });

  it('shows a static snapshot banner when the data source reports one', async () => {
    const { dataSource } = createFakeDataSource();
    dataSource.getSnapshotInfo = vi.fn().mockResolvedValue({
      generatedAt: '2026-12-05T06:00:00.000Z',
      recordCount: 18201,
      earliestReportDate: '2012-06-20',
      latestReportDate: '2026-11-25',
    });

    render(<App dataSource={dataSource} />);

    expect(await screen.findByText('Static snapshot')).toBeInTheDocument();
    expect(screen.getByText(/generated 2026-12-05/)).toBeInTheDocument();
    expect(screen.getByText(/18,201 recalls/)).toBeInTheDocument();
    expect(screen.getByText(/2012-06-20 to 2026-11-25/)).toBeInTheDocument();
  });

  it('supports sample search chips, active filter chip removal, and empty-state recovery', async () => {
    const { dataSource, listRecalls } = createFakeDataSource();
    listRecalls
      .mockResolvedValueOnce(
        makeRecallPage({
          recalls: [
            makeRecall({
              recallNumber: 'D-CLASS1-2026',
              classification: 'Class I',
              status: 'Ongoing',
            }),
          ],
        }),
      )
      .mockResolvedValueOnce(makeRecallPage({ recalls: [], total: 0, totalPages: 0 }));

    render(<App dataSource={dataSource} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Class I: Ongoing' }));
    expect(await screen.findByText('D-CLASS1-2026')).toBeInTheDocument();
    expect(
      screen.getByLabelText(
        /Class I: High risk\. Reasonable probability of serious adverse health consequences/,
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove filter Status: Ongoing' }));
    expect(await screen.findByText(/No recalls found/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText(/Search by drug name/)).toBeInTheDocument();
  });

  it('renders medical disclaimer, openFDA non-endorsement notice, and GitHub link in the footer', () => {
    const { dataSource } = createFakeDataSource();
    render(<App dataSource={dataSource} />);

    expect(screen.getByText(/This is an information tool, not medical advice/)).toBeInTheDocument();
    expect(screen.getByText(/Not affiliated with or endorsed by the FDA/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'terms' })).toHaveAttribute(
      'href',
      'https://open.fda.gov/terms/',
    );
    expect(screen.getAllByRole('link', { name: 'GitHub' }).length).toBeGreaterThanOrEqual(2);
  });
});
