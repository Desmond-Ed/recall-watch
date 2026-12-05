import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { createFakeDataSource } from './fakeDataSource';
import { makeDrugSummary, makeRecall, makeRecallDetail, makeRecallPage } from './fixtures';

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
    expect(listRecalls).toHaveBeenCalledWith({
      pageSize: 20,
      drug: 'semaglutide',
      page: 1,
    });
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
    expect(listRecalls).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
  });

  it('opens a recall detail view', async () => {
    const { dataSource, listRecalls, getRecall } = createFakeDataSource();
    listRecalls.mockResolvedValue(makeRecallPage());
    getRecall.mockResolvedValue(makeRecallDetail({ recallNumber: 'D-0001-2026' }));

    render(<App dataSource={dataSource} />);
    const user = await searchForDrug('semaglutide');
    await user.click(await screen.findByRole('button', { name: 'View recall' }));

    expect(await screen.findByText('LOT 1')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Recall D-0001-2026/ })).toBeInTheDocument();
  });

  it('opens a drug summary view', async () => {
    const { dataSource, listRecalls, getDrugSummary } = createFakeDataSource();
    listRecalls.mockResolvedValue(makeRecallPage());
    getDrugSummary.mockResolvedValue(makeDrugSummary());

    render(<App dataSource={dataSource} />);
    const user = await searchForDrug('semaglutide');
    await user.click(
      await screen.findByRole('button', { name: 'View drug summary for semaglutide' }),
    );

    expect(
      await screen.findByRole('heading', { name: /Summary for semaglutide/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('Five newest recalls')).toBeInTheDocument();
    expect(getDrugSummary).toHaveBeenCalledWith('semaglutide');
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
    expect(screen.getByText(/18201 recalls/)).toBeInTheDocument();
  });
});
