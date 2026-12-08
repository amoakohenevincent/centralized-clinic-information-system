import React, { createContext, useContext, useState, useCallback } from 'react';
import { api, setAuthToken } from '../services/api';
import { AuthUser, PatientRecord } from '../types/ccis';

interface RegisterPayload {
  email: string;
  password: string;
  legalName: string;
  preferredName?: string;
  dateOfBirth: string;
  gender: 'Male' | 'Female' | 'Other' | 'Prefer not to say';
  phone: string;
  address: string;
  campusId: string;
  category: 'STUDENT' | 'STAFF';
  emergencyContactName: string;
  emergencyContactPhone: string;
  bloodGroup?: string;
  allergies?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  patient: PatientRecord | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  registerPatient: (payload: RegisterPayload) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [patient, setPatient] = useState<PatientRecord | null>(null);

  const refreshProfile = useCallback(async () => {
    const res = await api.get<{ user: AuthUser; patient: PatientRecord | null }>('/auth/me');
    setUser(res.data.user);
    setPatient(res.data.patient);
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<AuthUser> => {
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/login', {
      email,
      password,
    });
    setAuthToken(res.data.token);
    setUser(res.data.user);
    try {
      const me = await api.get<{ user: AuthUser; patient: PatientRecord | null }>('/auth/me');
      setUser(me.data.user);
      setPatient(me.data.patient);
      return me.data.user;
    } catch {
      return res.data.user;
    }
  }, []);

  const registerPatient = useCallback(async (payload: RegisterPayload): Promise<AuthUser> => {
    const res = await api.post<{ token: string; user: AuthUser; patient: PatientRecord }>(
      '/auth/register',
      payload
    );
    setAuthToken(res.data.token);
    setUser(res.data.user);
    setPatient(res.data.patient);
    return res.data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignore network errors on logout
    }
    setAuthToken(null);
    setUser(null);
    setPatient(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        patient,
        isAuthenticated: Boolean(user),
        login,
        registerPatient,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
