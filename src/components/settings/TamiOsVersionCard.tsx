import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Globe, RefreshCw, Sparkles, WifiOff } from 'lucide-react';
import { useLanguage } from '@/src/context/LanguageContext';
import { TamiGradientSpinner } from '@/src/components/ui/TamiGradientSpinner';
import { TAMI_ICON_STROKE } from '@/src/components/ui/TamiIcons';

type UpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'update_available'
  | 'error';

interface VersionApiResponse {
  ok: boolean;
  osName?: string;
  version?: string;
  buildGeneration?: string;
  defaultCountry?: string;
  channel?: 'production' | 'preview' | 'development' | 'local';
  isProductionDeployment?: boolean;
  deploymentId?: string | null;
  commitSha?: string | null;
  serverTimeMs?: number;
}

const COUNTRY_STORAGE_KEY = 'tami_os_country_code';
const COUNTRY_OPTIONS: Array<{ code: string; label: string }> = [
  { code: 'vn', label: 'VN · Việt Nam' },
  { code: 'us', label: 'US · United States' },
  { code: 'fr', label: 'FR · France' },
  { code: 'jp', label: 'JP · Japan' },
  { code: 'sg', label: 'SG · Singapore' },
  { code: 'kr', label: 'KR · Korea' },
  { code: 'gb', label: 'GB · United Kingdom' },
  { code: 'de', label: 'DE · Germany' },
];

const CLIENT_VERSION =
  typeof __TAMI_APP_VERSION__ !== 'undefined' ? __TAMI_APP_VERSION__ : '27.0';
const CLIENT_GEN =
  typeof __TAMI_BUILD_GENERATION__ !== 'undefined' ? __TAMI_BUILD_GENERATION__ : 'C26';
const DEFAULT_COUNTRY =
  typeof __TAMI_DEFAULT_COUNTRY__ !== 'undefined' ? __TAMI_DEFAULT_COUNTRY__ : 'vn';
const CLIENT_ENV =
  typeof __TAMI_CLIENT_ENV__ !== 'undefined' ? __TAMI_CLIENT_ENV__ : 'local';
const CLIENT_COMMIT =
  typeof __TAMI_CLIENT_COMMIT__ !== 'undefined' ? __TAMI_CLIENT_COMMIT__ : '';
const CLIENT_DEPLOYMENT_ID =
  typeof __TAMI_CLIENT_DEPLOYMENT_ID__ !== 'undefined' ? __TAMI_CLIENT_DEPLOYMENT_ID__ : '';

function sanitizeCountryCode(raw?: string | null): string {
  const cleaned = (raw || DEFAULT_COUNTRY || 'vn')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .slice(0, 2);
  return cleaned.length === 2 ? cleaned : 'vn';
}

function compareSemverStrings(a: string, b: string): number {
  const partsA = a.split('.').map((n) => parseInt(n, 10) || 0);
  const partsB = b.split('.').map((n) => parseInt(n, 10) || 0);
  const maxLen = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < maxLen; i += 1) {
    const va = partsA[i] ?? 0;
    const vb = partsB[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function formatTamiBuildId(
  version: string,
  countryCode: string,
  generation = CLIENT_GEN
): string {
  const major = (version || '27.0').split('.')[0]?.replace(/[^0-9]/g, '') || '27';
  const safeCountry = sanitizeCountryCode(countryCode);
  return `${generation}-${major}T${version}-${safeCountry}`;
}

export function TamiOsVersionCard() {
  const { language } = useLanguage();
  const isVi = language === 'vi';

  const [countryCode, setCountryCode] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(COUNTRY_STORAGE_KEY);
      return sanitizeCountryCode(saved || DEFAULT_COUNTRY);
    } catch {
      return sanitizeCountryCode(DEFAULT_COUNTRY);
    }
  });

  const [status, setStatus] = useState<UpdateCheckStatus>('idle');
  const [serverVersion, setServerVersion] = useState<string | null>(null);
  const [serverBuildId, setServerBuildId] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);

  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const buildId = useMemo(
    () => formatTamiBuildId(CLIENT_VERSION, countryCode, CLIENT_GEN),
    [countryCode]
  );

  const handleCountryChange = (nextCode: string) => {
    const clean = sanitizeCountryCode(nextCode);
    setCountryCode(clean);
    try {
      localStorage.setItem(COUNTRY_STORAGE_KEY, clean);
    } catch {
      // Ignore storage failure
    }
  };

  const handleCheckForUpdates = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setStatus('checking');
    setServerVersion(null);
    setServerBuildId(null);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);

    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (!res.ok) {
        setStatus('error');
        return;
      }

      const data = (await res.json()) as VersionApiResponse;
      if (!data || !data.ok || typeof data.version !== 'string') {
        setStatus('error');
        return;
      }

      // Check Service Worker registration in parallel for updated precache bundle
      let hasWaitingSwUpdate = false;
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const reg of regs) {
            await reg.update();
            if (reg.waiting) {
              hasWaitingSwUpdate = true;
            }
          }
        } catch {
          // Non-fatal if SW unavailable
        }
      }

      // Preview / Development deployments must NEVER trigger updates for Production clients
      if (!data.isProductionDeployment && CLIENT_ENV === 'production') {
        setStatus('up_to_date');
        return;
      }

      const remoteVersion = data.version.trim();
      const versionDiff = compareSemverStrings(remoteVersion, CLIENT_VERSION) > 0;

      const remoteBuildIdentity = data.deploymentId || data.commitSha || '';
      const clientBuildIdentity = CLIENT_DEPLOYMENT_ID || CLIENT_COMMIT || '';
      const productionBundleChanged = Boolean(
        data.isProductionDeployment &&
          remoteBuildIdentity &&
          clientBuildIdentity &&
          remoteBuildIdentity !== clientBuildIdentity
      );

      if (versionDiff || productionBundleChanged || (data.isProductionDeployment && hasWaitingSwUpdate)) {
        const nextGen = data.buildGeneration || CLIENT_GEN;
        setServerVersion(remoteVersion);
        setServerBuildId(formatTamiBuildId(remoteVersion, countryCode, nextGen));
        setStatus('update_available');
      } else {
        setStatus('up_to_date');
      }
    } catch {
      setStatus('error');
    } finally {
      window.clearTimeout(timeoutId);
      inFlightRef.current = false;
    }
  }, [countryCode]);

  const handleReloadNow = useCallback(async () => {
    if (reloading) return;
    setReloading(true);
    try {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const reg of regs) {
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          await reg.update().catch(() => {});
        }
      }
      if (typeof window !== 'undefined' && 'caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((key) => window.caches.delete(key)));
      }
    } catch {
      // Proceed with reload even if cache purge encounters locked entry
    } finally {
      window.location.reload();
    }
  }, [reloading]);

  return (
    <section
      aria-label="TamiOS version"
      className="relative overflow-hidden rounded-[24px] bg-[#181B24]/88 backdrop-blur-2xl border border-white/[0.11] shadow-[0_20px_50px_-22px_rgba(0,0,0,0.7)] px-6 py-7 sm:px-8 sm:py-8 text-center"
    >
      {/* Subtle optical liquid wave refraction backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.17] bg-cover bg-center scale-105"
        style={{
          backgroundImage:
            "url('/assets/aistudio/file_000000002c70820694e13a6751c2720f_40b33671.png')",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#181B24]/55 via-[#181B24]/78 to-[#14161D]/92"
      />

      <div className="relative z-10 flex flex-col items-center space-y-4">
        {/* Top OS Label */}
        <span className="text-xs font-bold tracking-[0.2em] uppercase text-[#9CA3AF]">
          TamiOS
        </span>

        {/* Hero Version Number */}
        <div className="py-1 select-none">
          <span className="text-5xl sm:text-6xl font-extrabold tracking-tight bg-gradient-to-r from-[#A855F7] via-[#F97316] to-[#EF4444] bg-clip-text text-transparent">
            {CLIENT_VERSION}
          </span>
        </div>

        {/* Build ID & Country Code Switcher */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="px-3 py-1 rounded-xl bg-white/[0.06] border border-white/[0.10] text-xs font-semibold tracking-wide text-[#E5E7EB] tabular-nums">
            {buildId}
          </span>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/[0.05] border border-white/[0.08] text-[11px] font-semibold text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors cursor-pointer">
            <Globe strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5 shrink-0" />
            <select
              aria-label={isVi ? 'Mã khu vực bản dựng' : 'Build region code'}
              value={countryCode}
              onChange={(e) => handleCountryChange(e.target.value)}
              className="bg-transparent text-[#E5E7EB] focus:outline-none cursor-pointer uppercase"
            >
              {COUNTRY_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code} className="bg-[#1B1E28] text-[#F3F4F6]">
                  {opt.code.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Live Update Status Feedback */}
        {status === 'update_available' && (
          <div className="w-full max-w-md rounded-2xl bg-white/[0.06] border border-[#F97316]/35 px-4 py-3 text-left space-y-2.5">
            <div className="flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-bold text-[#F3F4F6]">New version available</p>
                <p className="text-xs text-[#9CA3AF] leading-relaxed">
                  {isVi
                    ? `Bản phát hành Production ${serverBuildId || serverVersion || 'mới'} đã sẵn sàng cho trình duyệt và PWA.`
                    : `Production release ${serverBuildId || serverVersion || ''} is ready for your browser & installed PWA.`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleReloadNow()}
              disabled={reloading}
              className="w-full min-h-[38px] px-4 rounded-xl bg-gradient-to-r from-[#8B5CF6] via-[#F97316] to-[#EF4444] text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-60"
            >
              {reloading ? (
                <TamiGradientSpinner size={14} />
              ) : (
                <RefreshCw strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5" />
              )}
              <span>Reload now</span>
            </button>
          </div>
        )}

        {status === 'up_to_date' && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 text-xs font-semibold text-emerald-300">
            <CheckCircle2 strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 shrink-0" />
            <span>You&apos;re up to date</span>
          </div>
        )}

        {status === 'error' && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-red-500/12 border border-red-500/25 text-xs font-semibold text-red-300">
            <WifiOff strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 shrink-0" />
            <span>Unable to check for updates</span>
          </div>
        )}

        {/* Primary Check Button */}
        <div className="pt-1 w-full max-w-xs">
          <button
            type="button"
            disabled={status === 'checking' || reloading}
            onClick={() => void handleCheckForUpdates()}
            className="w-full min-h-[42px] px-5 rounded-2xl bg-white/[0.08] hover:bg-white/[0.13] border border-white/[0.14] text-sm font-bold text-[#F3F4F6] inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60 cursor-pointer"
          >
            {status === 'checking' ? (
              <>
                <TamiGradientSpinner size={15} />
                <span>{isVi ? 'Đang kiểm tra...' : 'Checking...'}</span>
              </>
            ) : (
              <>
                <RefreshCw strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#F97316]" />
                <span>Check for updates</span>
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
