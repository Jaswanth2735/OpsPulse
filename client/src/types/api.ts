export type UserRole = 'admin' | 'operator' | 'viewer';

export interface User {
  id: string;
  _id?: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt?: string;
  updatedAt?: string;
}

export interface LoginResponse {
  token: string;
  user: User;
}

export interface HealthResponse {
  status: string;
  timestamp: string;
  uptime: number;
  service: string;
}

export type ServiceEnvironment = 'development' | 'staging' | 'production';
export type ServiceStatus = 'healthy' | 'degraded' | 'down' | 'unknown';
export type ServiceCriticality = 'low' | 'medium' | 'high' | 'critical';

export interface ServiceRecord {
  _id: string;
  name: string;
  description: string;
  environment: ServiceEnvironment;
  status: ServiceStatus;
  criticality: ServiceCriticality;
  createdBy?: Pick<User, 'name' | 'email' | 'role'> & { _id?: string };
  createdAt: string;
  updatedAt: string;
}

export type IncidentSeverity = 'low' | 'medium' | 'high' | 'critical';
export type IncidentStatus = 'open' | 'investigating' | 'resolved' | 'escalated';
export type IncidentSource = 'simulation' | 'monitoring';

export interface IncidentRecord {
  _id: string;
  service: Pick<ServiceRecord, '_id' | 'name' | 'environment' | 'status' | 'criticality'>;
  title: string;
  description: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  source: IncidentSource;
  detectedAt: string;
  resolvedAt: string | null;
  escalationReason?: string | null;
  escalatedAt?: string | null;
  escalatedBy?: (Pick<User, 'name' | 'email' | 'role'> & { _id?: string }) | null;
  assignedTo?: (Pick<User, 'name' | 'email' | 'role'> & { _id?: string }) | null;
  escalationNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export type RemediationStatus =
  | 'pending_approval'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'rejected';

export type RemediationRiskLevel = 'safe' | 'risky';

export interface RemediationExecutionRecord {
  _id: string;
  incident: Pick<
    IncidentRecord,
    '_id' | 'title' | 'severity' | 'status' | 'source' | 'detectedAt' | 'resolvedAt' | 'escalatedAt' | 'escalationReason'
  >;
  service: Pick<ServiceRecord, '_id' | 'name' | 'environment' | 'status' | 'criticality'>;
  rule: {
    _id: string;
    name: string;
    actionType: string;
    riskLevel: RemediationRiskLevel;
    confidenceThreshold: number;
    minEvidenceCount: number;
  };
  actionType: string;
  riskLevel: RemediationRiskLevel;
  status: RemediationStatus;
  confidenceScore: number;
  evidenceCount: number;
  approvedBy?: (Pick<User, 'name' | 'email' | 'role'> & { _id?: string }) | null;
  approvedAt?: string | null;
  rejectedBy?: (Pick<User, 'name' | 'email' | 'role'> & { _id?: string }) | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  verificationResult?: {
    verified: boolean | null;
    previousServiceStatus: string | null;
    observedServiceStatus: string | null;
    message: string;
  };
  errorSummary?: string | null;
  triggeredBy?: (Pick<User, 'name' | 'email' | 'role'> & { _id?: string }) | null;
  createdAt: string;
  updatedAt: string;
}

export interface DiagnosisEvaluation {
  ruleId: string;
  ruleName: string;
  actionType: string;
  riskLevel: RemediationRiskLevel;
  specificity: number;
  evidenceCount: number;
  minEvidenceCount: number;
  confidenceScore: number;
  confidenceThreshold: number;
  meetsMinEvidence: boolean;
  meetsConfidence: boolean;
  eligible: boolean;
}

export type DiagnoseOutcome =
  | 'escalated'
  | 'pending_approval'
  | 'executed'
  | 'execution_failed';

export interface DiagnoseIncidentResponse {
  outcome: DiagnoseOutcome;
  reason: string;
  incident: IncidentRecord;
  service?: ServiceRecord;
  remediation: RemediationExecutionRecord | null;
  evaluations: DiagnosisEvaluation[];
}

export type ActivityAction =
  | 'remediation_approved'
  | 'remediation_rejected'
  | 'remediation_executed'
  | 'incident_escalated'
  | 'escalation_assigned';

export type ActivityTargetType = 'RemediationExecution' | 'Incident';

export interface ActivityLogRecord {
  _id: string;
  action: ActivityAction;
  actor: (Pick<User, 'name' | 'email' | 'role'> & { _id?: string }) | null;
  targetType: ActivityTargetType;
  targetId: string;
  summary: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface AuditLogsResponse {
  auditLogs: ActivityLogRecord[];
  count: number;
  pagination: PaginationMeta;
}

export interface UserDirectoryItem {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface UsersDirectoryResponse {
  users: UserDirectoryItem[];
  count: number;
  pagination: PaginationMeta;
}
