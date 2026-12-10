import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import type { PortalRole, User } from '../types';
import { apiRequest, getStoredToken, setStoredToken } from '../services/api';

// Demo credentials reference for UI auto-fill helpers
export const DEMO_USERS = {
  victim: { id: 'V001', email: 'priya.sharma@demo.com', password: 'demo123', name: 'Priya Sharma', role: 'victim' as PortalRole, phone: '+91-9876543210' },
  volunteer: { id: 'VOL001', email: 'arjun.kumar@demo.com', password: 'demo123', name: 'Arjun Kumar', role: 'volunteer' as PortalRole, phone: '+91-9876543211' },
  authority: { id: 'AUTH001', email: 'collector@district.gov.in', password: 'admin123', name: 'District Collector Raj Patel', role: 'authority' as PortalRole, phone: '+91-9876543212' },
  donor: { id: 'D001', email: 'helpinghand@example.com', password: 'demo123', name: 'Helping Hand Foundation', role: 'donor' as PortalRole, phone: '+91-9876543213' },
};

interface AuthResponse {
  user: User;
  token: string;
}

interface AuthContextType {
  currentUser: User | null;
  authLoading: boolean;
  login: (email: string, password: string, role?: PortalRole) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  register: (data: Record<string, unknown>, role: PortalRole) => Promise<{ success: boolean; error?: string }>;
  updateProfile: (updates: Partial<User>) => Promise<User>;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(() => Boolean(getStoredToken()));

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthLoading(false);
      return;
    }

    let cancelled = false;
    apiRequest<{ user: User }>('/auth/me')
      .then((res) => {
        if (!cancelled) {
          setCurrentUser(res.user);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStoredToken(null);
          setCurrentUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setAuthLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = async (email: string, password: string, role?: PortalRole) => {
    const data = await apiRequest<AuthResponse>('/auth/login', {
      method: 'POST',
      body: { email, password, role },
      token: null,
    });
    setStoredToken(data.token);
    setCurrentUser(data.user);
    return { success: true };
  };

  const logout = () => {
    setStoredToken(null);
    setCurrentUser(null);
  };

  const register = async (data: Record<string, unknown>, role: PortalRole) => {
    const res = await apiRequest<AuthResponse>('/auth/register', {
      method: 'POST',
      body: { ...data, role },
      token: null,
    });
    setStoredToken(res.token);
    setCurrentUser(res.user);
    return { success: true };
  };

  const updateProfile = async (updates: Partial<User>) => {
    const updated = await apiRequest<User>('/users/profile', {
      method: 'PUT',
      body: updates,
    });
    setCurrentUser(updated);
    return updated;
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        authLoading,
        login,
        logout,
        register,
        updateProfile,
        isAuthenticated: !!currentUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
