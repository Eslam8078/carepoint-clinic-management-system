import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import IntakeQuestionsForm from './IntakeQuestionsForm';

afterEach(() => cleanup());
const questions = [
  { _id: 'q1', text: 'How long?', options: ['Days', 'Weeks'], allowMultiple: false, required: true },
  { _id: 'q2', text: 'Symptoms?', options: ['Fever', 'Cough'], allowMultiple: true, required: false },
];

describe('IntakeQuestionsForm', () => {
  it('names the missing answer instead of leaving a dead button, then submits the picks', async () => {
    const onSubmit = vi.fn();
    render(<IntakeQuestionsForm doctorName="Dr. A" questions={questions} busy={false} onSubmit={onSubmit} onCancel={() => {}} />);
    const confirm = screen.getByRole('button', { name: 'Confirm booking' });
    // The button stays pressable so a patient is told what is missing rather than facing a grey control.
    expect(confirm.hasAttribute('disabled')).toBe(false);
    await userEvent.click(confirm);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Answer needed')).toBeTruthy();
    await userEvent.click(screen.getByLabelText('Weeks'));
    await userEvent.click(screen.getByLabelText('Fever'));
    await userEvent.click(screen.getByLabelText('Cough'));
    expect(confirm.hasAttribute('disabled')).toBe(false);
    await userEvent.click(confirm);
    expect(onSubmit).toHaveBeenCalledWith([{ questionId: 'q1', answers: ['Weeks'] }, { questionId: 'q2', answers: ['Fever', 'Cough'] }]);
  });
  it('single choice replaces the previous pick', async () => {
    const onSubmit = vi.fn();
    render(<IntakeQuestionsForm doctorName="Dr. A" questions={[questions[0]]} busy={false} onSubmit={onSubmit} onCancel={() => {}} />);
    await userEvent.click(screen.getByLabelText('Days'));
    await userEvent.click(screen.getByLabelText('Weeks'));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(onSubmit).toHaveBeenCalledWith([{ questionId: 'q1', answers: ['Weeks'] }]);
  });
});
