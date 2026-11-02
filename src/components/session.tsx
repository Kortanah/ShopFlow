"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "@/lib/client";

export type SessionUser = { id: string; email: string; name: string | null; provider?: string; role?: string };
export type SessionShop = {
  id: string;
  name: string;
  slug: string;
  tagline: string | null;
  logoUrl?: string | null;
  published: boolean;
  whatsappStatus: string;
  whatsappNumber: string | null;
  telegramStatus?: string;
  telegramBotUsername?: string | null;
  onboardingDone: boolean;
  onboardingStep: number;
  currency: string;
  country?: string | null;
  accent: string;
};

type SessionState = {
  user: SessionUser | null;
  shop: SessionShop | null;
  loading: boolean;
  refresh: () => Promise<void>;
  setSession: (s: { user: SessionUser | null; shop: SessionShop | null }) => void;
};

const SessionContext = createContext<SessionState>({
  user: null,
  shop: null,
  loading: true,
  refresh: async () => {},
  setSession: () => {},
});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ user: SessionUser | null; shop: SessionShop | null }>({ user: null, shop: null });
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const me = await api.get<{ user: SessionUser | null; shop: SessionShop | null }>("/api/auth/me");
      setState({ user: me.user, shop: me.shop });
    } catch {
      setState({ user: null, shop: null });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <SessionContext.Provider value={{ ...state, loading, refresh, setSession: (s) => setState(s) }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  return useContext(SessionContext);
}
