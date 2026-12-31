import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Clock,
  Copy,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import {
  createAccountWithEmail,
  mapFirebaseAuthError,
  onOwnerAuthChanged,
  reloadCurrentUser,
  sendOwnerPasswordReset,
  sendVerificationToCurrentUser,
  signInWithEmail,
  signInWithGoogle,
  signOutOwner,
} from '../firebase';
import {
  MYRA_OWNER_EMAIL,
  bootstrapPrimaryOwnerDevice,
  checkCurrentDeviceStatus,
  getDeviceCredentials,
  installApiAuthInterceptor,
  isElectronDesktop,
  registerCurrentDevice,
  type DeviceRecord,
} from '../services/DeviceAuthService';
import { DeviceManagementModal } from './DeviceManagementModal';

type AuthMode = 'signin' | 'register' | 'reset';
type GatePhase =
  | 'initializing'
  | 'signed_out'
  | 'verify_email'
  | 'unauthorized_account'
  | 'pending_device'
  | 'revoked_device'
  | 'authorized'
  | 'error';

interface OwnerAuthGateProps {
  children: ReactNode;
}

export function OwnerAuthGate({ children }: OwnerAuthGateProps) {
  const [phase, setPhase] = useState<GatePhase>('initializing');
  const [user, setUser] = useState<User | null>(null);
  const [device, setDevice] = useState<DeviceRecord | null>(null);
  const [deviceId, setDeviceId] = useState('');
  const [deviceNameInput, setDeviceNameInput] = useState('');
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [dashboardOpen, setDashboardOpen] = useState(false);

  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  // Install same-origin /api/* auth header interceptor before any agent fires requests
  useEffect(() => {
    installApiAuthInterceptor();
  }, []);

  const verifyDeviceForUser = useCallback(async (currentUser: User, customName?: string) => {
    const emailLower = (currentUser.email || '').trim().toLowerCase();
    if (!currentUser.emailVerified) {
      setPhase('verify_email');
      return;
    }

    const creds = await getDeviceCredentials();
    setDeviceId(creds.deviceId);
    setDeviceNameInput((prev) => prev || creds.deviceName);

    try {
      const reg = await registerCurrentDevice(customName ?? creds.deviceName);
      setDevice(reg.device);
      setDeviceId(reg.device.id);
      setNeedsBootstrap(reg.needsBootstrap);
      setPendingCount(reg.pendingCount);

      if (!reg.isOwner || emailLower !== MYRA_OWNER_EMAIL) {
        setPhase('unauthorized_account');
        return;
      }

      if (reg.device.status === 'approved') {
        setPhase('authorized');
      } else if (reg.device.status === 'revoked') {
        setPhase('revoked_device');
      } else {
        setPhase('pending_device');
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to verify device authorization.',
      });
      setPhase('error');
    }
  }, []);

  useEffect(() => {
    const unsub = onOwnerAuthChanged((firebaseUser) => {
      setUser(firebaseUser);
      setFeedback(null);
      if (!firebaseUser) {
        setDevice(null);
        setPendingCount(0);
        setNeedsBootstrap(false);
        setDashboardOpen(false);
        setPhase('signed_out');
        return;
      }
      void verifyDeviceForUser(firebaseUser);
    });
    return unsub;
  }, [verifyDeviceForUser]);

  // Poll pending device approval status every 10s so activation happens automatically after Owner approves
  useEffect(() => {
    if (phase !== 'pending_device' || !user) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await checkCurrentDeviceStatus();
        if (res.device) {
          setDevice(res.device);
          setNeedsBootstrap(res.needsBootstrap);
          if (res.device.status === 'approved') {
            setPhase('authorized');
          } else if (res.device.status === 'revoked') {
            setPhase('revoked_device');
          }
        }
      } catch {
        // Silent retry next tick
      }
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [phase, user]);

  // Light poll for Owner pending device count (every 30s) when authorized
  useEffect(() => {
    if (phase !== 'authorized' || !user) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await checkCurrentDeviceStatus();
        setPendingCount(res.pendingCount ?? 0);
        if (res.device && res.device.status === 'revoked') {
          setDevice(res.device);
          setPhase('revoked_device');
        }
      } catch {
        // Non-fatal
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [phase, user]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!email.trim()) {
      setFeedback({ kind: 'error', text: 'Please enter your email address.' });
      return;
    }

    if (authMode === 'reset') {
      setSubmitting(true);
      try {
        await sendOwnerPasswordReset(email);
        setFeedback({
          kind: 'info',
          text: 'Password reset link sent. Please check your email inbox and spam folder.',
        });
      } catch (err) {
        setFeedback({ kind: 'error', text: mapFirebaseAuthError(err) });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setFeedback({ kind: 'error', text: 'Password must be at least 6 characters.' });
      return;
    }

    if (authMode === 'register' && password !== confirmPassword) {
      setFeedback({ kind: 'error', text: 'Passwords do not match.' });
      return;
    }

    setSubmitting(true);
    try {
      if (authMode === 'register') {
        await createAccountWithEmail(email, password);
        setFeedback({
          kind: 'info',
          text: 'Account created! A verification link has been sent to your email.',
        });
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      setFeedback({ kind: 'error', text: mapFirebaseAuthError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setFeedback(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setFeedback({ kind: 'error', text: mapFirebaseAuthError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecheckVerification = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const refreshed = await reloadCurrentUser();
      if (!refreshed) {
        setPhase('signed_out');
        return;
      }
      if (!refreshed.emailVerified) {
        setFeedback({
          kind: 'info',
          text: 'Email is not verified yet. Open the verification email link, then click Recheck.',
        });
        return;
      }
      await verifyDeviceForUser(refreshed);
    } catch (err) {
      setFeedback({ kind: 'error', text: mapFirebaseAuthError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      await sendVerificationToCurrentUser();
      setFeedback({ kind: 'info', text: 'Verification email resent. Check your inbox.' });
    } catch (err) {
      setFeedback({ kind: 'error', text: mapFirebaseAuthError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapPrimary = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const approved = await bootstrapPrimaryOwnerDevice();
      setDevice(approved);
      setNeedsBootstrap(false);
      setPhase('authorized');
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to authorize primary device.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshDevice = async () => {
    if (!user) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await verifyDeviceForUser(user, deviceNameInput.trim() || undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyId = async () => {
    if (!deviceId) return;
    try {
      await navigator.clipboard.writeText(deviceId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Ignore
    }
  };

  // Authorized: render the complete MYRA Command Centre untouched + compact Owner Shield trigger
  if (phase === 'authorized' && user) {
    return (
      <>
        {children}

        <button
          type="button"
          onClick={() => setDashboardOpen(true)}
          className="fixed top-3 right-3 z-[80] flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-[#040b16]/85 px-3 py-1.5 text-[11px] font-medium text-cyan-200 backdrop-blur-md shadow-lg shadow-cyan-950/50 hover:bg-cyan-500/15 hover:border-cyan-400/60 transition cursor-pointer"
          title="Owner Security & Device Management"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" />
          <span className="hidden sm:inline">Owner</span>
          {pendingCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-slate-950">
              {pendingCount}
            </span>
          )}
        </button>

        <DeviceManagementModal
          open={dashboardOpen}
          onClose={() => setDashboardOpen(false)}
          currentDeviceId={device?.id || deviceId}
          ownerEmail={user.email || MYRA_OWNER_EMAIL}
          onPendingCountChange={setPendingCount}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#02060f] text-slate-100 px-4 py-10 relative overflow-hidden">
      {/* Subtle futuristic holographic background rings */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="h-[520px] w-[520px] rounded-full border border-cyan-500/10" />
        <div className="absolute h-[360px] w-[360px] rounded-full border border-cyan-400/15 animate-pulse" />
        <div className="absolute h-64 w-64 rounded-full bg-cyan-500/10 blur-3xl" />
      </div>

      <div className="relative w-full max-w-md rounded-2xl border border-cyan-500/30 bg-[#050d1a]/92 backdrop-blur-xl shadow-2xl shadow-cyan-950/50 p-7 space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-400/40 bg-cyan-500/10 text-cyan-300 shadow-lg shadow-cyan-500/20">
            {phase === 'initializing' ? (
              <Loader2 className="h-7 w-7 animate-spin" />
            ) : phase === 'pending_device' ? (
              <Clock className="h-7 w-7 text-amber-300" />
            ) : phase === 'revoked_device' || phase === 'unauthorized_account' ? (
              <ShieldOff className="h-7 w-7 text-rose-400" />
            ) : phase === 'verify_email' ? (
              <MailCheck className="h-7 w-7 text-cyan-300" />
            ) : (
              <Lock className="h-7 w-7" />
            )}
          </div>
          <h1 className="text-xl font-semibold tracking-wider text-white">MYRA AI</h1>
          <p className="text-xs text-slate-400">
            {phase === 'initializing' && 'Verifying owner session and device authorization…'}
            {phase === 'signed_out' && 'Private Owner-Controlled Command Centre'}
            {phase === 'verify_email' && 'Verify your email address to continue'}
            {phase === 'pending_device' && 'Device awaiting explicit Owner approval'}
            {phase === 'revoked_device' && 'Access revoked for this device'}
            {phase === 'unauthorized_account' && 'Restricted private assistant'}
            {phase === 'error' && 'Unable to complete security check'}
          </p>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed flex items-start gap-2 ${
              feedback.kind === 'error'
                ? 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                : 'border-cyan-500/35 bg-cyan-950/35 text-cyan-100'
            }`}
          >
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{feedback.text}</span>
          </div>
        )}

        {/* SIGNED OUT: Login / Create Account / Forgot Password */}
        {phase === 'signed_out' && (
          <div className="space-y-4">
            <div className="flex rounded-lg border border-slate-800 bg-slate-950/70 p-1 text-xs">
              {(['signin', 'register', 'reset'] as AuthMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setAuthMode(mode);
                    setFeedback(null);
                  }}
                  className={`flex-1 rounded-md py-1.5 font-medium transition cursor-pointer ${
                    authMode === mode
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/30'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {mode === 'signin' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Recover'}
                </button>
              ))}
            </div>

            <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-[11px] uppercase tracking-wider text-slate-400">
                  Owner Email
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none"
                />
              </div>

              {authMode !== 'reset' && (
                <div className="space-y-1">
                  <label className="text-[11px] uppercase tracking-wider text-slate-400">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              )}

              {authMode === 'register' && (
                <div className="space-y-1">
                  <label className="text-[11px] uppercase tracking-wider text-slate-400">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <KeyRound className="h-4 w-4" />
                )}
                {authMode === 'signin'
                  ? 'Sign In to MYRA AI'
                  : authMode === 'register'
                    ? 'Create Owner Account'
                    : 'Send Recovery Email'}
              </button>
            </form>

            <div className="relative flex items-center gap-3 text-[11px] text-slate-500">
              <div className="h-px flex-1 bg-slate-800" />
              <span>or</span>
              <div className="h-px flex-1 bg-slate-800" />
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleGoogleSignIn()}
              className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2.5 text-sm font-medium text-slate-100 hover:border-cyan-500/50 hover:bg-slate-800 transition disabled:opacity-60 cursor-pointer"
            >
              Sign in with Google
            </button>

            {isElectronDesktop() && (
              <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                Desktop tip: Email &amp; Password sign-in works natively inside Windows. Google may block embedded popups in desktop apps.
              </p>
            )}
          </div>
        )}

        {/* EMAIL VERIFICATION */}
        {phase === 'verify_email' && user && (
          <div className="space-y-4">
            <p className="text-xs text-slate-300 leading-relaxed text-center">
              We need to confirm <span className="text-cyan-300 font-medium">{user.email}</span> before authorizing this device. Click the link in your verification email, then continue below.
            </p>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleRecheckVerification()}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition cursor-pointer"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              I&apos;ve Verified — Continue
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleResendVerification()}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:border-cyan-500/40 cursor-pointer"
              >
                Resend Email
              </button>
              <button
                type="button"
                onClick={() => void signOutOwner()}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300 hover:text-rose-300 cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        )}

        {/* PENDING DEVICE APPROVAL */}
        {phase === 'pending_device' && user && (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-amber-200">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Laptop className="h-4 w-4" />
                  Device Registration ID
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyId()}
                  className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-100 cursor-pointer"
                >
                  {copiedId ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedId ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="font-mono text-base font-semibold tracking-wider text-white bg-slate-950/80 border border-amber-500/25 rounded-lg px-3 py-2 text-center select-all">
                {deviceId || device?.id}
              </div>
              <div className="space-y-1">
                <label className="text-[10px] uppercase tracking-wider text-slate-400">
                  Device Name
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={deviceNameInput}
                  onChange={(e) => setDeviceNameInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </div>

            {needsBootstrap ? (
              <div className="space-y-2.5">
                <p className="text-xs text-cyan-100/90 leading-relaxed text-center">
                  No primary Owner device has been authorized yet. Confirm below to make this your first trusted MYRA Owner device.
                </p>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleBootstrapPrimary()}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  Authorize Primary Owner Device
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-300 leading-relaxed text-center">
                The Owner has been notified. Open MYRA on an already approved Owner device and approve ID{' '}
                <span className="font-mono text-cyan-300">{deviceId}</span>. This screen unlocks automatically once approved.
              </p>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleRefreshDevice()}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-cyan-500/35 bg-slate-900 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/15 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${submitting ? 'animate-spin' : ''}`} />
                Check Status
              </button>
              <button
                type="button"
                onClick={() => void signOutOwner()}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300 hover:text-rose-300 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        )}

        {/* REVOKED OR UNAUTHORIZED */}
        {(phase === 'revoked_device' || phase === 'unauthorized_account' || phase === 'error') && (
          <div className="space-y-4 text-center">
            <p className="text-xs text-slate-300 leading-relaxed">
              {phase === 'revoked_device' &&
                `Device ${deviceId} has been revoked by the MYRA Owner and cannot access private agents or memories.`}
              {phase === 'unauthorized_account' &&
                `The account ${user?.email || ''} does not have Owner permission for this private MYRA AI installation.`}
              {phase === 'error' &&
                'Could not verify authorization with the backend server. Please check your connection and try again.'}
            </p>
            <div className="flex gap-2">
              {phase === 'error' && user && (
                <button
                  type="button"
                  onClick={() => void handleRefreshDevice()}
                  className="flex-1 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 cursor-pointer"
                >
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => void signOutOwner()}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 hover:border-rose-500/40 cursor-pointer"
              >
                Switch Account
              </button>
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[10px] text-slate-500">
          <span>End-to-end Firebase Auth</span>
          <span>5 Agents Protected</span>
        </div>
      </div>
    </div>
  );
}
