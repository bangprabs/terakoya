"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { RegisterInput } from "@terakoya/shared";
import {
  AUTH_CLEARED_EVENT,
  ApiClientError,
  apiClient,
  clearStoredTokens,
  getStoredTokens,
  setStoredTokens,
} from "./api-client";
import type {
  AuthMeResponse,
  AuthSessionResponse,
  AuthUser,
  ProviderSummary,
  TutorSummary,
  UserRole,
} from "./types";

export function getDashboardPathForRole(role: UserRole): string {
  switch (role) {
    case "PARENT":
      return "/parent";
    case "PROVIDER_OWNER":
      return "/provider";
    case "TUTOR":
      return "/tutor";
    case "PLATFORM_ADMIN":
      return "/admin";
  }
}

interface AuthContextValue {
  user: AuthUser | null;
  providerSummary: ProviderSummary | null;
  tutorSummary: TutorSummary | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (input: RegisterInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<AuthMeResponse | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [providerSummary, setProviderSummary] =
    useState<ProviderSummary | null>(null);
  const [tutorSummary, setTutorSummary] = useState<TutorSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const resetAuthState = useCallback(() => {
    setUser(null);
    setProviderSummary(null);
    setTutorSummary(null);
  }, []);

  const refreshMe = useCallback(async (): Promise<AuthMeResponse | null> => {
    const tokens = getStoredTokens();
    if (!tokens?.accessToken) {
      resetAuthState();
      return null;
    }

    try {
      const me = await apiClient.get<AuthMeResponse>("/auth/me");
      setUser({
        id: me.id,
        email: me.email,
        name: me.name,
        role: me.role,
        providerId: me.providerId ?? null,
        tutorId: me.tutorId ?? null,
      });
      setProviderSummary(me.provider ?? null);
      setTutorSummary(me.tutor ?? null);
      return me;
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        clearStoredTokens(false);
        resetAuthState();
      }
      return null;
    }
  }, [resetAuthState]);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      if (!getStoredTokens()) {
        if (active) setIsLoading(false);
        return;
      }
      await refreshMe();
      if (active) setIsLoading(false);
    };
    bootstrap();

    const handleCleared = () => resetAuthState();
    window.addEventListener(AUTH_CLEARED_EVENT, handleCleared);
    return () => {
      active = false;
      window.removeEventListener(AUTH_CLEARED_EVENT, handleCleared);
    };
  }, [refreshMe, resetAuthState]);

  const login = useCallback(
    async (email: string, password: string): Promise<AuthUser> => {
      const session = await apiClient.post<AuthSessionResponse>(
        "/auth/login",
        { email, password },
        { skipAuth: true, skipRefresh: true }
      );
      setStoredTokens({
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
      });
      setUser(session.user);
      const me = await refreshMe();
      return me
        ? {
            id: me.id,
            email: me.email,
            name: me.name,
            role: me.role,
            providerId: me.providerId ?? null,
            tutorId: me.tutorId ?? null,
          }
        : session.user;
    },
    [refreshMe]
  );

  const register = useCallback(
    async (input: RegisterInput): Promise<AuthUser> => {
      const session = await apiClient.post<AuthSessionResponse>(
        "/auth/register",
        input,
        { skipAuth: true, skipRefresh: true }
      );
      setStoredTokens({
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
      });
      setUser(session.user);
      const me = await refreshMe();
      return me
        ? {
            id: me.id,
            email: me.email,
            name: me.name,
            role: me.role,
            providerId: me.providerId ?? null,
            tutorId: me.tutorId ?? null,
          }
        : session.user;
    },
    [refreshMe]
  );

  const logout = useCallback(async () => {
    const tokens = getStoredTokens();
    if (tokens?.refreshToken) {
      await apiClient
        .post(
          "/auth/logout",
          { refreshToken: tokens.refreshToken },
          { skipAuth: true, skipRefresh: true }
        )
        .catch(() => undefined);
    }
    clearStoredTokens(false);
    resetAuthState();
  }, [resetAuthState]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      providerSummary,
      tutorSummary,
      isLoading,
      login,
      register,
      logout,
      refreshMe,
    }),
    [user, providerSummary, tutorSummary, isLoading, login, register, logout, refreshMe]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth harus digunakan di dalam AuthProvider.");
  }
  return ctx;
}
