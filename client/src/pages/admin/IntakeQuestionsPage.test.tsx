import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import IntakeQuestionsPage from './IntakeQuestionsPage';

const apiMock = vi.fn();
vi.mock('../../api', () => ({ api: (...args: unknown[]) => apiMock(...args) }));

afterEach(() => { cleanup(); apiMock.mockReset(); });

const question = { _id: 'q1', text: 'Any warning signs?', options: ['Chest pain', 'None'], redFlagOptions: [] as string[], allowMultiple: true, required: true, isActive: true, specialtyId: { _id: 's1', name: 'Cardiology' } };

function mockLoad(rows: unknown[]) {
  apiMock.mockImplementation((path: string) => {
    if (path === '/intake/admin/questions') return Promise.resolve(rows);
    if (path === '/admin/manage/specialties') return Promise.resolve([{ _id: 's1', name: 'Cardiology' }]);
    return Promise.resolve({});
  });
}

describe('IntakeQuestionsPage red flags', () => {
  it('marks an answer option as a red flag and saves it', async () => {
    mockLoad([question]);
    render(<IntakeQuestionsPage />);
    const chip = await screen.findByRole('button', { name: 'Chest pain' });
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(chip);
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/intake/admin/questions/q1', { method: 'PATCH', body: JSON.stringify({ redFlagOptions: ['Chest pain'] }) }));
  });

  it('removes the red flag when the marked option is clicked again', async () => {
    mockLoad([{ ...question, redFlagOptions: ['Chest pain'] }]);
    render(<IntakeQuestionsPage />);
    const chip = await screen.findByRole('button', { name: 'Chest pain' });
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(chip);
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/intake/admin/questions/q1', { method: 'PATCH', body: JSON.stringify({ redFlagOptions: [] }) }));
  });

  it('keeps the red-flag picker in the add form tied to the typed options', async () => {
    mockLoad([]);
    render(<IntakeQuestionsPage />);
    await screen.findByText('No questions for this specialty yet.');
    await userEvent.type(screen.getByLabelText('Answer options'), 'No\nWhen walking\nAt rest');
    const picker = screen.getByLabelText('At rest');
    await userEvent.click(picker);
    await userEvent.type(screen.getByLabelText('Question'), 'Short of breath?');
    await userEvent.click(screen.getByRole('button', { name: 'Add question' }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/intake/admin/questions', expect.objectContaining({ method: 'POST', body: expect.stringContaining('"redFlagOptions":["At rest"]') })));
  });
});
