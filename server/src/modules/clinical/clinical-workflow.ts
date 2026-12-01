export type LabOrderStatus = 'requested' | 'sample_collected' | 'processing' | 'completed' | 'cancelled';

const labOrderTransitions: Record<LabOrderStatus, LabOrderStatus[]> = {
  requested: ['sample_collected'],
  sample_collected: ['processing'],
  processing: ['completed'],
  completed: [],
  cancelled: [],
};

export function canLabOrderTransition(from: LabOrderStatus, to: LabOrderStatus) {
  return labOrderTransitions[from].includes(to);
}

export function requiresLabResultSummary(status: LabOrderStatus, summary?: string) {
  return status !== 'completed' || Boolean(summary?.trim());
}
