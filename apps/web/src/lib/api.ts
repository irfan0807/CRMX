import axios, { AxiosError, AxiosInstance, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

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

// Response interceptor
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as AxiosRequestConfig & { _retry?: boolean };

    // Handle 401 Unauthorized
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;

      try {
        // Try to refresh the token
        const refreshToken = localStorage.getItem('refreshToken');
        if (refreshToken) {
          const response = await axios.post(`${API_BASE_URL}/api/v1/auth/refresh`, {
            refreshToken,
          });

          const { accessToken, refreshToken: newRefreshToken } = response.data;
          localStorage.setItem('accessToken', accessToken);
          localStorage.setItem('refreshToken', newRefreshToken);

          // Retry the original request with new token
          if (originalRequest.headers) {
            originalRequest.headers.Authorization = `Bearer ${accessToken}`;
          }
          return api(originalRequest);
        }
      } catch (refreshError) {
        // Refresh failed, clear tokens and redirect to login
        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('user');
        
        if (typeof window !== 'undefined') {
          window.location.href = '/login';
        }
        return Promise.reject(refreshError);
      }
    }

    // Handle other errors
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
  login: (email: string, password: string) =>
    api.post('/auth/login', { email, password }),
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
  getProfile: () => api.get('/auth/profile'),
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
    api.patch(`/users/${id}`, data),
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
    api.patch(`/employees/${id}`, data),
  delete: (id: string) => api.delete(`/employees/${id}`),
  getDocuments: (id: string) => api.get(`/employees/${id}/documents`),
  getSalaryHistory: (id: string) => api.get(`/employees/${id}/salary-history`),
  getLeaveBalances: (id: string) => api.get(`/employees/${id}/leave-balances`),
  getOrgChart: () => api.get('/employees/org-chart'),
};

// Departments API
export const departmentsApi = {
  getAll: (params?: Record<string, unknown>) =>
    api.get('/departments', { params }),
  getById: (id: string) => api.get(`/departments/${id}`),
  create: (data: Record<string, unknown>) => api.post('/departments', data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/departments/${id}`, data),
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
  getMyAttendance: (params?: Record<string, unknown>) =>
    api.get('/attendance/me', { params }),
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
  updateType: (id: string, data: Record<string, unknown>) =>
    api.patch(`/leaves/types/${id}`, data),
  getRequests: (params?: Record<string, unknown>) =>
    api.get('/leaves/requests', { params }),
  getMyRequests: (params?: Record<string, unknown>) =>
    api.get('/leaves/requests/me', { params }),
  createRequest: (data: Record<string, unknown>) =>
    api.post('/leaves/requests', data),
  updateRequest: (id: string, data: Record<string, unknown>) =>
    api.patch(`/leaves/requests/${id}`, data),
  cancelRequest: (id: string) =>
    api.post(`/leaves/requests/${id}/cancel`),
  approveRequest: (id: string, data?: Record<string, unknown>) =>
    api.post(`/leaves/requests/${id}/approve`, data),
  rejectRequest: (id: string, data?: Record<string, unknown>) =>
    api.post(`/leaves/requests/${id}/reject`, data),
  getBalances: (employeeId?: string) =>
    api.get('/leaves/balances', { params: { employeeId } }),
  getCalendar: (params?: Record<string, unknown>) =>
    api.get('/leaves/calendar', { params }),
};

// Payroll API
export const payrollApi = {
  getConfig: () => api.get('/payroll/config'),
  updateConfig: (data: Record<string, unknown>) =>
    api.patch('/payroll/config', data),
  getTaxRules: () => api.get('/payroll/tax-rules'),
  createTaxRule: (data: Record<string, unknown>) =>
    api.post('/payroll/tax-rules', data),
  getSalaryRecords: (params?: Record<string, unknown>) =>
    api.get('/payroll/salary-records', { params }),
  createSalaryRecord: (data: Record<string, unknown>) =>
    api.post('/payroll/salary-records', data),
  updateSalaryRecord: (id: string, data: Record<string, unknown>) =>
    api.patch(`/payroll/salary-records/${id}`, data),
  getPayrollRuns: (params?: Record<string, unknown>) =>
    api.get('/payroll/runs', { params }),
  createPayrollRun: (data: Record<string, unknown>) =>
    api.post('/payroll/runs', data),
  processPayrollRun: (id: string) =>
    api.post(`/payroll/runs/${id}/process`),
  approvePayrollRun: (id: string) =>
    api.post(`/payroll/runs/${id}/approve`),
  getPayslips: (params?: Record<string, unknown>) =>
    api.get('/payroll/payslips', { params }),
  getMyPayslips: () => api.get('/payroll/payslips/me'),
  downloadPayslip: (id: string) =>
    api.get(`/payroll/payslips/${id}/download`, { responseType: 'blob' }),
};

// Performance API
export const performanceApi = {
  getReviews: (params?: Record<string, unknown>) =>
    api.get('/performance/reviews', { params }),
  getMyReviews: (params?: Record<string, unknown>) =>
    api.get('/performance/reviews/me', { params }),
  getReviewById: (id: string) => api.get(`/performance/reviews/${id}`),
  createReview: (data: Record<string, unknown>) =>
    api.post('/performance/reviews', data),
  updateReview: (id: string, data: Record<string, unknown>) =>
    api.patch(`/performance/reviews/${id}`, data),
  submitReview: (id: string) =>
    api.post(`/performance/reviews/${id}/submit`),
  acknowledgeReview: (id: string, data?: Record<string, unknown>) =>
    api.post(`/performance/reviews/${id}/acknowledge`, data),
  finalizeReview: (id: string) =>
    api.post(`/performance/reviews/${id}/finalize`),
  getGoals: (params?: Record<string, unknown>) =>
    api.get('/performance/goals', { params }),
  createGoal: (data: Record<string, unknown>) =>
    api.post('/performance/goals', data),
  updateGoal: (id: string, data: Record<string, unknown>) =>
    api.patch(`/performance/goals/${id}`, data),
};

// Documents API
export const documentsApi = {
  getAll: (params?: Record<string, unknown>) =>
    api.get('/documents', { params }),
  getById: (id: string) => api.get(`/documents/${id}`),
  upload: (data: FormData) =>
    api.post('/documents/upload', data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  bulkUpload: (data: FormData) =>
    api.post('/documents/bulk-upload', data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/documents/${id}`, data),
  delete: (id: string) => api.delete(`/documents/${id}`),
  download: (id: string) =>
    api.get(`/documents/${id}/download`, { responseType: 'blob' }),
  getCategories: () => api.get('/documents/categories'),
  getExpiring: (days?: number) =>
    api.get('/documents/expiring', { params: { days } }),
};

// Assets API
export const assetsApi = {
  getCategories: () => api.get('/assets/categories'),
  createCategory: (data: Record<string, unknown>) =>
    api.post('/assets/categories', data),
  getAll: (params?: Record<string, unknown>) =>
    api.get('/assets', { params }),
  getById: (id: string) => api.get(`/assets/${id}`),
  create: (data: Record<string, unknown>) => api.post('/assets', data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/assets/${id}`, data),
  delete: (id: string) => api.delete(`/assets/${id}`),
  assign: (id: string, data: Record<string, unknown>) =>
    api.post(`/assets/${id}/assign`, data),
  unassign: (id: string, data?: Record<string, unknown>) =>
    api.post(`/assets/${id}/unassign`, data),
  addMaintenance: (id: string, data: Record<string, unknown>) =>
    api.post(`/assets/${id}/maintenance`, data),
  retire: (id: string, data?: Record<string, unknown>) =>
    api.post(`/assets/${id}/retire`, data),
};

// Import API
export const importApi = {
  getTemplates: () => api.get('/import/templates'),
  downloadTemplate: (type: string) =>
    api.get(`/import/templates/${type}/download`, { responseType: 'blob' }),
  uploadFile: (data: FormData) =>
    api.post('/import/upload', data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  previewFile: (jobId: string) => api.get(`/import/${jobId}/preview`),
  confirmImport: (jobId: string, data?: Record<string, unknown>) =>
    api.post(`/import/${jobId}/confirm`, data),
  getJobs: (params?: Record<string, unknown>) =>
    api.get('/import/jobs', { params }),
  getJobById: (id: string) => api.get(`/import/jobs/${id}`),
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
  getInsights: () => api.get('/analytics/insights'),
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
    api.patch(`/announcements/policies/${id}`, data),
  acknowledgePolicy: (id: string) =>
    api.post(`/announcements/policies/${id}/acknowledge`),
  getAnnouncements: (params?: Record<string, unknown>) =>
    api.get('/announcements', { params }),
  createAnnouncement: (data: Record<string, unknown>) =>
    api.post('/announcements', data),
  updateAnnouncement: (id: string, data: Record<string, unknown>) =>
    api.patch(`/announcements/${id}`, data),
  deleteAnnouncement: (id: string) => api.delete(`/announcements/${id}`),
  getHolidays: (params?: Record<string, unknown>) =>
    api.get('/announcements/holidays', { params }),
  createHoliday: (data: Record<string, unknown>) =>
    api.post('/announcements/holidays', data),
};

// Workflows API
export const workflowsApi = {
  getAll: (params?: Record<string, unknown>) =>
    api.get('/workflows', { params }),
  getById: (id: string) => api.get(`/workflows/${id}`),
  create: (data: Record<string, unknown>) => api.post('/workflows', data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/workflows/${id}`, data),
  delete: (id: string) => api.delete(`/workflows/${id}`),
  getMyApprovals: (params?: Record<string, unknown>) =>
    api.get('/workflows/approvals/me', { params }),
  approve: (approvalId: string, data?: Record<string, unknown>) =>
    api.post(`/workflows/approvals/${approvalId}/approve`, data),
  reject: (approvalId: string, data?: Record<string, unknown>) =>
    api.post(`/workflows/approvals/${approvalId}/reject`, data),
};

// Audit API
export const auditApi = {
  getLogs: (params?: Record<string, unknown>) =>
    api.get('/audit/logs', { params }),
  getSecurityReport: (params?: Record<string, unknown>) =>
    api.get('/audit/security-report', { params }),
  getNotifications: (params?: Record<string, unknown>) =>
    api.get('/audit/notifications', { params }),
  markNotificationRead: (id: string) =>
    api.patch(`/audit/notifications/${id}/read`),
  markAllNotificationsRead: () =>
    api.post('/audit/notifications/read-all'),
  exportLogs: (params?: Record<string, unknown>) =>
    api.get('/audit/export', { params, responseType: 'blob' }),
};

// Integrations API
export const integrationsApi = {
  getAll: () => api.get('/integrations'),
  getById: (id: string) => api.get(`/integrations/${id}`),
  create: (data: Record<string, unknown>) => api.post('/integrations', data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/integrations/${id}`, data),
  delete: (id: string) => api.delete(`/integrations/${id}`),
  testConnection: (id: string) =>
    api.post(`/integrations/${id}/test`),
  sync: (id: string, data?: Record<string, unknown>) =>
    api.post(`/integrations/${id}/sync`, data),
  getSyncLogs: (id: string, params?: Record<string, unknown>) =>
    api.get(`/integrations/${id}/logs`, { params }),
};

export default api;
