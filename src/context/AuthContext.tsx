import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.ts';
import { AuthUser, BusinessProfile } from '../types/vyapaar.ts';

interface AuthContextValue {
  user: AuthUser | null;
  business: BusinessProfile | null;
  loading: boolean;
  token: string | null;
  signInWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (payload: {
    fullName: string;
    email: string;
    password: string;
    businessName: string;
    category: string;
    city: string;
    phone?: string;
    loadStarterCatalog?: boolean;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setAdminSessionToken: (newToken: string) => void;
  apiFetch: <T = any>(url: string, init?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [business, setBusiness] = useState<BusinessProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  // Keep auth tokens strictly in React memory (never localStorage)
  const tokenRef = useRef<string | null>(null);
  const [tokenState, setTokenState] = useState<string | null>(null);

  const getActiveToken = useCallback(async (): Promise<string | null> => {
    return tokenRef.current;
  }, []);

  const apiFetch = useCallback(
    async <T = any,>(url: string, init: RequestInit = {}): Promise<T> => {
      const activeToken = await getActiveToken();
      const headers = new Headers(init.headers || {});
      if (!headers.has('Content-Type') && init.body) {
        headers.set('Content-Type', 'application/json');
      }
      if (activeToken) {
        headers.set('Authorization', `Bearer ${activeToken}`);
      }
      const res = await fetch(url, { ...init, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [getActiveToken],
  );

  useEffect(() => {
    // Sign out any cached Firebase user so Google Sign-In never bypasses password gate
    if (auth.currentUser) {
      signOut(auth).catch(() => {});
    }
    setLoading(false);
  }, []);

  const signInWithGoogle = async () => {
    throw new Error('Google Sign-In is disabled. Sign in with your authorized Business Portal email and password.');
  };

  const loginWithEmail = async (email: string, password: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Sign-in failed.');
    tokenRef.current = data.token;
    setTokenState(data.token);
    setUser(data.user);
    setBusiness(data.business);
  };

  const registerWithEmail = async () => {
    throw new Error('Public registration is disabled. Sign in with the authorized Business Portal account.');
  };

  const refreshProfile = useCallback(async () => {
    const data = await apiFetch<{ user: AuthUser; business: BusinessProfile }>('/api/auth/me');
    setUser(data.user);
    setBusiness(data.business);
  }, [apiFetch]);

  const setAdminSessionToken = useCallback((newToken: string) => {
    tokenRef.current = newToken;
    setTokenState(newToken);
  }, []);

  const logout = async () => {
    tokenRef.current = null;
    setTokenState(null);
    setUser(null);
    setBusiness(null);
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        business,
        loading,
        token: tokenState,
        signInWithGoogle,
        loginWithEmail,
        registerWithEmail,
        logout,
        refreshProfile,
        setAdminSessionToken,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
