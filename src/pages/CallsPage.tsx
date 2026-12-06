import React, { useMemo, useState } from 'react';
import {
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Search,
  Video,
} from 'lucide-react';
import { motion } from 'motion/react';
import { GlassCard } from '@/src/components/ui/GlassCard';
import { Avatar } from '@/src/components/ui/Avatar';
import { EmptyState } from '@/src/components/ui/EmptyState';
import { TAMI_ICON_STROKE, VerifiedGradientBadge } from '@/src/components/ui/TamiIcons';
import { useAppState } from '@/src/context/AppStateContext';
import { useLanguage } from '@/src/context/LanguageContext';

type CallFilterTab = 'all' | 'missed';

function formatCallDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function CallsPage() {
  const {
    isAuthenticated,
    currentUser,
    callHistory,
    conversations,
    verifiedUsersMap,
    resolveDisplayName,
    openUserProfile,
    startCall,
    navigate,
  } = useAppState();
  const { language } = useLanguage();
  const isVi = language === 'vi';

  const [filterTab, setFilterTab] = useState<CallFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const quickContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations
      .filter((c) => !c.isGroup)
      .map((conv) => {
        const peerId =
          conv.participantIds?.find((id) => id !== currentUser.id) || conv.id;
        const peerDetail = peerId ? conv.participantDetails?.[peerId] : undefined;
        const rawName = peerDetail?.name || conv.participantName;
        const displayName = resolveDisplayName(peerId, rawName);
        const username = peerDetail?.username || conv.participantUsername;
        const avatarUrl = peerDetail?.avatarUrl || conv.participantAvatar;
        const verified = peerId ? verifiedUsersMap[peerId] : undefined;
        return {
          conversationId: conv.id,
          peerId,
          displayName,
          username,
          avatarUrl,
          isVerified: verified?.verificationStatus === 'verified',
        };
      })
      .filter((item) => {
        if (!q) return true;
        return (
          item.displayName.toLowerCase().includes(q) ||
          item.username.toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [conversations, currentUser.id, resolveDisplayName, searchQuery, verifiedUsersMap]);

  const filteredCalls = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return callHistory.filter((item) => {
      const isMissed = item.status === 'missed' || item.status === 'rejected';
      if (filterTab === 'missed' && !isMissed) return false;
      if (!q) return true;
      const outgoing = item.callerId === currentUser.id;
      const peerId = outgoing ? item.calleeId : item.callerId;
      const rawPeerName = outgoing ? item.calleeName : item.callerName;
      const peerName = resolveDisplayName(peerId, rawPeerName).toLowerCase();
      return peerName.includes(q);
    });
  }, [callHistory, currentUser.id, filterTab, resolveDisplayName, searchQuery]);

  const missedCount = useMemo(
    () => callHistory.filter((c) => c.status === 'missed' || c.status === 'rejected').length,
    [callHistory]
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-4 max-w-4xl mx-auto"
    >
      {/* Header */}
      <GlassCard padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[var(--tami-text-primary)]">
              {isVi ? 'Cuộc gọi' : 'Calls'}
            </h1>
            <p className="text-xs text-[var(--tami-text-muted)] mt-0.5">
              {isVi
                ? 'Lịch sử cuộc gọi thoại & video thời gian thực trên Tami Chat'
                : 'Real-time voice and video call history on Tami Chat'}
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl tami-glass-subtle">
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={`min-h-[34px] px-3.5 rounded-lg text-xs font-bold transition-colors ${
                filterTab === 'all'
                  ? 'tami-gradient text-white shadow-sm'
                  : 'text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)]'
              }`}
            >
              {isVi ? `Tất cả (${callHistory.length})` : `All (${callHistory.length})`}
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('missed')}
              className={`min-h-[34px] px-3.5 rounded-lg text-xs font-bold transition-colors ${
                filterTab === 'missed'
                  ? 'tami-gradient text-white shadow-sm'
                  : 'text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)]'
              }`}
            >
              {isVi ? `Nhỡ (${missedCount})` : `Missed (${missedCount})`}
            </button>
          </div>
        </div>

        <div className="relative">
          <Search
            strokeWidth={TAMI_ICON_STROKE}
            className="w-4 h-4 text-[var(--tami-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isVi ? 'Tìm theo tên người gọi...' : 'Search caller name...'}
            className="w-full min-h-[40px] pl-10 pr-4 rounded-2xl tami-glass-subtle border border-[var(--tami-glass-border)] text-sm text-[var(--tami-text-primary)] placeholder:text-[var(--tami-text-muted)] focus:outline-none focus:ring-2 focus:ring-[#A855F7]"
          />
        </div>
      </GlassCard>

      {!isAuthenticated && (
        <GlassCard padding="md" className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-[var(--tami-text-primary)]">
              {isVi ? 'Đăng nhập để thực hiện cuộc gọi' : 'Sign in to place calls'}
            </p>
            <p className="text-xs text-[var(--tami-text-muted)]">
              {isVi
                ? 'Kết nối tài khoản của bạn để gọi thoại, gọi video và đồng bộ nhật ký.'
                : 'Sign in with your account for real-time voice, video, and call history.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('login')}
            className="min-h-[38px] px-4 rounded-xl tami-gradient text-white text-xs font-bold shadow-sm"
          >
            {isVi ? 'Đăng nhập' : 'Sign in'}
          </button>
        </GlassCard>
      )}

      {/* Quick Call Contacts */}
      {isAuthenticated && quickContacts.length > 0 && (
        <GlassCard padding="md" className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--tami-text-muted)]">
            {isVi ? 'Gọi nhanh từ hội thoại gần đây' : 'Quick call from recent chats'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {quickContacts.map((contact) => (
              <div
                key={contact.conversationId}
                className="p-2.5 rounded-2xl tami-glass-subtle border border-[var(--tami-glass-border)] flex items-center justify-between gap-2.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!contact.conversationId.startsWith('conv-')) {
                      openUserProfile(contact.peerId);
                    }
                  }}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                >
                  <Avatar src={contact.avatarUrl} name={contact.displayName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[var(--tami-text-primary)] truncate inline-flex items-center gap-1 max-w-full">
                      <span className="truncate">{contact.displayName}</span>
                      {contact.isVerified && <VerifiedGradientBadge size={12} />}
                    </p>
                    <p className="text-[11px] text-[var(--tami-text-muted)] truncate">
                      @{contact.username}
                    </p>
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void startCall(
                        contact.peerId,
                        contact.displayName,
                        false,
                        contact.conversationId,
                        contact.avatarUrl
                      )
                    }
                    aria-label={isVi ? `Gọi thoại cho ${contact.displayName}` : `Audio call ${contact.displayName}`}
                    title={isVi ? 'Gọi thoại' : 'Voice call'}
                    className="w-8 h-8 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] flex items-center justify-center text-[var(--tami-text-primary)] transition-transform active:scale-95"
                  >
                    <Phone strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void startCall(
                        contact.peerId,
                        contact.displayName,
                        true,
                        contact.conversationId,
                        contact.avatarUrl
                      )
                    }
                    aria-label={isVi ? `Gọi video cho ${contact.displayName}` : `Video call ${contact.displayName}`}
                    title={isVi ? 'Gọi video' : 'Video call'}
                    className="w-8 h-8 rounded-xl tami-gradient text-white flex items-center justify-center shadow-sm transition-transform active:scale-95"
                  >
                    <Video strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      {/* Recent Call History */}
      <GlassCard padding="none" className="overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--tami-divider)] flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--tami-text-muted)]">
            {isVi ? 'Nhật ký cuộc gọi' : 'Recent calls'}
          </span>
          <span className="text-[11px] font-semibold text-[var(--tami-text-muted)] tabular-nums">
            {filteredCalls.length}
          </span>
        </div>

        {filteredCalls.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<PhoneCall strokeWidth={TAMI_ICON_STROKE} className="w-5 h-5" />}
              title={
                filterTab === 'missed'
                  ? isVi
                    ? 'Không có cuộc gọi nhỡ'
                    : 'No missed calls'
                  : isVi
                    ? 'Chưa có lịch sử cuộc gọi'
                    : 'No call history yet'
              }
              description={
                isVi
                  ? 'Các cuộc gọi thoại và video 1–1 của bạn sẽ được đồng bộ tại đây.'
                  : 'Your real-time 1-on-1 voice and video calls will appear here.'
              }
            />
          </div>
        ) : (
          <div className="divide-y divide-[var(--tami-divider)]">
            {filteredCalls.map((item) => {
              const outgoing = item.callerId === currentUser.id;
              const peerId = outgoing ? item.calleeId : item.callerId;
              const rawPeerName = outgoing ? item.calleeName : item.callerName;
              const peerName = resolveDisplayName(peerId, rawPeerName);
              const peerAvatar = outgoing ? item.calleeAvatar : item.callerAvatar;
              const isMissed = item.status === 'missed' || item.status === 'rejected';
              const verified = peerId ? verifiedUsersMap[peerId] : undefined;
              const timeStr = new Date(item.startedAtMs).toLocaleString(
                isVi ? 'vi-VN' : 'en-US',
                {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                }
              );

              return (
                <div
                  key={item.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--tami-glass-subtle)] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => peerId && openUserProfile(peerId)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <Avatar src={peerAvatar} name={peerName} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[var(--tami-text-primary)] truncate inline-flex items-center gap-1 max-w-full">
                        <span className="truncate">{peerName}</span>
                        {verified?.verificationStatus === 'verified' && (
                          <VerifiedGradientBadge size={13} />
                        )}
                      </p>
                      <p
                        className={`text-xs flex items-center gap-1.5 mt-0.5 ${
                          isMissed
                            ? 'text-red-400 font-semibold'
                            : 'text-[var(--tami-text-muted)]'
                        }`}
                      >
                        {isMissed ? (
                          <PhoneMissed strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5 shrink-0" />
                        ) : outgoing ? (
                          <PhoneOutgoing strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                        ) : (
                          <PhoneIncoming strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5 shrink-0 text-sky-400" />
                        )}
                        <span className="truncate tabular-nums">
                          {isMissed
                            ? item.status === 'rejected'
                              ? isVi
                                ? 'Bị từ chối'
                                : 'Declined'
                              : isVi
                                ? 'Cuộc gọi nhỡ'
                                : 'Missed'
                            : item.durationSeconds > 0
                              ? formatCallDuration(item.durationSeconds)
                              : isVi
                                ? 'Đã kết thúc'
                                : 'Ended'}{' '}
                          · {timeStr}
                        </span>
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        void startCall(
                          peerId,
                          peerName,
                          false,
                          item.conversationId,
                          peerAvatar
                        )
                      }
                      aria-label={isVi ? 'Gọi thoại lại' : 'Voice call back'}
                      title={isVi ? 'Gọi thoại' : 'Voice call'}
                      className="w-9 h-9 rounded-full tami-glass-subtle flex items-center justify-center text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)] transition-transform active:scale-95"
                    >
                      <Phone strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void startCall(
                          peerId,
                          peerName,
                          true,
                          item.conversationId,
                          peerAvatar
                        )
                      }
                      aria-label={isVi ? 'Gọi video lại' : 'Video call back'}
                      title={isVi ? 'Gọi video' : 'Video call'}
                      className="w-9 h-9 rounded-full tami-gradient text-white flex items-center justify-center shadow-sm transition-transform active:scale-95"
                    >
                      <Video strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>
    </motion.div>
  );
}
