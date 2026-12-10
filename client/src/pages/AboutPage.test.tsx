import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import AboutPage from './AboutPage';

const apiMock = vi.fn();
vi.mock('../api', () => ({ api: (...args: unknown[]) => apiMock(...args) }));

afterEach(() => { cleanup(); apiMock.mockReset(); });
beforeEach(() => { window.history.pushState({}, '', '/about?clinic=nile-clinic'); });

const base = {
  name: 'Nile Clinic', slug: 'nile-clinic', phone: '+20 100 000 0000', email: 'hello@nile.test', address: '12 Nile St, Cairo',
  currency: 'EGP', aboutText: '', aboutTextAr: '', isSample: true,
  branches: [{ name: 'Maadi', address: '1 Road 9', phone: '+20 2 111' }],
};

describe('public About page', () => {
  it('labels placeholder copy as sample content', async () => {
    apiMock.mockImplementation(() => Promise.resolve(base));
    render(<AboutPage lang="en" onToggleLang={() => {}} />);
    expect(await screen.findByText('Sample content')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nile Clinic');
  });

  it('shows the clinic-written text without the sample label, plus contact details and branches', async () => {
    apiMock.mockImplementation(() => Promise.resolve({ ...base, aboutText: 'A family clinic in Cairo.', isSample: false }));
    render(<AboutPage lang="en" onToggleLang={() => {}} />);
    expect((await screen.findAllByText('A family clinic in Cairo.')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Sample content')).toBeNull();
    expect(screen.getByText('hello@nile.test')).toBeTruthy();
    expect(screen.getByText('Maadi')).toBeTruthy();
  });

  it('prefers the Arabic text when the interface is Arabic', async () => {
    apiMock.mockImplementation(() => Promise.resolve({ ...base, aboutText: 'A family clinic in Cairo.', aboutTextAr: 'عيادة عائلية في القاهرة.', isSample: false }));
    render(<AboutPage lang="ar" onToggleLang={() => {}} />);
    expect((await screen.findAllByText('عيادة عائلية في القاهرة.')).length).toBeGreaterThan(0);
  });

  it('reports a failure instead of showing an empty page', async () => {
    apiMock.mockImplementation(() => Promise.reject(new Error('Clinic not found')));
    render(<AboutPage lang="en" onToggleLang={() => {}} />);
    expect(await screen.findByText('Clinic not found')).toBeTruthy();
  });
});
