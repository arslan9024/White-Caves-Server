export interface SupervisorChainLabels {
  md: 'MD-01';
  coo: 'AI Zoe (COO)';
  directorId: string;
  managerId: string;
  assistantManagerId: string;
  supervisorId: string;
}

export function validateSupervisorChain(labels: Partial<SupervisorChainLabels>): {
  valid: boolean;
  missing: string[];
} {
  const required: Array<keyof SupervisorChainLabels> = [
    'md',
    'coo',
    'directorId',
    'managerId',
    'assistantManagerId',
    'supervisorId',
  ];
  const missing = required.filter((k: any) => !(labels as Record<string, any>)[k] || !String((labels as Record<string, any>)[k]).trim());
  return { valid: missing.length === 0, missing };
}
