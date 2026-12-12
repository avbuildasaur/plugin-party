import { useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase';

const DEV_USERS = {
  ankit: { id: 'dev-ankit', email: 'ankit@plugin.party', name: 'Ankit' },
  alexis: { id: 'dev-alexis', email: 'alexis@plugin.party', name: 'Alexis' },
} as const;

type DevUserKey = keyof typeof DEV_USERS;

export function useSupabaseAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [devUser, setDevUserState] = useState<DevUserKey | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem('plugin-party-dev-user') as DevUserKey | null;
    if (stored && DEV_USERS[stored]) {
      setDevUserState(stored);
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? null);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      setLoading(false);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  const effectiveUser = devUser
    ? ({
        id: DEV_USERS[devUser].id,
        email: DEV_USERS[devUser].email,
        user_metadata: { name: DEV_USERS[devUser].name },
      } as unknown as User)
    : user;

  return { session, user: effectiveUser, loading, devUser };
}

export function setDevUser(key: DevUserKey | null) {
  if (key) {
    localStorage.setItem('plugin-party-dev-user', key);
  } else {
    localStorage.removeItem('plugin-party-dev-user');
  }
  window.location.reload();
}

export async function signInWithMagicLink(email: string) {
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: window.location.origin,
    },
  });
  return { error };
}

export async function signInWithDiscord() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'discord',
    options: {
      redirectTo: window.location.origin,
      scopes: 'identify email',
    },
  });
  return { error };
}

const WEB3_STATEMENT = 'Sign in to Plugin Party. I accept the terms of service.';

export async function signInWithEthereum() {
  if (typeof window === 'undefined' || !(window as any).ethereum) {
    return { error: new Error('No Ethereum wallet detected. Install MetaMask or another wallet.') };
  }
  const { error } = await supabase.auth.signInWithWeb3({
    chain: 'ethereum',
    statement: WEB3_STATEMENT,
  });
  return { error };
}

export async function signInWithSolana() {
  if (typeof window === 'undefined' || !(window as any).solana) {
    return { error: new Error('No Solana wallet detected. Install Phantom or another wallet.') };
  }
  const solana = (window as any).solana;
  if (!solana.isConnected && solana.connect) {
    try {
      await solana.connect();
    } catch {
      return { error: new Error('Wallet connection was rejected.') };
    }
  }
  const { error } = await supabase.auth.signInWithWeb3({
    chain: 'solana',
    statement: WEB3_STATEMENT,
  });
  return { error };
}

export async function signOut() {
  localStorage.removeItem('plugin-party-dev-user');
  await supabase.auth.signOut();
  window.location.reload();
}
