import axios, { AxiosError, AxiosInstance, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';

// Empty means the API is served from the same address as the web app (behind the proxy).
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

// Create axios instance
export const api: AxiosInstance = axios.create({
  baseURL: `${API_BASE_URL}/api/v1`,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor
api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    // Get token from localStorage
    const token = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
    
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // Get tenant ID from localStorage or context
    const tenantId = typeof window !== 'undefined' ? localStorage.getItem('tenantId') : null;
    if (tenantId) {
      config.headers['X-Tenant-Id'] = tenantId;
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

/** Forgets the signed-in person on this device. */
export function clearSession(): void {
  for (const key of ['accessToken', 'refreshToken', 'tenantId', 'user', 'auth-storage']) localStorage.removeItem(key);
}

// A refresh token works once. Several requests often fail together when the access token runs out,
// so they share one refresh instead of each spending the same token and signing the person out.
let refreshing: Promise<string> | null = null;
function refreshSession(): Promise<string> {
  refreshing ??= axios
    .post(`${API_BASE_URL}/api/v1/auth/refresh`, { refreshToken: localStorage.getItem('refreshToken') })
    .then(({ data }) => {
      localStorage.setItem('accessToken', data.accessToken);
      localStorage.setItem('refreshToken', data.refreshToken);
      return data.accessToken as string;
    })
    .finally(() => { refreshing = null; });
  return refreshing;
}

// Response interceptor
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined;
    // A wrong password at sign-in is also a 401; that one is for the form to show.
    const signingIn = /\/auth\/(login|refresh|logout|register|forgot-password|reset-password)$/.test(originalRequest?.url || '');

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry && !signingIn) {
      originalRequest._retry = true;
      // Another request may have refreshed already while this one was on its way.
      const sent = String((originalRequest.headers as Record<string, unknown> | undefined)?.Authorization || '').replace('Bearer ', '');
      const current = localStorage.getItem('accessToken');
      try {
        const token = current && sent && current !== sent ? current : await refreshSession();
        originalRequest.headers = { ...originalRequest.headers, Authorization: `Bearer ${token}` };
        return await api(originalRequest);
      } catch (retryError) {
        const status = (retryError as AxiosError).response?.status;
        // Only a refused session signs the person out; a lost connection doesn't.
        if (status === 401 || !localStorage.getItem('refreshToken')) {
          clearSession();
          if (typeof window !== 'undefined') window.location.href = '/login';
        }
        return Promise.reject(retryError);
      }
    }

    return Promise.reject(error);
  }
);

// API helper types
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface PaginatedResponse<T> {
  success: boolean;
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ApiError {
  success: false;
  message: string;
  errors?: Record<string, string[]>;
}

// Auth API
export const authApi = {
  login: (email: string, password: string, tenantId?: string) =>
    api.post('/auth/login', tenantId ? { email, password, tenantId } : { email, password }),
  register: (data: { email: string; password: string; firstName: string; lastName: string }) =>
    api.post('/auth/register', data),
  logout: () => api.post('/auth/logout'),
  refreshToken: (refreshToken: string) =>
    api.post('/auth/refresh', { refreshToken }),
  forgotPassword: (email: string) =>
    api.post('/auth/forgot-password', { email }),
  resetPassword: (token: string, password: string) =>
    api.post('/auth/reset-password', { token, password }),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.post('/auth/change-password', { currentPassword, newPassword }),
  getProfile: () => api.get('/auth/me'),
  updateProfile: (data: Record<string, unknown>) =>
    api.patch('/auth/profile', data),
};

// Users API
export const usersApi = {
  getAll: (params?: Record<string, unknown>) =>
    api.get('/users', { params }),
  getById: (id: string) => api.get(`/users/${id}`),
  create: (data: Record<string, unknown>) => api.post('/users', data),
  update: (id: string, data: Record<string, unknown>) =>
    api.put(`/users/${id}`, data),
  delete: (id: string) => api.delete(`/users/${id}`),
  updateStatus: (id: string, status: string) =>
    api.patch(`/users/${id}/status`, { status }),
};

// Employees API
export const employeesApi = {
  getAll: (params?: Record<string, unknown>) =>
    api.get('/employees', { params }),
  getById: (id: string) => api.get(`/employees/${id}`),
  create: (data: Record<string, unknown>) => api.post('/employees', data),
  update: (id: string, data: Record<string, unknown>) =>
    api.put(`/employees/${id}`, data),
  delete: (id: string) => api.delete(`/employees/${id}`),
  getDocuments: (id: string) => api.get(`/employees/${id}/documents`),
  getSalaryHistory: (id: string) => api.get(`/employees/${id}/salary-history`),
  getLeaveBalances: (id: string) => api.get(`/employees/${id}/leave-balances`),
  getOrgChart: (id: string) => api.get(`/employees/${id}/org-chart`),
};

// Departments API
export const departmentsApi = {
  getAll: (params?: Record<string, unknown>) =>
    api.get('/departments', { params }),
  getById: (id: string) => api.get(`/departments/${id}`),
  create: (data: Record<string, unknown>) => api.post('/departments', data),
  update: (id: string, data: Record<string, unknown>) =>
    api.put(`/departments/${id}`, data),
  delete: (id: string) => api.delete(`/departments/${id}`),
  getTree: () => api.get('/departments/tree'),
};

// Attendance API
export const attendanceApi = {
  getAll: (params?: Record<string, unknown>) =>
    api.get('/attendance', { params }),
  clockIn: (data?: Record<string, unknown>) =>
    api.post('/attendance/clock-in', data),
  clockOut: (data?: Record<string, unknown>) =>
    api.post('/attendance/clock-out', data),
  getToday: () => api.get('/attendance/today'),
  getReport: (month?: string) => api.get('/attendance/report', { params: { month } }),
  getMyAttendance: (params?: Record<string, unknown>) =>
    api.get('/attendance/my', { params }),
  bulkUpdate: (data: Record<string, unknown>[]) =>
    api.post('/attendance/bulk', data),
  getSummary: (params?: Record<string, unknown>) =>
    api.get('/attendance/summary', { params }),
};

// Leaves API
export const leavesApi = {
  getTypes: () => api.get('/leaves/types'),
  createType: (data: Record<string, unknown>) =>
    api.post('/leaves/types', data),
  getRequests: (params?: Record<string, unknown>) =>
    api.get('/leaves/requests', { params }),
  getMyRequests: (params?: Record<string, unknown>) =>
    api.get('/leaves/my', { params }),
  createRequest: (data: Record<string, unknown>) =>
    api.post('/leaves', data),
  cancelRequest: (id: string) =>
    api.post(`/leaves/${id}/cancel`),
  approveRequest: (id: string, data?: Record<string, unknown>) =>
    api.post(`/leaves/${id}/approve`, data),
  rejectRequest: (id: string, data?: Record<string, unknown>) =>
    api.post(`/leaves/${id}/reject`, data),
  getBalances: () => api.get('/leaves/my/balances'),
  getCalendar: (params?: Record<string, unknown>) =>
    api.get('/leaves/calendar/view', { params }),
};

// Payroll API
export const payrollApi = {
  getConfig: () => api.get('/payroll/config'),
  updateConfig: (data: Record<string, unknown>) =>
    api.put('/payroll/config', data),
  getSalaryRecords: (params?: Record<string, unknown>) =>
    api.get('/payroll/salary-records', { params }),
  createSalaryRecord: (data: Record<string, unknown>) =>
    api.post('/payroll/salary-records', data),
  getSummary: (year?: number) =>
    api.get('/payroll/summary', { params: { year } }),
  getPayslips: (params?: Record<string, unknown>) =>
    api.get('/payroll/payslips', { params }),
  getMyPayslips: () => api.get('/payroll/payslips/my'),
  generatePayslip: (data: Record<string, unknown>) =>
    api.post('/payroll/payslips', data),
  approvePayslip: (id: string) => api.post(`/payroll/payslips/${id}/approve`),
  payPayslip: (id: string) => api.post(`/payroll/payslips/${id}/pay`),
  getMonthSummary: (month?: string) =>
    api.get('/payroll/month-summary', { params: { month } }),
  runPayroll: (month: string) => api.post('/payroll/runs', { month }),
  downloadPayslipPdf: (id: string) =>
    api.get(`/payroll/payslips/${id}/pdf`, { responseType: 'blob' }),
};


// Performance API
export const performanceApi = {
  getReviews: (params?: Record<string, unknown>) =>
    api.get('/performance/reviews', { params }),
  getMyReviews: (params?: Record<string, unknown>) =>
    api.get('/performance/my-reviews', { params }),
  getReviewById: (id: string) => api.get(`/performance/reviews/${id}`),
  createReview: (data: Record<string, unknown>) =>
    api.post('/performance/reviews', data),
  updateReview: (id: string, data: Record<string, unknown>) =>
    api.put(`/performance/reviews/${id}`, data),
  submitReview: (id: string, data: Record<string, unknown>) =>
    api.post(`/performance/reviews/${id}/submit`, data),
  acknowledgeReview: (id: string, data?: Record<string, unknown>) =>
    api.post(`/performance/reviews/${id}/acknowledge`, data),
  finalizeReview: (id: string) =>
    api.post(`/performance/reviews/${id}/finalize`),
  getGoals: (employeeId: string) => api.get(`/performance/goals/${employeeId}`),
  getStats: () => api.get('/performance/stats'),
  getOverview: () => api.get('/performance/overview'),
  // Reviews I have been asked to write
  getPendingReviews: () => api.get('/performance/pending-reviews'),
  listGoals: (params?: Record<string, unknown>) => api.get('/performance/goals', { params }),
  createGoal: (data: Record<string, unknown>) => api.post('/performance/goals', data),
  updateGoal: (id: string, data: Record<string, unknown>) => api.put(`/performance/goals/${id}`, data),
  deleteGoal: (id: string) => api.delete(`/performance/goals/${id}`),
  getFeedbackToAnswer: () => api.get('/performance/feedback/to-answer'),
  getFeedbackReceived: () => api.get('/performance/feedback/received'),
  getFeedbackRequests: () => api.get('/performance/feedback'),
  requestFeedback: (data: Record<string, unknown>) => api.post('/performance/feedback', data),
  submitFeedback: (id: string, data: Record<string, unknown>) => api.post(`/performance/feedback/${id}/submit`, data),
  cancelFeedback: (id: string) => api.post(`/performance/feedback/${id}/cancel`),
};

// Documents API
export const documentsApi = {
  getAll: (params?: Record<string, unknown>) =>
    api.get('/documents', { params }),
  getById: (id: string) => api.get(`/documents/${id}`),
  upload: (data: FormData) =>
    api.post('/documents', data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  bulkUpload: (data: FormData) =>
    api.post('/documents/bulk', data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  update: (id: string, data: Record<string, unknown>) =>
    api.put(`/documents/${id}`, data),
  delete: (id: string) => api.delete(`/documents/${id}`),
  getMy: (params?: Record<string, unknown>) => api.get('/documents/my', { params }),
  getExpiring: (days?: number) =>
    api.get('/documents/reports/expiring', { params: { days } }),
  getStats: () => api.get('/documents/reports/stats'),
  downloadFile: (id: string) => api.get(`/documents/${id}/file`, { responseType: 'blob' }),
};

// Assets API
export const assetsApi = {
  getMy: () => api.get('/assets/my'),
  getCategories: () => api.get('/assets/categories'),
  createCategory: (data: Record<string, unknown>) =>
    api.post('/assets/categories', data),
  getAll: (params?: Record<string, unknown>) =>
    api.get('/assets', { params }),
  getById: (id: string) => api.get(`/assets/${id}`),
  create: (data: Record<string, unknown>) => api.post('/assets', data),
  update: (id: string, data: Record<string, unknown>) =>
    api.put(`/assets/${id}`, data),
  assign: (id: string, data: Record<string, unknown>) =>
    api.post(`/assets/${id}/assign`, data),
  unassign: (id: string, data?: Record<string, unknown>) =>
    api.post(`/assets/${id}/unassign`, data),
  addMaintenance: (id: string, data: Record<string, unknown>) =>
    api.post(`/assets/${id}/maintenance`, data),
  retire: (id: string, data?: Record<string, unknown>) =>
    api.post(`/assets/${id}/retire`, data),
  getStats: () => api.get('/assets/reports/stats'),
};

// Import API
export const importApi = {
  downloadTemplate: (type: string) =>
    api.get(`/import/templates/${type}`, { responseType: 'blob' }),
  // Uploads the file; the answer holds an importJobId, the columns found and suggested matches.
  previewFile: (data: FormData) =>
    api.post('/import/preview', data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  // Runs an upload that was previewed. The server keeps the file; only its job id is sent.
  executeImport: (data: { importJobId: string; columnMappings?: Record<string, string>; options?: Record<string, unknown> }) =>
    api.post('/import/execute', data),
  getJobs: (params?: Record<string, unknown>) =>
    api.get('/import/jobs', { params }),
  getJobById: (id: string) => api.get(`/import/jobs/${id}`),
};

// Platform owner: customer companies
export const tenantsApi = {
  getAll: (params?: Record<string, unknown>) => api.get('/tenants', { params }),
  getById: (id: string) => api.get(`/tenants/${id}`),
  create: (data: Record<string, unknown>) => api.post('/tenants', data),
  update: (id: string, data: Record<string, unknown>) => api.put(`/tenants/${id}`, data),
  getAdmins: (id: string) => api.get(`/tenants/${id}/admins`),
  addAdmin: (id: string, data: { email: string; firstName: string; lastName: string; password: string }) =>
    api.post(`/tenants/${id}/admins`, data),
  removeAdmin: (id: string, userId: string) => api.delete(`/tenants/${id}/admins/${userId}`),
  getCurrent: () => api.get('/tenants/current'),
  updateCurrentSettings: (data: Record<string, unknown>) => api.put('/tenants/current/settings', data),
};

// Analytics API
export const analyticsApi = {
  getDashboard: () => api.get('/analytics/dashboard'),
  getHrAnalytics: (params?: Record<string, unknown>) =>
    api.get('/analytics/hr', { params }),
  getAttendanceAnalytics: (params?: Record<string, unknown>) =>
    api.get('/analytics/attendance', { params }),
  getPayrollAnalytics: (params?: Record<string, unknown>) =>
    api.get('/analytics/payroll', { params }),
  getInsights: () => api.get('/analytics/ai/insights'),
  askAi: (query: string) =>
    api.post('/analytics/ai/query', { query }),
};

// Announcements API
export const announcementsApi = {
  getPolicies: (params?: Record<string, unknown>) =>
    api.get('/announcements/policies', { params }),
  getPolicyById: (id: string) => api.get(`/announcements/policies/${id}`),
  createPolicy: (data: Record<string, unknown>) =>
    api.post('/announcements/policies', data),
  updatePolicy: (id: string, data: Record<string, unknown>) =>
    api.put(`/announcements/policies/${id}`, data),
  getAnnouncements: (params?: Record<string, unknown>) =>
    api.get('/announcements', { params }),
  createAnnouncement: (data: Record<string, unknown>) =>
    api.post('/announcements', data),
  updateAnnouncement: (id: string, data: Record<string, unknown>) =>
    api.put(`/announcements/${id}`, data),
  acknowledgeAnnouncement: (id: string) =>
    api.post(`/announcements/${id}/acknowledge`),
  deleteAnnouncement: (id: string) => api.delete(`/announcements/${id}`),
  getHolidays: (params?: Record<string, unknown>) =>
    api.get('/announcements/calendar/holidays', { params }),
  createHoliday: (data: Record<string, unknown>) =>
    api.post('/announcements/calendar/holidays', data),
  deleteHoliday: (id: string) => api.delete(`/announcements/calendar/holidays/${id}`),
};

// Workflows API
export const workflowsApi = {
  getAll: (params?: Record<string, unknown>) =>
    api.get('/workflows', { params }),
  getById: (id: string) => api.get(`/workflows/${id}`),
  create: (data: Record<string, unknown>) => api.post('/workflows', data),
  getMy: (params?: Record<string, unknown>) =>
    api.get('/workflows/my', { params }),
  getMyApprovals: (params?: Record<string, unknown>) =>
    api.get('/workflows/pending', { params }),
  approve: (id: string, data?: Record<string, unknown>) =>
    api.post(`/workflows/${id}/approve`, data),
  reject: (id: string, data?: Record<string, unknown>) =>
    api.post(`/workflows/${id}/reject`, data),
  cancel: (id: string) => api.post(`/workflows/${id}/cancel`),
};

// Audit API
export const auditApi = {
  getLogs: (params?: Record<string, unknown>) =>
    api.get('/audit', { params }),
  getSummary: (days?: number) => api.get('/audit/reports/summary', { params: { days } }),
  getSecurityReport: (params?: Record<string, unknown>) =>
    api.get('/audit/reports/security', { params }),
  getNotifications: (params?: Record<string, unknown>) =>
    api.get('/audit/notifications', { params }),
  markNotificationRead: (id: string) =>
    api.post(`/audit/notifications/${id}/read`),
  getUnreadCount: () => api.get('/audit/notifications/unread-count'),
  markAllNotificationsRead: () =>
    api.post('/audit/notifications/read-all'),
  exportLogs: (params?: Record<string, unknown>) =>
    api.get('/audit/reports/export', { params, responseType: 'blob' }),
};

// Integrations API
export const integrationsApi = {
  getAll: () => api.get('/integrations'),
  getById: (id: string) => api.get(`/integrations/${id}`),
  create: (data: Record<string, unknown>) => api.post('/integrations', data),
  update: (id: string, data: Record<string, unknown>) =>
    api.put(`/integrations/${id}`, data),
  delete: (id: string) => api.delete(`/integrations/${id}`),
  testConnection: (id: string) =>
    api.post(`/integrations/${id}/test`),
  sync: (id: string, data?: Record<string, unknown>) =>
    api.post(`/integrations/${id}/sync`, data),
  getSyncLogs: (id: string, params?: Record<string, unknown>) =>
    api.get(`/integrations/${id}/logs`, { params }),
};

export default api;
