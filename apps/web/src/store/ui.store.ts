import { create } from 'zustand';

interface UIState {
  // Sidebar
  sidebarOpen: boolean;
  sidebarCollapsed: boolean;
  
  // Modals
  activeModal: string | null;
  modalData: Record<string, unknown> | null;
  
  // Notifications
  unreadNotifications: number;
  
  // Loading states
  globalLoading: boolean;
  loadingMessage: string | null;
  
  // Theme
  theme: 'light' | 'dark' | 'system';
  
  // Actions
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  openModal: (modalId: string, data?: Record<string, unknown>) => void;
  closeModal: () => void;
  setUnreadNotifications: (count: number) => void;
  setGlobalLoading: (loading: boolean, message?: string) => void;
  setTheme: (theme: 'light' | 'dark' | 'system') => void;
}

export const useUIStore = create<UIState>((set) => ({
  // Initial state
  // On phones the sidebar is a drawer that starts closed.
  sidebarOpen: false,
  sidebarCollapsed: false,
  activeModal: null,
  modalData: null,
  unreadNotifications: 0,
  globalLoading: false,
  loadingMessage: null,
  theme: 'system',

  // Actions
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  
  openModal: (modalId, data) =>
    set({ activeModal: modalId, modalData: data || null }),
  
  closeModal: () => set({ activeModal: null, modalData: null }),
  
  setUnreadNotifications: (count) => set({ unreadNotifications: count }),
  
  setGlobalLoading: (loading, message) =>
    set({ globalLoading: loading, loadingMessage: message || null }),
  
  setTheme: (theme) => set({ theme }),
}));
