import React, { createContext, useContext, useReducer, useEffect, useState, useCallback, ReactNode } from 'react';
import type {
  AppState,
  Incident,
  VolunteerProfile,
  InventoryItem,
  Donation,
  VolunteerAssignment,
  AuditEntry,
  Distribution,
  Announcement,
  NotificationItem,
} from '../types';
import { apiRequest, getStoredToken } from '../services/api';
import { useAuth } from './AuthContext';

const emptyState: AppState = {
  incidents: [],
  volunteers: [],
  inventory: [],
  donations: [],
  facilities: [],
  ngos: [],
  announcements: [],
  distributions: [],
  assignments: [],
  auditLog: [],
  notifications: [],
};

type Action =
  | { type: 'SET_STATE'; payload: AppState }
  | { type: 'RESET_STATE' }
  | { type: 'UPDATE_INCIDENT'; payload: Incident }
  | { type: 'ADD_INCIDENT'; payload: Incident }
  | { type: 'UPDATE_VOLUNTEER'; payload: VolunteerProfile }
  | { type: 'UPDATE_INVENTORY'; payload: InventoryItem }
  | { type: 'ADD_INVENTORY'; payload: InventoryItem }
  | { type: 'UPDATE_DONATION'; payload: Donation }
  | { type: 'ADD_DONATION'; payload: Donation }
  | { type: 'UPDATE_DISTRIBUTION'; payload: Distribution }
  | { type: 'UPDATE_ASSIGNMENT'; payload: VolunteerAssignment }
  | { type: 'ADD_ASSIGNMENT'; payload: VolunteerAssignment }
  | { type: 'ADD_ANNOUNCEMENT'; payload: Announcement }
  | { type: 'DELETE_ANNOUNCEMENT'; payload: string }
  | { type: 'SET_NOTIFICATIONS'; payload: NotificationItem[] }
  | { type: 'ADD_AUDIT_ENTRY'; payload: AuditEntry };

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'SET_STATE':
      return action.payload;
    case 'RESET_STATE':
      return emptyState;
    case 'UPDATE_INCIDENT':
      return {
        ...state,
        incidents: state.incidents.map((i) => (i.id === action.payload.id ? action.payload : i)),
      };
    case 'ADD_INCIDENT':
      return { ...state, incidents: [action.payload, ...state.incidents] };
    case 'UPDATE_VOLUNTEER':
      return {
        ...state,
        volunteers: state.volunteers.map((v) => (v.id === action.payload.id ? action.payload : v)),
      };
    case 'UPDATE_INVENTORY': {
      const exists = state.inventory.some((i) => i.id === action.payload.id);
      return {
        ...state,
        inventory: exists
          ? state.inventory.map((i) => (i.id === action.payload.id ? action.payload : i))
          : [action.payload, ...state.inventory],
      };
    }
    case 'ADD_INVENTORY':
      return { ...state, inventory: [action.payload, ...state.inventory] };
    case 'UPDATE_DONATION':
      return {
        ...state,
        donations: state.donations.map((d) => (d.id === action.payload.id ? action.payload : d)),
      };
    case 'ADD_DONATION':
      return { ...state, donations: [action.payload, ...state.donations] };
    case 'UPDATE_DISTRIBUTION':
      return {
        ...state,
        distributions: state.distributions.map((d) => (d.id === action.payload.id ? action.payload : d)),
      };
    case 'UPDATE_ASSIGNMENT':
      return {
        ...state,
        assignments: state.assignments.map((a) => (a.id === action.payload.id ? action.payload : a)),
      };
    case 'ADD_ASSIGNMENT':
      return { ...state, assignments: [action.payload, ...state.assignments] };
    case 'ADD_ANNOUNCEMENT':
      return { ...state, announcements: [action.payload, ...state.announcements] };
    case 'DELETE_ANNOUNCEMENT':
      return {
        ...state,
        announcements: state.announcements.filter((a) => a.id !== action.payload),
      };
    case 'SET_NOTIFICATIONS':
      return { ...state, notifications: action.payload };
    case 'ADD_AUDIT_ENTRY':
      return { ...state, auditLog: [action.payload, ...state.auditLog] };
    default:
      return state;
  }
}

interface AppContextType {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  loading: boolean;
  error: string | null;
  refreshData: () => Promise<void>;
  submitIncident: (payload: Record<string, unknown>) => Promise<Incident>;
  updateIncident: (id: string, updates: Record<string, unknown>) => Promise<Incident>;
  addIncidentNote: (id: string, note: string) => Promise<Incident>;
  toggleVolunteerAvailability: (id: string, availability?: boolean) => Promise<VolunteerProfile>;
  verifyVolunteerCredential: (id: string, credentialType: 'identity' | 'skills' | 'certificates') => Promise<VolunteerProfile>;
  createAssignment: (payload: Record<string, unknown>) => Promise<VolunteerAssignment>;
  updateAssignmentStatus: (
    id: string,
    payload: { status: VolunteerAssignment['status']; progressNotes?: string; deliveredUnits?: number }
  ) => Promise<VolunteerAssignment>;
  submitDonation: (payload: Record<string, unknown>) => Promise<Donation>;
  inspectDonation: (
    id: string,
    payload: { approved: boolean; inspectionNotes?: string }
  ) => Promise<Donation>;
  addInventoryStock: (payload: Record<string, unknown>) => Promise<InventoryItem>;
  allocateInventoryStock: (
    inventoryId: string,
    payload: { incidentId: string; quantity: number }
  ) => Promise<void>;
  confirmDistributionDelivery: (id: string, deliveredQuantity: number) => Promise<Distribution>;
  createAnnouncement: (payload: Record<string, unknown>) => Promise<Announcement>;
  deleteAnnouncement: (id: string) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, currentUser } = useAuth();
  const [state, dispatch] = useReducer(reducer, emptyState);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    if (!isAuthenticated) {
      dispatch({ type: 'RESET_STATE' });
      return;
    }
    const token = getStoredToken();
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<AppState>('/operations/bootstrap', { token });
      if (getStoredToken() !== token) return;
      dispatch({ type: 'SET_STATE', payload: data });
    } catch (err: any) {
      if (getStoredToken() !== token) return;
      setError(err?.message || 'Failed to load ReliefLink operational data.');
    } finally {
      if (getStoredToken() === token) setLoading(false);
    }
  }, [isAuthenticated, currentUser?.id]);

  useEffect(() => {
    if (isAuthenticated && currentUser) {
      dispatch({ type: 'RESET_STATE' });
      refreshData();
      // Refresh on returning to this browser tab after another portal makes changes.
      const onFocus = () => { void refreshData(); };
      window.addEventListener('focus', onFocus);
      return () => window.removeEventListener('focus', onFocus);
    } else {
      dispatch({ type: 'RESET_STATE' });
    }
  }, [isAuthenticated, currentUser?.id, refreshData]);

  const submitIncident = async (payload: Record<string, unknown>) => {
    const created = await apiRequest<Incident>('/reports', {
      method: 'POST',
      body: payload,
    });
    dispatch({ type: 'ADD_INCIDENT', payload: created });
    return created;
  };

  const updateIncident = async (id: string, updates: Record<string, unknown>) => {
    const updated = await apiRequest<Incident>(`/reports/${id}`, {
      method: 'PATCH',
      body: updates,
    });
    dispatch({ type: 'UPDATE_INCIDENT', payload: updated });
    return updated;
  };

  const addIncidentNote = async (id: string, note: string) => {
    const updated = await apiRequest<Incident>(`/reports/${id}/notes`, {
      method: 'POST',
      body: { note },
    });
    dispatch({ type: 'UPDATE_INCIDENT', payload: updated });
    return updated;
  };

  const toggleVolunteerAvailability = async (id: string, availability?: boolean) => {
    const updated = await apiRequest<VolunteerProfile>(`/volunteers/${id}/availability`, {
      method: 'PATCH',
      body: availability !== undefined ? { availability } : {},
    });
    dispatch({ type: 'UPDATE_VOLUNTEER', payload: updated });
    return updated;
  };

  const verifyVolunteerCredential = async (
    id: string,
    credentialType: 'identity' | 'skills' | 'certificates'
  ) => {
    const updated = await apiRequest<VolunteerProfile>(`/volunteers/${id}/verify`, {
      method: 'PATCH',
      body: { credentialType },
    });
    dispatch({ type: 'UPDATE_VOLUNTEER', payload: updated });
    return updated;
  };

  const createAssignment = async (payload: Record<string, unknown>) => {
    const created = await apiRequest<VolunteerAssignment>('/assignments', {
      method: 'POST',
      body: payload,
    });
    dispatch({ type: 'ADD_ASSIGNMENT', payload: created });
    await refreshData();
    return created;
  };

  const updateAssignmentStatus = async (
    id: string,
    payload: { status: VolunteerAssignment['status']; progressNotes?: string; deliveredUnits?: number }
  ) => {
    const res = await apiRequest<{ assignment: VolunteerAssignment; updatedIncident?: Incident | null }>(
      `/assignments/${id}/status`,
      {
        method: 'PATCH',
        body: payload,
      }
    );
    dispatch({ type: 'UPDATE_ASSIGNMENT', payload: res.assignment });
    if (res.updatedIncident) {
      dispatch({ type: 'UPDATE_INCIDENT', payload: res.updatedIncident });
    }
    return res.assignment;
  };

  const submitDonation = async (payload: Record<string, unknown>) => {
    const created = await apiRequest<Donation>('/donations', {
      method: 'POST',
      body: payload,
    });
    dispatch({ type: 'ADD_DONATION', payload: created });
    return created;
  };

  const inspectDonation = async (
    id: string,
    payload: { approved: boolean; inspectionNotes?: string }
  ) => {
    const res = await apiRequest<{ donation: Donation; addedInventory?: InventoryItem[] }>(
      `/donations/${id}/status`,
      {
        method: 'PATCH',
        body: payload,
      }
    );
    dispatch({ type: 'UPDATE_DONATION', payload: res.donation });
    if (res.addedInventory) {
      res.addedInventory.forEach((item) => dispatch({ type: 'ADD_INVENTORY', payload: item }));
    }
    return res.donation;
  };

  const addInventoryStock = async (payload: Record<string, unknown>) => {
    const created = await apiRequest<InventoryItem>('/inventory', {
      method: 'POST',
      body: payload,
    });
    dispatch({ type: 'ADD_INVENTORY', payload: created });
    return created;
  };

  const allocateInventoryStock = async (
    inventoryId: string,
    payload: { incidentId: string; quantity: number }
  ) => {
    const res = await apiRequest<{ inventoryItem: InventoryItem; incident: Incident }>(
      `/inventory/${inventoryId}/allocate`,
      {
        method: 'POST',
        body: payload,
      }
    );
    dispatch({ type: 'UPDATE_INVENTORY', payload: res.inventoryItem });
    dispatch({ type: 'UPDATE_INCIDENT', payload: res.incident });
  };

  const confirmDistributionDelivery = async (id: string, deliveredQuantity: number) => {
    const updated = await apiRequest<Distribution>(`/distributions/${id}/deliver`, {
      method: 'PATCH',
      body: { deliveredQuantity },
    });
    dispatch({ type: 'UPDATE_DISTRIBUTION', payload: updated });
    return updated;
  };

  const createAnnouncement = async (payload: Record<string, unknown>) => {
    const created = await apiRequest<Announcement>('/announcements', {
      method: 'POST',
      body: payload,
    });
    dispatch({ type: 'ADD_ANNOUNCEMENT', payload: created });
    return created;
  };

  const deleteAnnouncement = async (id: string) => {
    await apiRequest(`/announcements/${id}`, { method: 'DELETE' });
    dispatch({ type: 'DELETE_ANNOUNCEMENT', payload: id });
  };

  const markNotificationRead = async (id: string) => {
    await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    dispatch({
      type: 'SET_NOTIFICATIONS',
      payload: (state.notifications || []).map((n) => (n.id === id ? { ...n, read: true } : n)),
    });
  };

  const markAllNotificationsRead = async () => {
    await apiRequest('/notifications/read-all', { method: 'PATCH' });
    dispatch({
      type: 'SET_NOTIFICATIONS',
      payload: (state.notifications || []).map((n) => ({ ...n, read: true })),
    });
  };

  return (
    <AppContext.Provider
      value={{
        state,
        dispatch,
        loading,
        error,
        refreshData,
        submitIncident,
        updateIncident,
        addIncidentNote,
        toggleVolunteerAvailability,
        verifyVolunteerCredential,
        createAssignment,
        updateAssignmentStatus,
        submitDonation,
        inspectDonation,
        addInventoryStock,
        allocateInventoryStock,
        confirmDistributionDelivery,
        createAnnouncement,
        deleteAnnouncement,
        markNotificationRead,
        markAllNotificationsRead,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppState() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppState must be used within AppProvider');
  return ctx;
}
