import { describe, expect, it } from 'vitest';
import { canLabOrderTransition, requiresLabResultSummary } from './clinical-workflow.js';

describe('laboratory order workflow', () => {
  it('allows only the next forward workflow step', () => {
    expect(canLabOrderTransition('requested', 'sample_collected')).toBe(true);
    expect(canLabOrderTransition('sample_collected', 'processing')).toBe(true);
    expect(canLabOrderTransition('processing', 'completed')).toBe(true);
  });

  it('rejects skipped, backward and terminal-state transitions', () => {
    expect(canLabOrderTransition('requested', 'completed')).toBe(false);
    expect(canLabOrderTransition('processing', 'sample_collected')).toBe(false);
    expect(canLabOrderTransition('completed', 'processing')).toBe(false);
    expect(canLabOrderTransition('cancelled', 'sample_collected')).toBe(false);
    expect(canLabOrderTransition('requested', 'cancelled')).toBe(false);
  });

  it('requires a non-empty summary when completing a test', () => {
    expect(requiresLabResultSummary('completed', 'Normal range')).toBe(true);
    expect(requiresLabResultSummary('completed', '   ')).toBe(false);
    expect(requiresLabResultSummary('processing')).toBe(true);
  });
});
