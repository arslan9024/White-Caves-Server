export interface DepartmentDef {
  id: string;
  name: string;
  code: string;
  color: string;
  gradient: string;
  icon: string;
  description: string;
}

export interface AssistantDef {
  id: string;
  name: string;
  code: string;
  title: string;
  departmentId: string;
  departmentName: string;
  icon: string;
  color: string;
  avatar: string;
  status: 'active' | 'optimal' | 'standby';
  description: string;
  specialty: string;
  capabilities: string[];
  slaResponseTime: string;
  metrics: {
    accuracyRate: number;
    tasksCompletedToday: number;
    systemHealth: 'optimal' | 'good' | 'warning';
  };
  apiEndpoints: string[];
  dataFlows: {
    inputs: string[];
    outputs: string[];
  };
}
