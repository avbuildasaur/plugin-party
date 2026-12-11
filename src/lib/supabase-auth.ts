import { useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase';

export function useSupabaseAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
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

  return { session, user, loading };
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
  // Ensure the wallet is connected before signing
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
  await supabase.auth.signOut();
}
