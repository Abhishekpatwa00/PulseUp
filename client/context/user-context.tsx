"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import type { Session, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

interface UserContextValue {
  user: User | null;
  session: Session | null;
  accessToken: string | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const UserContext = createContext<UserContextValue | undefined>(undefined);

interface UserProviderProps {
  children: React.ReactNode;
  initialUser?: User | null;
}

export function UserProvider({
  children,
  initialUser = null,
}: UserProviderProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [user, setUser] = useState<User | null>(initialUser);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(!initialUser);

  const refreshUser = useCallback(async () => {
    const {
      data: { user: freshUser },
    } = await supabase.auth.getUser();
    setUser(freshUser ?? null);
  }, [supabase]);

  useEffect(() => {
    let mounted = true;

    // Hydrate initial session & verify user on mount
    async function initAuth() {
      const {
        data: { session: currentSession },
      } = await supabase.auth.getSession();

      if (!mounted) return;
      setSession(currentSession);

      if (!initialUser) {
        const {
          data: { user: currentUser },
        } = await supabase.auth.getUser();
        if (mounted) setUser(currentUser ?? null);
      }

      if (mounted) setLoading(false);
    }

    initAuth();

    // Keep state synced across logins, logouts, token refreshes, and browser tabs
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (!mounted) return;
      setSession(newSession);
      setUser(newSession?.user ?? null);
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [supabase, initialUser]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    router.push("/login");
    router.refresh();
  }, [supabase, router]);

  const value = useMemo(
    () => ({
      user,
      session,
      accessToken: session?.access_token ?? null,
      loading,
      signOut,
      refreshUser,
    }),
    [user, session, loading, signOut, refreshUser]
  );

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

export function useUser() {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error("useUser must be used within a UserProvider");
  }
  return context;
}
