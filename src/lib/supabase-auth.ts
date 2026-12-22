import { useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { resolveEthereumWallet, resolveSolanaWallet, withTimeout } from './wallet-providers';
import { saveSolanaAddress } from './remote';
import { isSolanaAddress } from './solana';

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
    let cancelled = false;

    const applySession = (nextSession: Session | null) => {
      if (nextSession?.user) {
        localStorage.removeItem("plugin-party-dev-user");
        setDevUserState(null);
        setSession(nextSession);
        setUser(nextSession.user);
        setLoading(false);
        return;
      }

      const stored = localStorage.getItem("plugin-party-dev-user") as DevUserKey | null;
      if (stored && DEV_USERS[stored]) {
        setDevUserState(stored);
        setSession(null);
        setUser(null);
        setLoading(false);
        return;
      }

      setDevUserState(null);
      setSession(null);
      setUser(null);
      setLoading(false);
    };

    supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) applySession(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!cancelled) applySession(nextSession);
    });

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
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
const WALLET_TIMEOUT_MS = 45_000;

function clearDevUserStorage() {
  localStorage.removeItem('plugin-party-dev-user');
}

function asError(error: unknown, fallback: string): Error {
  if (error instanceof Error) return error;
  if (error && typeof error === 'object' && 'message' in error && typeof (error as { message: unknown }).message === 'string') {
    return new Error((error as { message: string }).message);
  }
  return new Error(fallback);
}

export async function signInWithEthereum() {
  clearDevUserStorage();
  const { wallet, warning } = resolveEthereumWallet();
  if (!wallet) {
    return { error: new Error('No Ethereum wallet detected. Install MetaMask or another EVM wallet.') };
  }

  try {
    await withTimeout(
      wallet.request({ method: 'eth_requestAccounts' }),
      WALLET_TIMEOUT_MS,
      'Ethereum wallet did not respond. Open MetaMask, unlock it, and try again.',
    );

    const { error } = await withTimeout(
      supabase.auth.signInWithWeb3({
        chain: 'ethereum',
        statement: WEB3_STATEMENT,
        wallet: wallet as never,
      }),
      WALLET_TIMEOUT_MS,
      warning ?? 'Ethereum sign-in timed out waiting for a signature. Approve the request in your wallet, or try MetaMask.',
    );
    return { error };
  } catch (error) {
    return { error: asError(error, warning ?? 'Ethereum sign-in failed.') };
  }
}

export async function signInWithSolana() {
  clearDevUserStorage();
  const wallet = resolveSolanaWallet();
  if (!wallet) {
    return { error: new Error('No Solana wallet detected. Install Phantom or another Solana wallet.') };
  }

  try {
    if (!wallet.isConnected && typeof wallet.connect === 'function') {
      await withTimeout(
        Promise.resolve(wallet.connect()),
        WALLET_TIMEOUT_MS,
        'Phantom did not finish connecting. Approve the connection and try again.',
      );
    }

    const { data, error } = await withTimeout(
      supabase.auth.signInWithWeb3({
        chain: 'solana',
        statement: WEB3_STATEMENT,
        wallet: wallet as never,
      }),
      WALLET_TIMEOUT_MS,
      'Solana sign-in timed out waiting for a signature. Approve the request in Phantom and try again.',
    );
    const address = wallet.publicKey?.toBase58?.() ?? wallet.publicKey?.toString?.() ?? '';
    if (!error && data.user && isSolanaAddress(address)) await saveSolanaAddress(data.user.id, address);
    return { error };
  } catch (error) {
    return { error: asError(error, 'Solana sign-in failed.') };
  }
}

export async function signOut() {
  localStorage.removeItem('plugin-party-dev-user');
  await supabase.auth.signOut();
  window.location.reload();
}
