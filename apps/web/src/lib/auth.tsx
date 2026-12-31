/**
 * Authentication.
 *  - entra: Microsoft Entra External ID via MSAL (redirect flow, tokens in localStorage, so the installed web app stays signed in across restarts).
 *  - dev:   local development sign-in against /api/dev/token (only when the API runs AUTH_MODE=dev).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { PublicClientApplication, InteractionRequiredAuthError, type AccountInfo } from '@azure/msal-browser';
import { appConfig } from './config';
import { api, configureApi } from './api';

interface AuthState {
  ready: boolean;
  signedIn: boolean;
  name: string | null;
  authError: string | null;
  mode: 'dev' | 'entra';
  signIn: (dev?: { email: string; name: string }, returnTo?: string) => Promise<void>;
  signUp?: (returnTo?: string) => Promise<void>;
  signInWithProvider?: (provider: 'google' | 'apple', returnTo?: string) => Promise<void>;
  signOut: () => Promise<void>;
  resetPassword?: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);
const DEV_KEY = 'lp-dev-token';

/** The person pressed a sign-in button, so an earlier attempt they walked away from must not block it. */
const RESTART = { overrideInteractionInProgress: true };

let msal: PublicClientApplication | null = null;
function getMsal() {
  if (!msal) {
    const { clientId, authority, knownAuthority } = appConfig.entra;
    if (!clientId || !authority) throw new Error('Entra configuration missing (VITE_ENTRA_CLIENT_ID / VITE_ENTRA_AUTHORITY)');
    msal = new PublicClientApplication({
      auth: {
        clientId,
        authority,
        knownAuthorities: knownAuthority ? [knownAuthority] : [new URL(authority).host],
        redirectUri: window.location.origin,
        postLogoutRedirectUri: window.location.origin,
      },
      cache: { cacheLocation: 'localStorage' },
    });
  }
  return msal;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const mode = appConfig.authMode;
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [devToken, setDevToken] = useState<string | null>(() => localStorage.getItem(DEV_KEY));
  const [devName, setDevName] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const clear = useCallback(() => {
    try {
      localStorage.removeItem(DEV_KEY);
      sessionStorage.removeItem(DEV_KEY); // pre-localStorage builds
    } catch { /* ignore */ }
    setDevToken(null);
    setAccount(null);
    // A 401 means the cached account/tokens are no longer accepted; purge them so a
    // stale account cannot linger in localStorage until the next explicit logout.
    if (mode === 'entra' && msal) void msal.clearCache().catch(() => undefined);
  }, [mode]);

  useEffect(() => {
    if (mode === 'dev') {
      if (devToken) {
        try {
          const payload = JSON.parse(atob(devToken.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')));
          if (payload.exp * 1000 < Date.now()) clear();
          else setDevName(payload.name);
        } catch {
          clear();
        }
      }
      setReady(true);
      return;
    }
    const client = getMsal();
    client
      .initialize()
      .then(() => client.handleRedirectPromise())
      .then((res) => {
        const acc = res?.account ?? client.getAllAccounts()[0] ?? null;
        if (acc) client.setActiveAccount(acc);
        setAccount(acc);
      })
      .catch((e) => {
        console.error('Sign-in failed', e);
        const err = e as { errorCode?: string; errorMessage?: string; message?: string };
        const detail = [err.errorCode, err.errorMessage ?? err.message].filter(Boolean).join(': ');
        setAuthError(detail ? `Sign-in did not complete. ${detail}` : 'Sign-in did not complete. Please try email sign-in or Forgot password.');
      })
      .finally(() => setReady(true));
  }, [mode, devToken, clear]);

  // Back from Microsoft's pages can bring this page back frozen, halfway through signing in or out.
  useEffect(() => {
    if (mode !== 'entra') return;
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, [mode]);

  const getToken = useCallback(async (): Promise<string | null> => {
    if (mode === 'dev') return localStorage.getItem(DEV_KEY);
    const client = getMsal();
    const acc = client.getActiveAccount();
    if (!acc) return null;
    const scopes = appConfig.entra.apiScope ? [appConfig.entra.apiScope] : [];
    try {
      return (await client.acquireTokenSilent({ account: acc, scopes })).accessToken;
    } catch (e) {
      if (e instanceof InteractionRequiredAuthError) await client.acquireTokenRedirect({ scopes });
      return null;
    }
  }, [mode]);

  useEffect(() => {
    configureApi(getToken, clear);
  }, [getToken, clear]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      mode,
      signedIn: mode === 'dev' ? Boolean(devToken) : Boolean(account),
      name: mode === 'dev' ? devName : (account?.name ?? null),
      authError,
      async signIn(dev, returnTo) {
        try {
          if (returnTo?.startsWith('/') && !returnTo.startsWith('//') && returnTo !== '/login') sessionStorage.setItem('lp-post-login', returnTo);
          else sessionStorage.removeItem('lp-post-login');
        } catch {
          /* ignore */
        }
        if (mode === 'dev') {
          if (!dev) throw new Error('Name and email required');
          const res = await api.post<{ token: string }>('/dev/token', dev);
          localStorage.setItem(DEV_KEY, res.token);
          setDevName(dev.name);
          setDevToken(res.token);
          return;
        }
        await getMsal().loginRedirect({
          ...RESTART,
          scopes: appConfig.entra.apiScope ? [appConfig.entra.apiScope, 'openid', 'profile', 'offline_access'] : ['openid', 'profile'],
        });
      },
      signUp: mode === 'entra' ? async (returnTo) => {
        try {
          if (returnTo?.startsWith('/') && !returnTo.startsWith('//') && returnTo !== '/login') sessionStorage.setItem('lp-post-login', returnTo);
          else sessionStorage.removeItem('lp-post-login');
        } catch {
          /* ignore */
        }
        await getMsal().loginRedirect({
          ...RESTART,
          scopes: appConfig.entra.apiScope ? [appConfig.entra.apiScope, 'openid', 'profile', 'offline_access'] : ['openid', 'profile'],
          prompt: 'create',
        });
      } : undefined,
      signInWithProvider: mode === 'entra' ? async (provider, returnTo) => {
        try {
          if (returnTo?.startsWith('/') && !returnTo.startsWith('//') && returnTo !== '/login') sessionStorage.setItem('lp-post-login', returnTo);
          else sessionStorage.removeItem('lp-post-login');
        } catch {
          /* ignore */
        }
        await getMsal().loginRedirect({
          ...RESTART,
          scopes: appConfig.entra.apiScope ? [appConfig.entra.apiScope, 'openid', 'profile', 'offline_access'] : ['openid', 'profile'],
          domainHint: provider === 'google' ? 'Google' : 'Apple',
        });
      } : undefined,
      async signOut() {
        try { sessionStorage.removeItem('lp-post-login'); sessionStorage.removeItem('lp-legal-accepted-version'); sessionStorage.removeItem('lp-pending-consents'); } catch { /* ignore */ }
        if (mode === 'dev') return clear();
        // Naming the account lets Microsoft skip "Pick an account". It needs the login_hint optional claim
        // on the web app's ID tokens (docs/DEPLOYMENT.md).
        await getMsal().logoutRedirect({ account: getMsal().getActiveAccount() });
      },
      // External ID user flows include self-service password reset on the sign-in page.
      resetPassword: mode === 'entra' ? async () => getMsal().loginRedirect({ ...RESTART, scopes: ['openid'], prompt: 'login' }) : undefined,
    }),
    [ready, mode, devToken, account, devName, authError, clear],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}
