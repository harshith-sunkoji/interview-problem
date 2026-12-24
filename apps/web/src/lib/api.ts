export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: 'analyst' | 'broker';
  groupIds: string[];
}

export interface PolicySummary {
  id: number;
  policyStart: string;
  policyEnd: string;
  specificDeductible: string;
}

export interface GroupSummary {
  id: string;
  name: string;
  memberCount: number;
  openAlertCount: number;
  policies: PolicySummary[];
}

export interface MemberSpendRow {
  memberId: string;
  firstName: string;
  lastName: string;
  relationship: string;
  deductible: string;
  isLasered: boolean;
  spend: string;
  pctUsed: number;
  excess: string;
  claimCount: number;
  highestAlertThreshold: number | null;
}

export interface SpendResponse {
  groupId: string;
  groupName: string;
  policy: PolicySummary | null;
  summary: {
    memberCount: number;
    totalSpend: string;
    totalExcess: string;
    membersOver50: number;
    membersOver100: number;
  };
  members: MemberSpendRow[];
}

export interface MemberClaimVersion {
  version: number;
  serviceDate: string;
  paidDate: string;
  paidAmount: string;
  effectiveAmount: string;
  status: 'PAID' | 'REVERSED';
  diagnosisCode: string | null;
  uploadFilename: string;
  uploadedAt: string;
}

export interface MemberClaimDetail {
  claimId: string;
  currentVersion: number;
  policyId: number | null;
  policyLabel: string | null;
  serviceDate: string;
  paidDate: string;
  paidAmount: string;
  effectiveAmount: string;
  status: 'PAID' | 'REVERSED';
  diagnosisCode: string | null;
  versions: MemberClaimVersion[];
}

export interface MemberDrilldownResponse {
  member: {
    memberId: string;
    groupId: string;
    firstName: string;
    lastName: string;
    dateOfBirth: string;
    relationship: string;
  };
  claims: MemberClaimDetail[];
}

export interface AlertItem {
  id: number;
  groupId: string;
  groupName: string;
  memberId: string;
  memberName: string;
  policyId: number;
  policyStart: string;
  policyEnd: string;
  thresholdPct: number;
  status: 'open' | 'acknowledged';
  spendAtTrigger: string;
  deductibleAtTrigger: string;
  triggeredByFilename: string | null;
  createdAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy: { name: string; email: string } | null;
  ackNote: string | null;
}

export interface UploadErrorRow {
  rowNumber: number;
  reason: string;
  rawRow: Record<string, string>;
}

export interface UploadResult {
  uploadId: number;
  groupId: string;
  filename: string;
  layoutDetected: string;
  rowsTotal: number;
  rowsAccepted: number;
  rowsSkippedOlder: number;
  rowsSkippedDuplicate: number;
  rowsRejected: number;
  alertsCreated: number;
  errors: UploadErrorRow[];
}

export interface UploadHistoryItem {
  id: number;
  groupId: string;
  groupName: string;
  filename: string;
  layoutDetected: string;
  uploadedBy: { name: string; email: string };
  uploadedAt: string;
  rowsTotal: number;
  rowsAccepted: number;
  rowsSkippedOlder: number;
  rowsSkippedDuplicate: number;
  rowsRejected: number;
  errors: UploadErrorRow[];
}

export interface PolicyAdminItem {
  id: number;
  groupId: string;
  groupName: string;
  policyStart: string;
  policyEnd: string;
  specificDeductible: string;
  memberCount: number;
  claimCount: number;
  alertCount: number;
  laserCount: number;
}

export interface LaserItem {
  id: number;
  groupId: string;
  groupName: string;
  memberId: string;
  memberName: string;
  relationship: string;
  policyStart: string;
  baseDeductible: string | null;
  specificDeductible: string;
}

export interface ClaimsExplorerItem {
  groupId: string;
  groupName: string;
  claimId: string;
  version: number;
  memberId: string;
  memberName: string;
  relationship: string;
  policyLabel: string | null;
  serviceDate: string;
  paidDate: string;
  paidAmount: string;
  effectiveAmount: string;
  status: 'PAID' | 'REVERSED';
  diagnosisCode: string | null;
}

export interface ClaimsExplorerResponse {
  summary: {
    totalCount: number;
    paidCount: number;
    reversedCount: number;
    adjustedCount: number;
    totalEffectiveSpend: string;
  };
  claims: ClaimsExplorerItem[];
}

export interface MembersDirectoryItem {
  groupId: string;
  groupName: string;
  memberId: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  relationship: string;
  isLasered: boolean;
  laserDeductible: string | null;
  claimCount: number;
  totalPaidSpend: string;
  openAlertCount: number;
}

export interface MembersDirectoryResponse {
  summary: {
    totalMembers: number;
    employeeCount: number;
    dependentCount: number;
    laseredCount: number;
  };
  members: MembersDirectoryItem[];
}

export interface ReportsSummaryResponse {
  totals: {
    totalSpend: string;
    totalExcess: string;
    totalPaidClaims: number;
    totalReversedClaims: number;
    totalVersions: number;
    stopLossHitCount: number;
  };
  monthlyTrend: Array<{
    month: string;
    spend: string;
    claimCount: number;
  }>;
  topDiagnoses: Array<{
    code: string;
    spend: string;
    claimCount: number;
    sharePct: number;
  }>;
  groupBreakdown: Array<{
    groupId: string;
    groupName: string;
    memberCount: number;
    openAlertCount: number;
    paidClaims: number;
    reversedClaims: number;
    stopLossHits: number;
    spend: string;
    excess: string;
  }>;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // ignore json parse failure
    }
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return res.json() as Promise<T>;
}

export const api = {
  login: (email: string, password: string) =>
    apiFetch<{ user: AuthUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  me: () => apiFetch<{ user: AuthUser }>('/api/auth/me'),
  getGroups: () => apiFetch<{ groups: GroupSummary[] }>('/api/groups'),
  getSpend: (groupId: string, policyId?: number, search?: string, sort?: string) => {
    const params = new URLSearchParams();
    if (policyId) params.set('policyId', String(policyId));
    if (search) params.set('search', search);
    if (sort) params.set('sort', sort);
    const qs = params.toString();
    return apiFetch<SpendResponse>(`/api/groups/${groupId}/spend${qs ? `?${qs}` : ''}`);
  },
  getMemberClaims: (groupId: string, memberId: string) =>
    apiFetch<MemberDrilldownResponse>(`/api/groups/${groupId}/members/${memberId}/claims`),
  getAlerts: (status?: 'open' | 'acknowledged', groupId?: string) => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (groupId) params.set('groupId', groupId);
    const qs = params.toString();
    return apiFetch<{ alerts: AlertItem[] }>(`/api/alerts${qs ? `?${qs}` : ''}`);
  },
  acknowledgeAlert: (alertId: number, note: string) =>
    apiFetch<{ alert: AlertItem }>(`/api/alerts/${alertId}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
  uploadClaims: (file: File, groupId?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    if (groupId) fd.append('groupId', groupId);
    return apiFetch<UploadResult>('/api/uploads', {
      method: 'POST',
      body: fd,
    });
  },
  getUploads: () => apiFetch<{ uploads: UploadHistoryItem[] }>('/api/uploads'),
  getPoliciesAndLasers: () =>
    apiFetch<{ policies: PolicyAdminItem[]; lasers: LaserItem[] }>('/api/policies'),
  upsertLaser: (payload: {
    groupId: string;
    memberId: string;
    policyStart: string;
    specificDeductible: number;
  }) =>
    apiFetch<{ laser: { id: number; groupId: string; memberId: string; policyStart: string; specificDeductible: string } }>(
      '/api/lasers',
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  deleteLaser: (laserId: number) =>
    apiFetch<{ ok: boolean }>(`/api/lasers/${laserId}`, { method: 'DELETE' }),
  getClaims: (opts?: {
    groupId?: string;
    status?: 'PAID' | 'REVERSED';
    adjustedOnly?: boolean;
    search?: string;
  }) => {
    const params = new URLSearchParams();
    if (opts?.groupId) params.set('groupId', opts.groupId);
    if (opts?.status) params.set('status', opts.status);
    if (opts?.adjustedOnly) params.set('adjustedOnly', 'true');
    if (opts?.search) params.set('search', opts.search);
    const qs = params.toString();
    return apiFetch<ClaimsExplorerResponse>(`/api/claims${qs ? `?${qs}` : ''}`);
  },
  getMembers: (opts?: {
    groupId?: string;
    relationship?: string;
    laseredOnly?: boolean;
    search?: string;
  }) => {
    const params = new URLSearchParams();
    if (opts?.groupId) params.set('groupId', opts.groupId);
    if (opts?.relationship) params.set('relationship', opts.relationship);
    if (opts?.laseredOnly) params.set('laseredOnly', 'true');
    if (opts?.search) params.set('search', opts.search);
    const qs = params.toString();
    return apiFetch<MembersDirectoryResponse>(`/api/members${qs ? `?${qs}` : ''}`);
  },
  getReportsSummary: (groupId?: string) => {
    const params = new URLSearchParams();
    if (groupId) params.set('groupId', groupId);
    const qs = params.toString();
    return apiFetch<ReportsSummaryResponse>(`/api/reports/summary${qs ? `?${qs}` : ''}`);
  },
};
