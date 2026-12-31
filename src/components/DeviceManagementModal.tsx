import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Laptop,
  Loader2,
  LogOut,
  Monitor,
  Pencil,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Trash2,
  X,
} from 'lucide-react';
import {
  approveDeviceById,
  clearCachedDeviceName,
  deleteDeviceById,
  fetchAllDevices,
  fetchDeviceNotifications,
  markDeviceNotificationsRead,
  renameDeviceById,
  revokeDeviceById,
  type DesktopBridgeInfo,
  type DeviceNotification,
  type DeviceRecord,
} from '../services/DeviceAuthService';
import { signOutOwner } from '../firebase';

interface DeviceManagementModalProps {
  open: boolean;
  onClose: () => void;
  currentDeviceId: string;
  ownerEmail: string;
  onPendingCountChange?: (count: number) => void;
}

function formatTime(ts?: number): string {
  if (!ts) return 'Never';
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Unknown';
  }
}

export function DeviceManagementModal({
  open,
  onClose,
  currentDeviceId,
  ownerEmail,
  onPendingCountChange,
}: DeviceManagementModalProps) {
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [notifications, setNotifications] = useState<DeviceNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [desktopInfo, setDesktopInfo] = useState<DesktopBridgeInfo | null>(null);
  const [desktopBusy, setDesktopBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [devRes, notifRes] = await Promise.all([
        fetchAllDevices(),
        fetchDeviceNotifications(),
      ]);
      setDevices(devRes.devices);
      setNotifications(notifRes.notifications);
      onPendingCountChange?.(devRes.pendingCount);
      if (window.myraDesktop) {
        const info = await window.myraDesktop.getInfo().catch(() => null);
        setDesktopInfo(info);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load devices.');
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    if (!open) return;
    void loadAll();
  }, [open, loadAll]);

  if (!open) return null;

  const approvedCount = devices.filter((d) => d.status === 'approved').length;
  const pendingCount = devices.filter((d) => d.status === 'pending').length;
  const revokedCount = devices.filter((d) => d.status === 'revoked').length;
  const unreadNotifications = notifications.filter((n) => !n.read);

  const handleCopy = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleApprove = async (deviceId: string) => {
    setBusyId(deviceId);
    setError(null);
    try {
      const res = await approveDeviceById(deviceId);
      setDevices((prev) => prev.map((d) => (d.id === deviceId ? res.device : d)));
      onPendingCountChange?.(res.pendingCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve device.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (deviceId: string) => {
    setBusyId(deviceId);
    setError(null);
    try {
      const res = await revokeDeviceById(deviceId);
      setDevices((prev) => prev.map((d) => (d.id === deviceId ? res.device : d)));
      onPendingCountChange?.(res.pendingCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke device.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (deviceId: string) => {
    setBusyId(deviceId);
    setError(null);
    try {
      await deleteDeviceById(deviceId);
      setDevices((prev) => prev.filter((d) => d.id !== deviceId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove device.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveName = async (deviceId: string) => {
    const clean = editingName.trim();
    if (!clean) {
      setEditingId(null);
      return;
    }
    setBusyId(deviceId);
    setError(null);
    try {
      const updated = await renameDeviceById(deviceId, clean);
      setDevices((prev) => prev.map((d) => (d.id === deviceId ? updated : d)));
      if (deviceId === currentDeviceId) clearCachedDeviceName(updated.deviceName);
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename device.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markDeviceNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      // Non-fatal
    }
  };

  const handleToggleStartup = async () => {
    if (!window.myraDesktop || !desktopInfo) return;
    setDesktopBusy(true);
    try {
      const next = await window.myraDesktop.setLaunchAtStartup(!desktopInfo.launchAtStartup);
      setDesktopInfo((prev) => (prev ? { ...prev, launchAtStartup: next } : prev));
    } finally {
      setDesktopBusy(false);
    }
  };

  const handleToggleClapWake = async () => {
    if (!window.myraDesktop || !desktopInfo) return;
    setDesktopBusy(true);
    try {
      const next = await window.myraDesktop.setClapWakeEnabled(!desktopInfo.clapWakeEnabled);
      const refreshed = await window.myraDesktop.getInfo().catch(() => null);
      setDesktopInfo(refreshed ?? (desktopInfo ? { ...desktopInfo, clapWakeEnabled: next } : null));
    } finally {
      setDesktopBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Owner Device Management"
    >
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-cyan-500/30 bg-[#050d1a] text-slate-100 shadow-2xl shadow-cyan-950/40 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-cyan-500/20 bg-slate-950/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/10 text-cyan-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base md:text-lg font-semibold tracking-wide text-white truncate">
                Owner Administration &amp; Device Authorization
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Verified Owner: <span className="text-cyan-300">{ownerEmail}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/15 transition cursor-pointer"
              title="Refresh devices"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void signOutOwner()}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-rose-300 hover:border-rose-500/40 transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700/80 bg-slate-900/80 p-1.5 text-slate-400 hover:text-white hover:border-cyan-500/40 transition cursor-pointer"
              aria-label="Close Device Management"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* KPI Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Total Devices</div>
              <div className="mt-1 text-2xl font-semibold text-white">{devices.length}</div>
            </div>
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3.5">
              <div className="text-[11px] uppercase tracking-wider text-emerald-300/80">Approved</div>
              <div className="mt-1 text-2xl font-semibold text-emerald-300">{approvedCount}</div>
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-amber-950/20 p-3.5">
              <div className="text-[11px] uppercase tracking-wider text-amber-300/80">Pending</div>
              <div className="mt-1 text-2xl font-semibold text-amber-300">{pendingCount}</div>
            </div>
            <div className="rounded-xl border border-rose-500/25 bg-rose-950/20 p-3.5">
              <div className="text-[11px] uppercase tracking-wider text-rose-300/80">Revoked</div>
              <div className="mt-1 text-2xl font-semibold text-rose-300">{revokedCount}</div>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
              <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Unread Notifications */}
          {unreadNotifications.length > 0 && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                  <Bell className="h-4 w-4 text-amber-400" />
                  <span>{unreadNotifications.length} New Authorization Alert{unreadNotifications.length > 1 ? 's' : ''}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  className="text-[11px] text-amber-300 hover:underline cursor-pointer"
                >
                  Mark all read
                </button>
              </div>
              <div className="space-y-1.5 max-h-28 overflow-y-auto pr-1">
                {unreadNotifications.slice(0, 5).map((n) => (
                  <div key={n.id} className="text-xs text-amber-100/90 flex justify-between gap-2">
                    <span className="truncate">{n.message}</span>
                    <span className="text-[10px] text-amber-300/70 shrink-0">{formatTime(n.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Desktop Controls (only inside Electron Windows app) */}
          {desktopInfo && (
            <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/15 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 text-sm font-medium text-cyan-200">
                  <Monitor className="h-4 w-4 text-cyan-400" />
                  <span>MYRA Windows Desktop Controls</span>
                </div>
                <p className="text-xs text-slate-400 truncate">
                  Server: {desktopInfo.serverUrl} · Storage:{' '}
                  {desktopInfo.secureStorageAvailable ? 'Windows Encrypted' : 'Protected Local'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={desktopBusy}
                  onClick={() => void handleToggleStartup()}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    desktopInfo.launchAtStartup
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-500/40'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  {desktopInfo.launchAtStartup ? 'Starts with Windows' : 'Enable Startup Launch'}
                </button>
                <button
                  type="button"
                  disabled={desktopBusy}
                  onClick={() => void handleToggleClapWake()}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    desktopInfo.clapWakeEnabled
                      ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-500/40'
                  }`}
                >
                  Clap-to-Wake: {desktopInfo.clapWakeEnabled ? 'On' : 'Paused'}
                </button>
              </div>
            </div>
          )}

          {/* Registered Devices List */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Registered Laptops &amp; Browsers
            </h3>

            {loading && devices.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                Loading device registry…
              </div>
            ) : devices.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
                No devices registered yet.
              </div>
            ) : (
              <div className="space-y-3">
                {devices.map((device) => {
                  const isCurrent = device.id === currentDeviceId;
                  const isBusy = busyId === device.id;
                  const statusTone =
                    device.status === 'approved'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                      : device.status === 'pending'
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                        : 'border-rose-500/40 bg-rose-500/10 text-rose-300';

                  return (
                    <div
                      key={device.id}
                      className={`rounded-xl border p-4 transition ${
                        device.status === 'pending'
                          ? 'border-amber-500/35 bg-amber-950/15'
                          : isCurrent
                            ? 'border-cyan-500/35 bg-cyan-950/15'
                            : 'border-slate-800 bg-slate-900/55'
                      }`}
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-cyan-300">
                            {device.appMode === 'desktop' ? (
                              <Laptop className="h-4 w-4" />
                            ) : (
                              <Monitor className="h-4 w-4" />
                            )}
                          </div>

                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {editingId === device.id ? (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={editingName}
                                    onChange={(e) => setEditingName(e.target.value)}
                                    maxLength={80}
                                    className="rounded-md border border-cyan-500/50 bg-slate-950 px-2 py-0.5 text-sm text-white focus:outline-none"
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') void handleSaveName(device.id);
                                      if (e.key === 'Escape') setEditingId(null);
                                    }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveName(device.id)}
                                    className="rounded p-1 text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
                                    aria-label="Save name"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <span className="text-sm font-semibold text-white truncate">
                                    {device.deviceName}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingId(device.id);
                                      setEditingName(device.deviceName);
                                    }}
                                    className="text-slate-500 hover:text-cyan-300 transition cursor-pointer"
                                    aria-label="Rename device"
                                  >
                                    <Pencil className="h-3 w-3" />
                                  </button>
                                </>
                              )}

                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize ${statusTone}`}
                              >
                                {device.status === 'approved' && <CheckCircle2 className="h-3 w-3" />}
                                {device.status === 'pending' && <Clock className="h-3 w-3" />}
                                {device.status === 'revoked' && <ShieldOff className="h-3 w-3" />}
                                {device.status}
                              </span>

                              {isCurrent && (
                                <span className="rounded-md border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-medium text-cyan-200">
                                  This Device
                                </span>
                              )}
                              {device.isPrimary && (
                                <span className="rounded-md border border-indigo-500/35 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-200">
                                  Primary
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                              <button
                                type="button"
                                onClick={() => void handleCopy(device.id)}
                                className="inline-flex items-center gap-1 font-mono text-cyan-300/90 hover:text-cyan-200 cursor-pointer"
                                title="Copy Device Registration ID"
                              >
                                {device.id}
                                {copiedId === device.id ? (
                                  <Check className="h-3 w-3 text-emerald-400" />
                                ) : (
                                  <Copy className="h-3 w-3 opacity-70" />
                                )}
                              </button>
                              <span>{device.platform}</span>
                              <span>·</span>
                              <span className="capitalize">{device.appMode}</span>
                              <span>·</span>
                              <span>Last active: {formatTime(device.lastActiveAt)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {device.status !== 'approved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleApprove(device.id)}
                              className="flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 transition disabled:opacity-50 cursor-pointer"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              )}
                              Approve Device
                            </button>
                          )}

                          {device.status === 'approved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRevoke(device.id)}
                              className="flex items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25 transition disabled:opacity-50 cursor-pointer"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <ShieldOff className="h-3.5 w-3.5" />
                              )}
                              Revoke Access
                            </button>
                          )}

                          {!isCurrent && device.status === 'revoked' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(device.id)}
                              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-400 hover:text-rose-300 hover:border-rose-500/40 transition disabled:opacity-50 cursor-pointer"
                              title="Remove revoked record"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
