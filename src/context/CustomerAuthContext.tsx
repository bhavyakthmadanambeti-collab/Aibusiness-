import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';

export interface CustomerSessionProfile {
  id: number;
  customerCode: string;
  name: string;
  googleEmail: string;
  profilePictureUrl: string;
  phone: string;
  accountStatus: string;
  loginCount: number;
  ordersCount: number;
  totalSpentInr: number;
  createdAt: string;
  lastLoginAt: string | null;
  lastOrderAt: string | null;
}

export interface CustomerOrderSummary {
  orderId: number;
  orderNumber: string;
  amountInr: number;
  paymentStatus: string;
  orderStatus: string;
  orderedAt: string;
}

type ScreenClass = 'Mobile' | 'Tablet' | 'Laptop' | 'Desktop';

function detectScreenClass(): ScreenClass {
  if (typeof window === 'undefined') return 'Desktop';
  const w = window.innerWidth;
  if (w < 768) return 'Mobile';
  if (w < 1024) return 'Tablet';
  if (w < 1536) return 'Laptop';
  return 'Desktop';
}

interface CustomerAuthContextValue {
  customer: CustomerSessionProfile | null;
  customerOrders: CustomerOrderSummary[];
  cartCount: number;
  savedIds: number[];
  setCartCount: React.Dispatch<React.SetStateAction<number>>;
  setSavedIds: React.Dispatch<React.SetStateAction<number[]>>;
  loading: boolean;
  signingIn: boolean;
  authError: string;
  blockedMessage: string;
  clearAuthError: () => void;
  signInWithGoogle: (switchAccount?: boolean) => Promise<boolean>;
  signOutCustomer: () => Promise<void>;
  deleteCustomerAccount: () => Promise<void>;
  refreshCustomer: () => Promise<void>;
}

const CustomerAuthContext = createContext<CustomerAuthContextValue | null>(null);

const REDIRECT_SWITCH_KEY = 'vyapaar_google_redirect_switch';

export const CustomerAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [customer, setCustomer] = useState<CustomerSessionProfile | null>(null);
  const [customerOrders, setCustomerOrders] = useState<CustomerOrderSummary[]>([]);
  const [cartCount, setCartCount] = useState(0);
  const [savedIds, setSavedIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const [blockedMessage, setBlockedMessage] = useState('');

  const refreshCustomer = useCallback(async () => {
    try {
      const res = await fetch('/api/customer/auth/me', {
        method: 'GET',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403 && data.blocked) {
        setCustomer(null);
        setCustomerOrders([]);
        setCartCount(0);
        setSavedIds([]);
        setBlockedMessage(
          data.error || 'Your customer account has been blocked by the store owner.',
        );
        return;
      }
      if (res.ok && data.authenticated && data.customer) {
        setCustomer(data.customer);
        setCustomerOrders(data.orders || []);
        setCartCount(typeof data.cartCount === 'number' ? data.cartCount : 0);
        setSavedIds(Array.isArray(data.savedProductIds) ? data.savedProductIds : []);
        setBlockedMessage('');
      } else {
        setCustomer(null);
        setCustomerOrders([]);
        setCartCount(0);
        setSavedIds([]);
      }
    } catch {
      setCustomer(null);
      setCustomerOrders([]);
      setCartCount(0);
      setSavedIds([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const exchangeGoogleIdToken = useCallback(
    async (idToken: string, switchAccount: boolean): Promise<boolean> => {
      const res = await fetch('/api/customer/auth/google', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'VyapaarOS',
        },
        body: JSON.stringify({
          idToken,
          switchAccount,
          screenClass: detectScreenClass(),
        }),
      });
      const data = await res.json().catch(() => ({}));

      // Keep Firebase client SDK clear so HttpOnly server cookie stays the single source of truth
      await signOut(auth).catch(() => {});

      if (!res.ok) {
        if (res.status === 403) {
          setBlockedMessage(
            data.error || 'This customer account is blocked. Please contact the store owner.',
          );
          setCustomer(null);
        } else {
          setAuthError(data.error || 'Google sign-in failed. Please try again.');
        }
        return false;
      }

      setCustomer(data.customer);
      await refreshCustomer();
      return true;
    },
    [refreshCustomer],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const redirectResult = await getRedirectResult(auth).catch(() => null);
        if (!active) return;
        if (redirectResult?.user) {
          setSigningIn(true);
          const wasSwitch =
            typeof sessionStorage !== 'undefined' &&
            sessionStorage.getItem(REDIRECT_SWITCH_KEY) === '1';
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.removeItem(REDIRECT_SWITCH_KEY);
          }
          const idToken = await redirectResult.user.getIdToken(true);
          if (active) {
            await exchangeGoogleIdToken(idToken, wasSwitch);
          }
        }
      } catch (err: any) {
        if (active) {
          setAuthError(err?.message || 'Google sign-in redirect could not be completed.');
        }
      } finally {
        if (active) {
          setSigningIn(false);
          await refreshCustomer();
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [exchangeGoogleIdToken, refreshCustomer]);

  const signInWithGoogle = async (switchAccount = false): Promise<boolean> => {
    setSigningIn(true);
    setAuthError('');
    setBlockedMessage('');
    const provider = switchAccount ? new GoogleAuthProvider() : googleAuthProvider;
    provider.setCustomParameters({
      prompt: 'select_account',
    });

    try {
      const result = await signInWithPopup(auth, provider);
      const idToken = await result.user.getIdToken(true);
      return await exchangeGoogleIdToken(idToken, switchAccount);
    } catch (err: any) {
      const code = err?.code || '';
      // Mobile browsers (iOS Safari, Android in-app webviews) may block popups — fall back cleanly to redirect
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem(REDIRECT_SWITCH_KEY, switchAccount ? '1' : '0');
          }
          await signInWithRedirect(auth, provider);
          return false;
        } catch (redirectErr: any) {
          setAuthError(
            redirectErr?.message || 'Could not open Google sign-in on this mobile browser.',
          );
          return false;
        }
      }

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Google sign-in window was closed before completing authentication.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'This domain is not yet added to Firebase Auth Authorized Domains / Google OAuth origins. Configure your app URL in Firebase Authentication settings.',
        );
      } else {
        setAuthError(err?.message || 'Google sign-in could not be completed.');
      }
      return false;
    } finally {
      setSigningIn(false);
    }
  };

  const signOutCustomer = async () => {
    try {
      await fetch('/api/customer/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'VyapaarOS' },
      });
    } catch {
      // ignore network error on logout
    }
    await signOut(auth).catch(() => {});
    setCustomer(null);
    setCustomerOrders([]);
    setCartCount(0);
    setSavedIds([]);
  };

  const deleteCustomerAccount = async () => {
    const res = await fetch('/api/customer/auth/me', {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'X-Requested-With': 'VyapaarOS' },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Could not delete customer account.');
    }
    await signOut(auth).catch(() => {});
    setCustomer(null);
    setCustomerOrders([]);
    setCartCount(0);
    setSavedIds([]);
  };

  return (
    <CustomerAuthContext.Provider
      value={{
        customer,
        customerOrders,
        cartCount,
        savedIds,
        setCartCount,
        setSavedIds,
        loading,
        signingIn,
        authError,
        blockedMessage,
        clearAuthError: () => {
          setAuthError('');
          setBlockedMessage('');
        },
        signInWithGoogle,
        signOutCustomer,
        deleteCustomerAccount,
        refreshCustomer,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
};

export function useCustomerAuth() {
  const ctx = useContext(CustomerAuthContext);
  if (!ctx) {
    throw new Error('useCustomerAuth must be used inside CustomerAuthProvider');
  }
  return ctx;
}
