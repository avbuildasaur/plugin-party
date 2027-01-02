import { useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { resolveEthereumWallet, resolveSolanaWallet, withTimeout } from './wallet-providers';
import { saveSolanaAddress } from './remote';
import { isSolanaAddress } from './solana';
import { resolveDiscordAuthorize } from './discord-authorize';

export function useSupabaseAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const applySession = (nextSession: Session | null) => {
      localStorage.removeItem('plugin-party-dev-user');
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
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

function isPhone(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
  return navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua);
}

function openInstalledDiscord(discordUrl: string) {
  const target = new URL(discordUrl);
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) {
    const fallback = encodeURIComponent(discordUrl);
    window.location.assign(
      `intent://${target.host}${target.pathname}${target.search}#Intent;scheme=https;package=com.discord;S.browser_fallback_url=${fallback};end`,
    );
    return;
  }
  const appUrl = `discord://${target.host}${target.pathname}${target.search}`;
  const started = Date.now();
  const timer = window.setTimeout(() => {
    if (document.visibilityState === 'visible' && Date.now() - started < 2500) {
      window.location.assign(discordUrl);
    }
  }, 1400);
  const cancel = () => window.clearTimeout(timer);
  window.addEventListener('pagehide', cancel, { once: true });
  window.addEventListener('blur', cancel, { once: true });
  document.addEventListener('visibilitychange', cancel, { once: true });
  window.location.assign(appUrl);
}

export async function signInWithDiscord() {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'discord',
    options: {
      redirectTo: window.location.origin,
      scopes: 'identify email',
      skipBrowserRedirect: true,
    },
  });
  if (error || !data.url) return { error: error ?? new Error("Discord sign-in didn't start.") };
  if (!isPhone()) {
    window.location.assign(data.url);
    return { error: null };
  }
  try {
    const resolved = await resolveDiscordAuthorize({ data: { url: data.url } });
    if (resolved.url) {
      openInstalledDiscord(resolved.url);
      return { error: null };
    }
  } catch {
    // The app handoff failed. The browser login below still works.
  }
  window.location.assign(data.url);
  return { error: null };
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
  try {
    const { endWalletSession } = await import('./wallet-engine');
    await endWalletSession();
  } catch {
    // The account still signs out if the wallet runtime is already gone.
  }
  await supabase.auth.signOut();
  window.location.assign("/feed");
}
