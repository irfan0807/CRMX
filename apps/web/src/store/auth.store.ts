import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { authApi, clearSession } from '@/lib/api';
import { grantsPermission } from '@/lib/permissions';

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
  /** Reads the person's role and permissions again, in case an admin changed them. */
  reloadUser: () => Promise<void>;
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
          clearSession();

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

      reloadUser: async () => {
        try {
          const { data } = await authApi.getProfile();
          if (data?.id && get().isAuthenticated) set({ user: { ...get().user, ...data } });
        } catch {
          // Offline or signed out; the saved copy stays until the next request decides.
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

      hasPermission: (permission: string) => grantsPermission(get().user?.role?.permissions, permission),

      hasAnyPermission: (permissions: string[]) => permissions.some((p) => get().hasPermission(p)),

      hasAllPermissions: (permissions: string[]) => permissions.every((p) => get().hasPermission(p)),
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
