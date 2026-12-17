import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { authApi } from '@/lib/api';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: {
    id: string;
    name: string;
    permissions: string[];
  };
  employee?: {
    id: string;
    employeeNumber?: string;
    departmentId?: string;
    designationId?: string;
  };
  tenantId: string;
  status: string;
  avatar?: string;
}

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  // Set when the same email and password work at more than one company
  companyChoices: Array<{ tenantId: string; name: string }> | null;

  // Actions
  login: (email: string, password: string, tenantId?: string) => Promise<void>;
  logout: () => Promise<void>;
  register: (data: { email: string; password: string; firstName: string; lastName: string }) => Promise<string | undefined>;
  refreshAuth: () => Promise<void>;
  updateProfile: (data: Partial<User>) => Promise<void>;
  clearError: () => void;
  setUser: (user: User) => void;
  hasPermission: (permission: string) => boolean;
  hasAnyPermission: (permissions: string[]) => boolean;
  hasAllPermissions: (permissions: string[]) => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,
      companyChoices: null,

      login: async (email: string, password: string, tenantId?: string) => {
        set({ isLoading: true, error: null, companyChoices: null });
        try {
          const response = await authApi.login(email, password, tenantId);
          const { user, accessToken, refreshToken } = response.data;

          // Store tokens in localStorage for API interceptor
          localStorage.setItem('accessToken', accessToken);
          localStorage.setItem('refreshToken', refreshToken);
          localStorage.setItem('tenantId', user.tenantId);

          set({
            user,
            accessToken,
            refreshToken,
            isAuthenticated: true,
            isLoading: false,
            error: null,
          });
        } catch (error: unknown) {
          const err = error as { response?: { status?: number; data?: { message?: string; error?: string; code?: string; companies?: Array<{ tenantId: string; name: string }> } } };
          if (err.response?.status === 409 && err.response.data?.code === 'CHOOSE_COMPANY') {
            set({ isLoading: false, error: null, companyChoices: err.response.data.companies || [] });
            throw error;
          }
          set({
            isLoading: false,
            error: err.response?.data?.error || err.response?.data?.message || 'Login failed',
          });
          throw error;
        }
      },

      logout: async () => {
        set({ isLoading: true });
        try {
          await authApi.logout();
        } catch {
          // Ignore logout errors
        } finally {
          // Clear storage
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
          localStorage.removeItem('tenantId');
          localStorage.removeItem('user');

          set({
            user: null,
            accessToken: null,
            refreshToken: null,
            isAuthenticated: false,
            isLoading: false,
            error: null,
          });
        }
      },

      register: async (data) => {
        set({ isLoading: true, error: null });
        try {
          const response = await authApi.register(data);
          set({ isLoading: false });
          return response.data?.message as string | undefined;
        } catch (error: unknown) {
          const err = error as { response?: { data?: { message?: string; error?: string } } };
          set({
            isLoading: false,
            error: err.response?.data?.error || err.response?.data?.message || 'Registration failed',
          });
          throw error;
        }
      },

      refreshAuth: async () => {
        const { refreshToken } = get();
        if (!refreshToken) return;

        try {
          const response = await authApi.refreshToken(refreshToken);
          const { accessToken: newAccessToken, refreshToken: newRefreshToken, user } = response.data;

          localStorage.setItem('accessToken', newAccessToken);
          localStorage.setItem('refreshToken', newRefreshToken);

          set({
            accessToken: newAccessToken,
            refreshToken: newRefreshToken,
            user,
            isAuthenticated: true,
          });
        } catch {
          // Refresh failed, logout
          get().logout();
        }
      },

      updateProfile: async (data) => {
        set({ isLoading: true, error: null });
        try {
          const response = await authApi.updateProfile(data);
          set({
            user: response.data.user,
            isLoading: false,
          });
        } catch (error: unknown) {
          const err = error as { response?: { data?: { message?: string; error?: string } } };
          set({
            isLoading: false,
            error: err.response?.data?.error || err.response?.data?.message || 'Update failed',
          });
          throw error;
        }
      },

      clearError: () => set({ error: null }),

      setUser: (user) => set({ user }),

      hasPermission: (permission: string) => {
        const { user } = get();
        if (!user?.role?.permissions) return false;
        return user.role.permissions.includes(permission);
      },

      hasAnyPermission: (permissions: string[]) => {
        const { user } = get();
        if (!user?.role?.permissions) return false;
        return permissions.some((p) => user.role.permissions.includes(p));
      },

      hasAllPermissions: (permissions: string[]) => {
        const { user } = get();
        if (!user?.role?.permissions) return false;
        return permissions.every((p) => user.role.permissions.includes(p));
      },
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        user: state.user,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);

// Selectors for common checks
export const selectIsAdmin = (state: AuthState) =>
  state.user?.role?.name === 'Super Admin';

export const selectIsHrManager = (state: AuthState) =>
  state.user?.role?.name === 'HR Manager' || selectIsAdmin(state);

export const selectCanManageEmployees = (state: AuthState) =>
  state.hasAnyPermission(['employees:write', 'employees:manage']);

export const selectCanApproveLeaves = (state: AuthState) =>
  state.hasPermission('leaves:approve');

export const selectCanProcessPayroll = (state: AuthState) =>
  state.hasPermission('payroll:process');
