import React, { useEffect, useState } from 'react';
import {
  Ban,
  Bell,
  Check,
  ChevronRight,
  Eye,
  FileText,
  Languages,
  Lock,
  LogIn,
  LogOut,
  MessageSquare,
  Moon,
  PhoneCall,
  Play,
  RotateCcw,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Sunset,
  Timer,
  User,
  UserPlus,
  Volume2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { GlassCard } from '@/src/components/ui/GlassCard';
import { Avatar } from '@/src/components/ui/Avatar';
import { IOSToggleSwitch } from '@/src/components/ui/IOSToggleSwitch';
import { PWAInstallButton } from '@/src/components/ui/PWAInstallButton';
import { AccountVerificationSection } from '@/src/components/settings/AccountVerificationSection';
import { TamiOsVersionCard } from '@/src/components/settings/TamiOsVersionCard';
import { PolicyModal } from '@/src/components/legal/PolicyModal';
import type { PolicyDocumentId } from '@/src/data/policies';
import { useTheme } from '@/src/context/ThemeContext';
import { useLanguage } from '@/src/context/LanguageContext';
import { useAppState } from '@/src/context/AppStateContext';
import { useLiquidGlass } from '@/src/context/LiquidGlassContext';
import {
  callAudioManager,
  type IncomingRingtonePreference,
} from '@/src/lib/audio/callAudioManager';
import { getUserProfile } from '@/src/lib/firebase/authService';
import type { PresencePrivacy, UserProfile } from '@/src/types/tami';

interface GlassSliderRowProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (val: number) => void;
}

function GlassSliderRow({ id, label, value, min, max, unit, onChange }: GlassSliderRowProps) {
  const pct = ((value - min) / Math.max(1, max - min)) * 100;
  return (
    <div className="space-y-2 py-1">
      <div className="flex items-center justify-between gap-3">
        <label
          htmlFor={id}
          className="text-sm font-semibold text-[var(--tami-text-primary)] leading-snug"
        >
          {label}
        </label>
        <span className="text-xs font-bold text-[var(--tami-accent-text)] tabular-nums px-2 py-0.5 rounded-lg tami-glass-subtle shrink-0">
          {value}
          {unit}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ '--range-pct': `${pct.toFixed(1)}%` } as React.CSSProperties}
        className="tami-range"
      />
    </div>
  );
}

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { language, setLanguage, dict } = useLanguage();
  const {
    currentUser,
    isAuthenticated,
    unreadNotificationsCount,
    navigate,
    openUserProfile,
    logoutSession,
    updateProfile,
    compactFeed,
    setCompactFeed,
    blockedUserIds,
    unblockUserAccount,
    resolveDisplayName,
    pushToast,
  } = useAppState();
  const {
    settings,
    updateDockSetting,
    updateSystemSetting,
    resetDockSettings,
    resetAllSettings,
  } = useLiquidGlass();

  const [ringtonePref, setRingtonePref] = useState<IncomingRingtonePreference>(() =>
    callAudioManager.getIncomingPreference()
  );
  const [previewingSound, setPreviewingSound] = useState<string | null>(null);
  const [blockedProfilesMap, setBlockedProfilesMap] = useState<Record<string, UserProfile>>({});
  const [policyModalTab, setPolicyModalTab] = useState<PolicyDocumentId | null>(null);

  useEffect(() => {
    if (blockedUserIds.length === 0) return;
    let cancelled = false;
    Promise.all(
      blockedUserIds.map(async (uid) => {
        if (blockedProfilesMap[uid]) return blockedProfilesMap[uid];
        return getUserProfile(uid);
      })
    ).then((profiles) => {
      if (cancelled) return;
      const next: Record<string, UserProfile> = {};
      for (const p of profiles) {
        if (p) next[p.id] = p;
      }
      setBlockedProfilesMap((prev) => ({ ...prev, ...next }));
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [blockedUserIds]);

  const [avatarProtection, setAvatarProtection] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tami_avatar_protection') !== 'false';
    } catch {
      return true;
    }
  });

  const [enterToSend, setEnterToSend] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tami_enter_to_send') !== 'false';
    } catch {
      return true;
    }
  });

  const [autoDownload, setAutoDownload] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tami_auto_download') !== 'false';
    } catch {
      return true;
    }
  });

  const [defaultDisappearingSec, setDefaultDisappearingSec] = useState<number>(() => {
    try {
      return Number(localStorage.getItem('tami_default_disappearing') || '0');
    } catch {
      return 0;
    }
  });

  const toggleAvatarProtection = (val: boolean) => {
    setAvatarProtection(val);
    try {
      localStorage.setItem('tami_avatar_protection', val ? 'true' : 'false');
    } catch {}
    pushToast(
      val
        ? 'Đã bật bảo vệ ảnh đại diện (hạn chế sao chép & tải về).'
        : 'Đã tắt bảo vệ ảnh đại diện.',
      'info'
    );
  };

  const toggleEnterToSend = (val: boolean) => {
    setEnterToSend(val);
    try {
      localStorage.setItem('tami_enter_to_send', val ? 'true' : 'false');
    } catch {}
  };

  const toggleAutoDownload = (val: boolean) => {
    setAutoDownload(val);
    try {
      localStorage.setItem('tami_auto_download', val ? 'true' : 'false');
    } catch {}
  };

  const selectDefaultDisappearing = (sec: number) => {
    setDefaultDisappearingSec(sec);
    try {
      localStorage.setItem('tami_default_disappearing', String(sec));
    } catch {}
    pushToast(
      sec > 0
        ? `Đã đặt thời gian tự hủy mặc định: ${sec === 86400 ? '24 giờ' : sec === 604800 ? '7 ngày' : '30 ngày'}.`
        : 'Đã tắt tự hủy tin nhắn mặc định.',
      'success'
    );
  };

  const handleRingtoneSelect = (pref: IncomingRingtonePreference) => {
    setRingtonePref(pref);
    callAudioManager.setIncomingPreference(pref);
    pushToast(
      pref === 'rooftop'
        ? 'Đã chọn nhạc chuông cuộc gọi đến: Rooftop Lemonade.'
        : 'Đã chọn nhạc chuông cuộc gọi đến: Chuông điện thoại.',
      'success'
    );
  };

  const handlePreview = (key: 'incomingMelodic' | 'callerWaiting' | 'incomingPhoneRing') => {
    if (previewingSound === key) {
      callAudioManager.stopAll();
      setPreviewingSound(null);
      return;
    }
    setPreviewingSound(key);
    callAudioManager.previewSound(key);
  };

  const handleResetDock = () => {
    resetDockSettings();
    pushToast(dict.settings.dockGlass.resetToast, 'success');
  };

  const handleResetAllLiquidGlass = () => {
    resetAllSettings();
    pushToast(dict.settings.liquidGlass.resetAllToast, 'success');
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-3xl space-y-5"
    >
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--tami-text-primary)]">
          {dict.settings.title}
        </h1>
        <p className="text-sm text-[var(--tami-text-secondary)] mt-1">
          {dict.settings.subtitle}
        </p>
      </div>

      {/* TamiOS 27.0 Version & Real Update Check Card */}
      <TamiOsVersionCard />

      {/* Mục 1: Tài khoản & Hồ sơ cá nhân (Account) */}
      <GlassCard padding="md" className="space-y-4">
        <div className="border-b border-[var(--tami-divider)] pb-2">
          <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
            <User className="w-4 h-4 text-[var(--tami-accent-text)]" />
            <span>1. Tài khoản & Hồ sơ</span>
          </h2>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <Avatar src={currentUser.avatarUrl} name={currentUser.name} size="md" />
            <div className="min-w-0">
              <p className="text-base font-bold text-[var(--tami-text-primary)] truncate">
                {isAuthenticated
                  ? currentUser.name
                  : language === 'vi'
                    ? 'Tài khoản Tami Chat'
                    : 'Tami Chat Account'}
              </p>
              <p className="text-xs text-[var(--tami-text-muted)] truncate">
                {isAuthenticated
                  ? `@${currentUser.username}`
                  : language === 'vi'
                    ? 'Đăng nhập để đồng bộ hồ sơ, tin nhắn & cuộc gọi'
                    : 'Sign in to sync profile, chats & calls'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAuthenticated ? (
              <>
                <button
                  type="button"
                  onClick={() => openUserProfile(currentUser.id)}
                  className="min-h-[40px] px-3.5 rounded-xl tami-glass-subtle text-xs font-bold text-[var(--tami-text-primary)] hover:bg-[var(--tami-glass)] inline-flex items-center gap-1.5 transition-colors"
                >
                  <User className="w-3.5 h-3.5 text-[var(--tami-accent-text)]" />
                  <span>{dict.nav.profile}</span>
                </button>
                <button
                  type="button"
                  onClick={logoutSession}
                  className="min-h-[40px] px-3.5 rounded-xl tami-glass-subtle text-xs font-bold text-[var(--tami-text-secondary)] hover:text-red-500 inline-flex items-center gap-1.5 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{dict.nav.logout}</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navigate('login')}
                  className="min-h-[40px] px-4 rounded-xl tami-gradient text-white text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-105 transition-all"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{dict.nav.login}</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('register')}
                  className="min-h-[40px] px-3.5 rounded-xl tami-glass-subtle text-xs font-bold text-[var(--tami-text-primary)] hover:bg-[var(--tami-glass)] inline-flex items-center gap-1.5 transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5 text-[var(--tami-accent-text)]" />
                  <span>{dict.auth.switchToRegister}</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-[var(--tami-divider)] flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => navigate('notifications')}
            className="min-h-[42px] px-3.5 rounded-xl tami-glass-subtle hover:bg-[var(--tami-glass)] text-xs font-bold text-[var(--tami-text-primary)] inline-flex items-center gap-2 transition-colors"
          >
            <Bell className="w-4 h-4 text-[var(--tami-accent-text)]" />
            <span>{dict.nav.notifications}</span>
            {unreadNotificationsCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full tami-gradient text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                {unreadNotificationsCount}
              </span>
            )}
            <ChevronRight className="w-3.5 h-3.5 text-[var(--tami-text-muted)]" />
          </button>

          <PWAInstallButton compact />
        </div>
      </GlassCard>

      {/* Mục 2: Quyền riêng tư & bảo mật (Privacy & Security) */}
      <GlassCard padding="md" className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
            <Shield className="w-4 h-4 text-[var(--tami-accent-text)]" />
            <span>2. Quyền riêng tư & Bảo mật</span>
          </h2>
          <p className="text-sm text-[var(--tami-text-secondary)] mt-0.5">
            Bảo vệ danh tính cá nhân, ảnh đại diện và quyền riêng tư trong ứng dụng.
          </p>
        </div>

        <div className="divide-y divide-[var(--tami-divider)]">
          {/* Avatar Anti-copy Protection */}
          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
                Bảo vệ ảnh đại diện (Chống sao chép & tải xuống)
              </p>
              <p className="text-xs text-[var(--tami-text-muted)] leading-relaxed">
                Ngăn chặn nhấp chuột phải, kéo thả và tải ảnh đại diện của bạn về máy trái phép.
              </p>
            </div>
            <IOSToggleSwitch
              checked={avatarProtection}
              onChange={toggleAvatarProtection}
              ariaLabel="Bảo vệ ảnh đại diện"
              size="md"
            />
          </div>

          {/* 3-Tier Presence Privacy */}
          <div className="py-3 space-y-2.5">
            <div>
              <p className="text-sm font-semibold text-[var(--tami-text-primary)] flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-[var(--tami-accent-text)]" />
                <span>Ai có thể xem trạng thái hoạt động & truy cập gần nhất</span>
              </p>
              <p className="text-xs text-[var(--tami-text-muted)] leading-relaxed mt-0.5">
                Kiểm soát quyền xem chấm trạng thái trực tuyến, bận và thời điểm hoạt động gần nhất của bạn.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: 'everyone' as PresencePrivacy, label: 'Mọi người', desc: 'Tất cả người dùng' },
                  { id: 'followers' as PresencePrivacy, label: 'Người theo dõi', desc: 'Chỉ người bạn kết nối' },
                  { id: 'nobody' as PresencePrivacy, label: 'Không ai', desc: 'Ẩn hoàn toàn' },
                ] as const
              ).map((tier) => {
                const currentTier: PresencePrivacy =
                  currentUser.presencePrivacy ||
                  (currentUser.showLastSeen === false ? 'nobody' : 'everyone');
                const active = currentTier === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => {
                      void updateProfile({
                        presencePrivacy: tier.id,
                        showLastSeen: tier.id !== 'nobody',
                      });
                      pushToast(`Đã cập nhật quyền xem trạng thái: ${tier.label}.`, 'success');
                    }}
                    className={`min-h-[48px] px-3 py-2 rounded-2xl text-left transition-all ${
                      active
                        ? 'tami-gradient text-white shadow-sm'
                        : 'tami-glass-subtle text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)]'
                    }`}
                  >
                    <p className="text-xs font-bold">{tier.label}</p>
                    <p className={`text-[10px] ${active ? 'text-white/85' : 'text-[var(--tami-text-muted)]'}`}>
                      {tier.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Email Search */}
          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
                Cho phép tìm kiếm tài khoản bằng Email
              </p>
              <p className="text-xs text-[var(--tami-text-muted)] leading-relaxed">
                Khi bật, người dùng khác có thể tìm thấy tài khoản của bạn qua email đăng ký.
              </p>
            </div>
            <IOSToggleSwitch
              checked={currentUser.allowEmailSearch ?? false}
              onChange={(val) => updateProfile({ allowEmailSearch: val })}
              ariaLabel="Cho phép tìm kiếm tài khoản bằng Email"
              size="md"
            />
          </div>

          {/* Blocked Users Management */}
          <div className="pt-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-[var(--tami-text-primary)] flex items-center gap-1.5">
                  <Ban className="w-4 h-4 text-red-500" />
                  <span>Danh sách người dùng đã chặn ({blockedUserIds.length})</span>
                </p>
                <p className="text-xs text-[var(--tami-text-muted)] leading-relaxed mt-0.5">
                  Người bị chặn sẽ không thể nhắn tin, gọi điện hoặc xem trạng thái hoạt động của bạn.
                </p>
              </div>
            </div>

            {blockedUserIds.length === 0 ? (
              <p className="text-xs text-[var(--tami-text-muted)] italic py-1">
                Bạn chưa chặn tài khoản nào.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {blockedUserIds.map((uid) => {
                  const prof = blockedProfilesMap[uid];
                  const label = resolveDisplayName(uid, prof?.name || uid);
                  return (
                    <div
                      key={uid}
                      className="px-3 py-2 rounded-2xl tami-glass-subtle flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={prof?.avatarUrl} name={label} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--tami-text-primary)] truncate">
                            {label}
                          </p>
                          <p className="text-[11px] text-[var(--tami-text-muted)] truncate">
                            {prof?.username ? `@${prof.username}` : uid}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void unblockUserAccount(uid)}
                        className="min-h-[32px] px-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-500 text-xs font-bold shrink-0 transition-colors"
                      >
                        Bỏ chặn
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </GlassCard>

      {/* Mục 3: Cài đặt tin nhắn (Chat Settings) */}
      <GlassCard padding="md" className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[var(--tami-accent-text)]" />
            <span>3. Cài đặt tin nhắn</span>
          </h2>
          <p className="text-sm text-[var(--tami-text-secondary)] mt-0.5">
            Quản lý hành vi trò chuyện, thời gian tự xóa và phương tiện tải về.
          </p>
        </div>

        <div className="space-y-3.5">
          <div>
            <label className="text-sm font-semibold text-[var(--tami-text-primary)] block mb-1">
              Thời gian tự hủy tin nhắn mặc định
            </label>
            <p className="text-xs text-[var(--tami-text-muted)] mb-2.5">
              Áp dụng thời gian tự xóa mặc định cho các cuộc trò chuyện mới.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { sec: 0, label: 'Tắt' },
                { sec: 86400, label: '24 giờ' },
                { sec: 604800, label: '7 ngày' },
                { sec: 2592000, label: '30 ngày' },
              ].map((opt) => (
                <button
                  key={opt.sec}
                  type="button"
                  onClick={() => selectDefaultDisappearing(opt.sec)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-bold transition-all ${
                    defaultDisappearingSec === opt.sec
                      ? 'tami-gradient text-white shadow-sm'
                      : 'tami-glass-subtle text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--tami-divider)] flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
                Nhấn Enter để gửi tin nhắn
              </p>
              <p className="text-xs text-[var(--tami-text-muted)]">
                Tự động gửi khi nhấn Enter, Shift + Enter để xuống dòng.
              </p>
            </div>
            <IOSToggleSwitch
              checked={enterToSend}
              onChange={toggleEnterToSend}
              ariaLabel="Nhấn Enter để gửi tin nhắn"
              size="md"
            />
          </div>

          <div className="pt-2 border-t border-[var(--tami-divider)] flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
                Tự động tải phương tiện (Hình ảnh & Video)
              </p>
              <p className="text-xs text-[var(--tami-text-muted)]">
                Tải ảnh và video tự động khi có kết nối mạng ổn định.
              </p>
            </div>
            <IOSToggleSwitch
              checked={autoDownload}
              onChange={toggleAutoDownload}
              ariaLabel="Tự động tải phương tiện"
              size="md"
            />
          </div>
        </div>
      </GlassCard>

      {/* Mục 4: Giao diện & hiển thị (Appearance & Display) */}
      <GlassCard padding="md" className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--tami-accent-text)]" />
            <span>4. Giao diện & Hiển thị</span>
          </h2>
          <p className="text-sm text-[var(--tami-text-secondary)] mt-0.5">
            Lựa chọn 3 chế độ hiển thị phù hợp: Sáng, Tối và Ban đêm bảo vệ mắt.
          </p>
        </div>

        {/* 3 Theme Modes: Dark, Light, Night Mode */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Dark Mode */}
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`min-h-[56px] p-3.5 rounded-2xl flex flex-col justify-between text-left transition-all ${
              theme === 'dark'
                ? 'bg-[var(--tami-canvas-elevated)] border-2 border-amber-500 shadow-md'
                : 'tami-glass-subtle hover:bg-[var(--tami-glass)] border border-[var(--tami-glass-border)]'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="flex items-center gap-2 text-sm font-bold text-[var(--tami-text-primary)]">
                <Moon className={`w-4 h-4 ${theme === 'dark' ? 'text-amber-400' : ''}`} />
                <span>Chế độ Tối</span>
              </span>
              {theme === 'dark' && <Check className="w-4 h-4 text-amber-500 shrink-0" />}
            </div>
            <p className="text-[11px] text-[var(--tami-text-muted)] mt-1">
              Nền tối hiện đại, tương phản sắc nét
            </p>
          </button>

          {/* Light Mode */}
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`min-h-[56px] p-3.5 rounded-2xl flex flex-col justify-between text-left transition-all ${
              theme === 'light'
                ? 'bg-[var(--tami-canvas-elevated)] border-2 border-amber-500 shadow-md'
                : 'tami-glass-subtle hover:bg-[var(--tami-glass)] border border-[var(--tami-glass-border)]'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="flex items-center gap-2 text-sm font-bold text-[var(--tami-text-primary)]">
                <Sun className={`w-4 h-4 ${theme === 'light' ? 'text-amber-500' : ''}`} />
                <span>Chế độ Sáng</span>
              </span>
              {theme === 'light' && <Check className="w-4 h-4 text-amber-500 shrink-0" />}
            </div>
            <p className="text-[11px] text-[var(--tami-text-muted)] mt-1">
              Giao diện nền sáng trang nhã
            </p>
          </button>

          {/* Night Mode (Eye-care) */}
          <button
            type="button"
            onClick={() => setTheme('night')}
            className={`min-h-[56px] p-3.5 rounded-2xl flex flex-col justify-between text-left transition-all ${
              theme === 'night'
                ? 'bg-[var(--tami-canvas-elevated)] border-2 border-amber-500 shadow-md'
                : 'tami-glass-subtle hover:bg-[var(--tami-glass)] border border-[var(--tami-glass-border)]'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="flex items-center gap-2 text-sm font-bold text-[var(--tami-text-primary)]">
                <Sunset className={`w-4 h-4 ${theme === 'night' ? 'text-amber-400' : ''}`} />
                <span>Chế độ Ban đêm</span>
              </span>
              {theme === 'night' && <Check className="w-4 h-4 text-amber-500 shrink-0" />}
            </div>
            <p className="text-[11px] text-[var(--tami-text-muted)] mt-1">
              Tông ấm dịu mắt, giảm ánh sáng xanh
            </p>
          </button>
        </div>

        <div className="pt-2 border-t border-[var(--tami-divider)] flex items-center justify-between gap-4 min-h-[44px]">
          <div>
            <p className="text-sm font-medium text-[var(--tami-text-primary)]">
              {dict.settings.compactFeedLabel}
            </p>
            <p className="text-xs text-[var(--tami-text-muted)]">
              Thu gọn khoảng cách giữa các bài đăng trên bảng tin.
            </p>
          </div>
          <IOSToggleSwitch
            checked={compactFeed}
            onChange={setCompactFeed}
            ariaLabel={dict.settings.compactFeedLabel}
            size="md"
          />
        </div>
      </GlassCard>

      {/* Call Audio & Ringtone Settings (3 Provided MP3 Files) */}
      <GlassCard padding="md" className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-[var(--tami-accent-text)]" />
              <span>5. Âm thanh & Cuộc gọi</span>
            </h2>
            <p className="text-sm text-[var(--tami-text-secondary)] mt-0.5">
              Tách biệt rõ âm thanh cuộc gọi đến, nhạc chuông đổ chuông và nhạc chờ của người gọi.
            </p>
          </div>
          <Volume2 className="w-5 h-5 text-[var(--tami-accent-text)] shrink-0" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => handleRingtoneSelect('rooftop')}
            className={`min-h-[48px] px-4 rounded-xl text-left text-xs font-bold transition-all ${
              ringtonePref === 'rooftop'
                ? 'bg-[var(--tami-canvas-elevated)] text-[var(--tami-text-primary)] border border-[var(--tami-glass-specular)]'
                : 'tami-glass-subtle text-[var(--tami-text-secondary)]'
            }`}
          >
            <p>Cuộc gọi đến: Rooftop Lemonade</p>
            <p className="text-[11px] font-normal text-[var(--tami-text-muted)] mt-0.5">
              Âm thanh mặc định khi có cuộc gọi thoại / video đến
            </p>
          </button>
          <button
            type="button"
            onClick={() => handleRingtoneSelect('classic')}
            className={`min-h-[48px] px-4 rounded-xl text-left text-xs font-bold transition-all ${
              ringtonePref === 'classic'
                ? 'bg-[var(--tami-canvas-elevated)] text-[var(--tami-text-primary)] border border-[var(--tami-glass-specular)]'
                : 'tami-glass-subtle text-[var(--tami-text-secondary)]'
            }`}
          >
            <p>Chuông đổ chuông: Phone Ringing</p>
            <p className="text-[11px] font-normal text-[var(--tami-text-muted)] mt-0.5">
              Âm chuông điện thoại truyền thống khi đổ chuông
            </p>
          </button>
        </div>

        <div className="divide-y divide-[var(--tami-divider)] text-xs">
          {[
            { key: 'incomingMelodic' as const, label: 'Âm thanh 1 — Cuộc gọi đến (rooftop_lemonade.mp3)' },
            { key: 'callerWaiting' as const, label: 'Âm thanh 2 — Nhạc chờ người gọi (amber_morning_air.mp3)' },
            { key: 'incomingPhoneRing' as const, label: 'Âm thanh 3 — Nhạc chuông đổ chuông (phone-ringing.mp3)' },
          ].map((track) => {
            const playing = previewingSound === track.key;
            return (
              <div key={track.key} className="py-2.5 flex items-center justify-between gap-3">
                <span className="font-semibold text-[var(--tami-text-primary)] truncate">
                  {track.label}
                </span>
                <button
                  type="button"
                  onClick={() => handlePreview(track.key)}
                  className="min-h-[34px] px-3 rounded-xl tami-glass-subtle text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                >
                  {playing ? <Square className="w-3.5 h-3.5 text-red-500" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{playing ? 'Dừng' : 'Nghe thử'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </GlassCard>

      {/* Mục 6: Xác minh tài khoản & Doanh nghiệp (QR Tami + Kiểm duyệt) */}
      <AccountVerificationSection />

      {/* Liquid Glass Dock Control Panel */}
      <GlassCard padding="md" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[var(--tami-accent-text)] shrink-0" />
              <span>{dict.settings.dockGlass.title}</span>
            </h2>
            <p className="text-sm text-[var(--tami-text-secondary)] mt-0.5 leading-relaxed">
              {dict.settings.dockGlass.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetDock}
            className="min-h-[36px] px-3 rounded-xl tami-glass-subtle text-xs font-bold text-[var(--tami-text-primary)] hover:border-[#FF6500] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[var(--tami-accent-text)]" />
            <span>{dict.settings.dockGlass.reset}</span>
          </button>
        </div>

        <div className="space-y-3.5 pt-1">
          <GlassSliderRow
            id="dock-opacity-slider"
            label={dict.settings.dockGlass.opacity}
            value={settings.dock.opacity}
            min={0}
            max={100}
            unit="%"
            onChange={(val) => updateDockSetting('opacity', val)}
          />
          <GlassSliderRow
            id="dock-blur-slider"
            label={dict.settings.dockGlass.blur}
            value={settings.dock.blur}
            min={0}
            max={40}
            unit="px"
            onChange={(val) => updateDockSetting('blur', val)}
          />
          <GlassSliderRow
            id="dock-intensity-slider"
            label={dict.settings.dockGlass.glassIntensity}
            value={settings.dock.glassIntensity}
            min={0}
            max={100}
            unit="%"
            onChange={(val) => updateDockSetting('glassIntensity', val)}
          />
          <GlassSliderRow
            id="dock-dispersion-slider"
            label={dict.settings.dockGlass.dispersion}
            value={settings.dock.dispersion}
            min={0}
            max={100}
            unit="%"
            onChange={(val) => updateDockSetting('dispersion', val)}
          />
          <GlassSliderRow
            id="dock-edge-width-slider"
            label={dict.settings.dockGlass.edgeWidth}
            value={settings.dock.edgeWidth}
            min={1}
            max={12}
            unit="px"
            onChange={(val) => updateDockSetting('edgeWidth', val)}
          />
          <GlassSliderRow
            id="dock-lighting-slider"
            label={dict.settings.dockGlass.lightingIntensity}
            value={settings.dock.lightingIntensity}
            min={0}
            max={100}
            unit="%"
            onChange={(val) => updateDockSetting('lightingIntensity', val)}
          />
        </div>
      </GlassCard>

      {/* Centralized System-wide Liquid Glass Controls + Live Preview */}
      <GlassCard padding="md" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--tami-accent-text)] shrink-0" />
              <span>{dict.settings.liquidGlass.title}</span>
            </h2>
            <p className="text-sm text-[var(--tami-text-secondary)] mt-0.5 leading-relaxed">
              {dict.settings.liquidGlass.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetAllLiquidGlass}
            className="min-h-[36px] px-3 rounded-xl tami-glass-subtle text-xs font-bold text-[var(--tami-text-primary)] hover:border-[#FF6500] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[var(--tami-accent-text)]" />
            <span>{dict.settings.liquidGlass.resetAll}</span>
          </button>
        </div>

        {/* Live Glass Surface Preview */}
        <div className="relative overflow-hidden rounded-2xl p-4 sm:p-6 border border-[var(--tami-divider)]">
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none opacity-80"
            style={{
              background:
                'radial-gradient(circle at 15% 25%, rgba(0, 240, 255, 0.45) 0%, transparent 45%), radial-gradient(circle at 85% 75%, rgba(255, 0, 128, 0.45) 0%, transparent 50%), radial-gradient(circle at 50% 50%, rgba(255, 101, 0, 0.4) 0%, transparent 55%), radial-gradient(circle at 80% 20%, rgba(168, 85, 247, 0.35) 0%, transparent 45%)',
            }}
          />
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 tami-glass rounded-2xl p-4 sm:p-5">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--tami-accent-text)]">
                  {dict.settings.liquidGlass.previewLabel}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tami-glass-strong text-[#FF6500] border border-[var(--tami-glass-specular)]">
                  {dict.settings.liquidGlass.previewBadge}
                </span>
              </div>
              <p className="text-base font-bold text-[var(--tami-text-primary)]">
                {dict.settings.liquidGlass.previewCardTitle}
              </p>
              <p className="text-xs text-[var(--tami-text-secondary)] leading-relaxed max-w-md">
                {dict.settings.liquidGlass.previewCardDesc}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0 pt-2 sm:pt-0">
              <button
                type="button"
                onClick={() => pushToast(dict.settings.liquidGlass.previewCardTitle, 'info')}
                className="tami-glass-btn px-4 py-2 text-xs font-bold cursor-pointer"
              >
                {dict.settings.liquidGlass.previewButton}
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-3.5 pt-1">
          <GlassSliderRow
            id="sys-opacity-slider"
            label={dict.settings.liquidGlass.opacity}
            value={settings.system.opacity}
            min={0}
            max={100}
            unit="%"
            onChange={(val) => updateSystemSetting('opacity', val)}
          />
          <GlassSliderRow
            id="sys-blur-slider"
            label={dict.settings.liquidGlass.blur}
            value={settings.system.blur}
            min={0}
            max={40}
            unit="px"
            onChange={(val) => updateSystemSetting('blur', val)}
          />
          <GlassSliderRow
            id="sys-refraction-slider"
            label={dict.settings.liquidGlass.refraction}
            value={settings.system.refraction}
            min={0}
            max={100}
            unit="%"
            onChange={(val) => updateSystemSetting('refraction', val)}
          />
          <GlassSliderRow
            id="sys-dispersion-slider"
            label={dict.settings.liquidGlass.dispersion}
            value={settings.system.dispersion}
            min={0}
            max={100}
            unit="%"
            onChange={(val) => updateSystemSetting('dispersion', val)}
          />
          <GlassSliderRow
            id="sys-edge-width-slider"
            label={dict.settings.liquidGlass.edgeWidth}
            value={settings.system.edgeWidth}
            min={1}
            max={12}
            unit="px"
            onChange={(val) => updateSystemSetting('edgeWidth', val)}
          />
          <GlassSliderRow
            id="sys-highlight-slider"
            label={dict.settings.liquidGlass.highlight}
            value={settings.system.highlight}
            min={0}
            max={100}
            unit="%"
            onChange={(val) => updateSystemSetting('highlight', val)}
          />
          <GlassSliderRow
            id="sys-shadow-slider"
            label={dict.settings.liquidGlass.shadow}
            value={settings.system.shadow}
            min={0}
            max={100}
            unit="%"
            onChange={(val) => updateSystemSetting('shadow', val)}
          />
        </div>
      </GlassCard>

      {/* Language Switch */}
      <GlassCard padding="md" className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--tami-text-primary)]">
              {dict.settings.languageTitle}
            </h2>
            <p className="text-sm text-[var(--tami-text-secondary)] mt-0.5">
              {dict.settings.languageDesc}
            </p>
          </div>
          <Languages className="w-5 h-5 text-[var(--tami-accent-text)] shrink-0" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setLanguage('vi')}
            className={`min-h-[44px] px-4 rounded-xl text-sm font-bold transition-all ${
              language === 'vi'
                ? 'bg-[var(--tami-canvas-elevated)] text-[var(--tami-text-primary)] border border-[var(--tami-glass-specular)] shadow-sm'
                : 'tami-glass-subtle text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)]'
            }`}
          >
            Tiếng Việt
          </button>
          <button
            type="button"
            onClick={() => setLanguage('en')}
            className={`min-h-[44px] px-4 rounded-xl text-sm font-bold transition-all ${
              language === 'en'
                ? 'bg-[var(--tami-canvas-elevated)] text-[var(--tami-text-primary)] border border-[var(--tami-glass-specular)] shadow-sm'
                : 'tami-glass-subtle text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)]'
            }`}
          >
            English
          </button>
        </div>
      </GlassCard>

      {/* Legal, Terms of Service & Privacy Policy (v27.0) */}
      <GlassCard padding="md" className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[var(--tami-accent-text)] shrink-0" />
              <span>7. Điều khoản sử dụng & Chính sách quyền riêng tư</span>
            </h2>
            <p className="text-xs text-[var(--tami-text-muted)] mt-1">
              Phiên bản 27.0 – Official Release · Hiệu lực 05/12/2026 · Hệ sinh thái TamiOS 27.0 · TimeSO™
            </p>
          </div>
          <ShieldCheck className="w-5 h-5 text-[var(--tami-accent-text)] shrink-0" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setPolicyModalTab('terms')}
            className="min-h-[56px] p-3.5 rounded-2xl tami-glass-subtle hover:bg-[var(--tami-glass)] border border-[var(--tami-glass-border)] text-left flex items-center justify-between gap-3 transition-colors"
          >
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--tami-text-primary)]">
                Điều khoản dịch vụ & Chính sách sử dụng
              </p>
              <p className="text-[11px] text-[var(--tami-text-muted)] mt-0.5">
                Chương I–XII · Điều 1–39 · Phiên bản 27.0
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--tami-text-muted)] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setPolicyModalTab('privacy')}
            className="min-h-[56px] p-3.5 rounded-2xl tami-glass-subtle hover:bg-[var(--tami-glass)] border border-[var(--tami-glass-border)] text-left flex items-center justify-between gap-3 transition-colors"
          >
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--tami-text-primary)]">
                Chính sách quyền riêng tư
              </p>
              <p className="text-[11px] text-[var(--tami-text-muted)] mt-0.5">
                Chương I–XIII · Điều 1–29 · Bảo mật TimeSO™
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--tami-text-muted)] shrink-0" />
          </button>
        </div>

        <p className="text-xs text-[var(--tami-text-muted)] pt-1 border-t border-[var(--tami-divider)]">
          Đơn vị phát triển: Tami Inc. · Hỗ trợ chính thức: tami.inc.os@gmail.com
        </p>
      </GlassCard>

      <PolicyModal
        open={policyModalTab !== null}
        initialTab={policyModalTab ?? 'terms'}
        onClose={() => setPolicyModalTab(null)}
      />
    </motion.div>
  );
}
