import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import PatientQueuePanel from './PatientQueuePanel';
import PatientTimelinePanel from './PatientTimelinePanel';

const apiMock = vi.fn();
vi.mock('../../api', () => ({ api: (...args: unknown[]) => apiMock(...args) }));

afterEach(() => { cleanup(); apiMock.mockReset(); vi.useRealTimers(); });

const today = new Date();
const at = (hours: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate(), hours, 0).toISOString();
const appointment = (overrides: Record<string, unknown> = {}) => ({ _id: 'a1', startAt: at(11), endAt: at(12), status: 'confirmed', doctorId: { userId: { fullName: 'Dr. Maya' } }, ...overrides });

describe('PatientQueuePanel', () => {
  it('shows the position, patients ahead and estimated wait for a checked-in patient', async () => {
    apiMock.mockResolvedValue({ position: 3, ahead: 2, inQueue: true, serving: false, doctorName: 'Maya Hassan', startAt: at(11), status: 'checked_in', estimatedWaitMinutes: 60, queueLength: 4 });
    render(<PatientQueuePanel appointments={[appointment() as any]} />);
    expect(await screen.findByText('3')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.getByText('60 min')).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith('/appointments/a1/queue');
  });

  it('tells the patient it is their turn while the doctor is seeing them', async () => {
    apiMock.mockResolvedValue({ position: 1, ahead: 0, inQueue: true, serving: true, doctorName: 'Maya Hassan', startAt: at(11), status: 'in_progress', estimatedWaitMinutes: 0, queueLength: 3 });
    render(<PatientQueuePanel appointments={[appointment({ status: 'in_progress' })]} />);
    expect(await screen.findByText('It is your turn now')).toBeTruthy();
  });

  it('says the patient is not checked in yet before the clinic checks them in', async () => {
    apiMock.mockResolvedValue({ position: null, ahead: 0, inQueue: false, serving: false, doctorName: 'Maya Hassan', startAt: at(11), status: 'confirmed', estimatedWaitMinutes: null, queueLength: 2 });
    render(<PatientQueuePanel appointments={[appointment()]} />);
    expect(await screen.findByText('Not checked in yet')).toBeTruthy();
  });

  it('stays hidden when the patient has no appointment today', () => {
    const tomorrow = new Date(today.getTime() + 24 * 3600_000).toISOString();
    const { container } = render(<PatientQueuePanel appointments={[appointment({ startAt: tomorrow })]} />);
    expect(container.textContent).toBe('');
    expect(apiMock).not.toHaveBeenCalled();
  });

  it('refreshes on its own so the queue stays live', async () => {
    const intervals: Array<() => void> = [];
    const spy = vi.spyOn(window, 'setInterval').mockImplementation(((fn: () => void, delay?: number) => { if (delay === 15000) intervals.push(fn); return 1; }) as any);
    apiMock.mockResolvedValue({ position: 2, ahead: 1, inQueue: true, serving: false, doctorName: 'Maya Hassan', startAt: at(11), status: 'checked_in', estimatedWaitMinutes: 30, queueLength: 2 });
    render(<PatientQueuePanel appointments={[appointment()]} />);
    await waitFor(() => expect(apiMock).toHaveBeenCalledTimes(1));
    expect(intervals).toHaveLength(1);
    intervals[0]();
    await waitFor(() => expect(apiMock).toHaveBeenCalledTimes(2));
    spy.mockRestore();
  });
});

describe('PatientTimelinePanel', () => {
  it('lists visits, records, prescriptions and lab tests with their kind and date', async () => {
    apiMock.mockResolvedValue([
      { id: 'x1', type: 'lab', at: '2026-11-02T09:00:00.000Z', title: 'Troponin', status: 'completed' },
      { id: 'x2', type: 'prescription', at: '2026-11-01T09:00:00.000Z', title: 'Aspirin', subtitle: 'Aspirin 100 mg' },
      { id: 'x3', type: 'record', at: '2026-10-30T09:00:00.000Z', title: 'Chest pain under investigation' },
      { id: 'x4', type: 'appointment', at: '2026-10-30T08:00:00.000Z', title: 'Dr. Maya Hassan', status: 'completed' },
    ]);
    render(<PatientTimelinePanel />);
    expect(await screen.findByText('Troponin')).toBeTruthy();
    expect(screen.getByText('Aspirin')).toBeTruthy();
    expect(screen.getByText('Chest pain under investigation')).toBeTruthy();
    expect(screen.getByText('Dr. Maya Hassan')).toBeTruthy();
    expect(screen.getByText('Lab test')).toBeTruthy();
    expect(screen.getByText('Prescription')).toBeTruthy();
    expect(screen.getAllByText((_, element) => element?.tagName === 'SMALL' && (element.textContent ?? '').endsWith('completed')).length).toBe(2);
  });

  it('shows an empty state and the error when the timeline cannot load', async () => {
    apiMock.mockRejectedValue(new Error('Network down'));
    render(<PatientTimelinePanel />);
    expect(await screen.findByText('Network down')).toBeTruthy();
  });

  it('shows an empty state when there is nothing recorded yet', async () => {
    apiMock.mockResolvedValue([]);
    render(<PatientTimelinePanel />);
    expect(await screen.findByText('Nothing recorded yet.')).toBeTruthy();
  });
});
