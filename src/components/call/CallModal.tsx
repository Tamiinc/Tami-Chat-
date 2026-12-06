import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Headphones,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MoreHorizontal,
  Phone,
  PhoneIncoming,
  PhoneOff,
  RefreshCw,
  ShieldCheck,
  Speaker,
  SwitchCamera,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  type RemoteParticipant,
  type RemoteTrack,
} from 'livekit-client';
import { Avatar } from '@/src/components/ui/Avatar';
import {
  fetchLiveKitToken,
  getUserPresenceSnapshot,
  recordCallHistory,
  subscribeCallSession,
  updateCallStatus,
  type CallSession,
  type CallStatus,
} from '@/src/lib/firebase/callService';
import {
  startRoomNetworkMonitor,
  type CallNetworkHealth,
  type NetworkEvaluationResult,
} from '@/src/lib/call/networkMonitor';
import { callAudioManager } from '@/src/lib/audio/callAudioManager';
import { useAppState } from '@/src/context/AppStateContext';

const RING_TIMEOUT_SEC = 30;
const RING_TIMEOUT_MS = RING_TIMEOUT_SEC * 1000;

type PipCorner = 'top-right' | 'bottom-right' | 'top-left' | 'bottom-left';

export interface CallModalProps {
  call: CallSession;
  onClose: () => void;
  /**
   * Optional isolated UI state override for component-level verification only.
   * Always omitted (`undefined`) in production app runtime.
   */
  diagnosticOverride?: {
    status?: CallStatus;
    durationSec?: number;
    remainingRingSec?: number;
    networkHealth?: CallNetworkHealth;
    networkAffectedTarget?: 'remote' | 'local' | null;
    localCamActive?: boolean;
    remoteCamActive?: boolean;
    calleeOfflineHint?: boolean;
    skipSideEffects?: boolean;
  };
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CallModal({ call, onClose, diagnosticOverride }: CallModalProps) {
  const { currentUser, startCall, pushToast, resolveDisplayName } = useAppState();
  const isCaller = call.callerId === currentUser.id;
  const peerId = isCaller ? call.calleeId : call.callerId;
  const rawPeerName = isCaller ? call.calleeName : call.callerName;
  const peerName = resolveDisplayName(peerId, rawPeerName);
  const peerAvatar = isCaller ? call.calleeAvatar : call.callerAvatar;

  const [callState, setCallState] = useState<CallSession>(call);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(!call.isVideo);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [screenSharing, setScreenSharing] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showParticipants, setShowParticipants] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [audioMenuOpen, setAudioMenuOpen] = useState(false);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudioOutputId, setSelectedAudioOutputId] = useState<string>('default');
  const [sinkIdSupported, setSinkIdSupported] = useState<boolean>(() =>
    typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype
  );
  const [pipCorner, setPipCorner] = useState<PipCorner>('top-right');
  const [remoteParticipants, setRemoteParticipants] = useState<RemoteParticipant[]>([]);
  const [durationSec, setDurationSec] = useState(diagnosticOverride?.durationSec ?? 0);
  const [remainingRingSec, setRemainingRingSec] = useState(
    diagnosticOverride?.remainingRingSec ?? RING_TIMEOUT_SEC
  );
  const [calleeOfflineHint, setCalleeOfflineHint] = useState(
    diagnosticOverride?.calleeOfflineHint ?? false
  );
  const [acceptedOnOtherDevice, setAcceptedOnOtherDevice] = useState(false);
  const [networkState, setNetworkState] = useState<NetworkEvaluationResult>({
    health: diagnosticOverride?.networkHealth ?? 'good',
    affectedTarget: diagnosticOverride?.networkAffectedTarget ?? null,
    metrics: null,
  });
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);

  const modalRootRef = useRef<HTMLDivElement | null>(null);
  const roomRef = useRef<Room | null>(null);
  const networkCleanupRef = useRef<(() => void) | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioContainerRef = useRef<HTMLDivElement | null>(null);
  const connectedStartedRef = useRef<number | null>(null);
  const ringStartedAtRef = useRef<number>(
    typeof call.createdAt === 'number' ? call.createdAt : Date.now()
  );
  const hasConnectedLiveKitRef = useRef(false);
  const acceptedLocallyRef = useRef(false);
  const isTerminatedOrUnmountedRef = useRef(false);
  const historyRecordedRef = useRef(false);

  const status: CallStatus = diagnosticOverride?.status ?? callState.status;

  // Keep diagnostic override synced cleanly when mounted in verification harness
  useEffect(() => {
    if (!diagnosticOverride) return;
    if (typeof diagnosticOverride.durationSec === 'number') {
      setDurationSec(diagnosticOverride.durationSec);
    }
    if (typeof diagnosticOverride.remainingRingSec === 'number') {
      setRemainingRingSec(diagnosticOverride.remainingRingSec);
    }
    if (diagnosticOverride.networkHealth) {
      setNetworkState({
        health: diagnosticOverride.networkHealth,
        affectedTarget: diagnosticOverride.networkAffectedTarget ?? 'remote',
        metrics: null,
      });
    }
    if (typeof diagnosticOverride.calleeOfflineHint === 'boolean') {
      setCalleeOfflineHint(diagnosticOverride.calleeOfflineHint);
    }
  }, [
    diagnosticOverride?.status,
    diagnosticOverride?.durationSec,
    diagnosticOverride?.remainingRingSec,
    diagnosticOverride?.networkHealth,
    diagnosticOverride?.networkAffectedTarget,
    diagnosticOverride?.calleeOfflineHint,
  ]);

  useEffect(() => {
    if (diagnosticOverride?.skipSideEffects) return;
    hasConnectedLiveKitRef.current = false;
    acceptedLocallyRef.current = false;
    isTerminatedOrUnmountedRef.current = false;
    historyRecordedRef.current = false;
    connectedStartedRef.current = null;
    ringStartedAtRef.current = typeof call.createdAt === 'number' ? call.createdAt : Date.now();
    setRemainingRingSec(RING_TIMEOUT_SEC);
    setAcceptedOnOtherDevice(false);
    setNetworkState({ health: 'good', affectedTarget: null, metrics: null });
    setCallState(call);
  }, [call.id, diagnosticOverride?.skipSideEffects]);

  // Check real callee presence once when initiating outgoing call
  useEffect(() => {
    if (diagnosticOverride?.skipSideEffects || !isCaller || !peerId) return;
    let active = true;
    void getUserPresenceSnapshot(peerId).then((snap) => {
      if (active && snap) {
        setCalleeOfflineHint(!snap.isOnline);
      }
    });
    return () => {
      active = false;
    };
  }, [isCaller, peerId, call.id, diagnosticOverride?.skipSideEffects]);

  // Enumerate real audio output devices & listen for hardware changes (headphones/Bluetooth)
  const refreshAudioOutputs = useCallback(async () => {
    const canSetSink =
      typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
    setSinkIdSupported(canSetSink);
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const outs = all.filter((d) => d.kind === 'audiooutput');
      setAudioOutputs(outs);
    } catch {
      // Ignore permission restriction before media capture
    }
  }, []);

  useEffect(() => {
    void refreshAudioOutputs();
    const md = navigator.mediaDevices;
    if (!md?.addEventListener) return;
    const onDeviceChange = () => void refreshAudioOutputs();
    md.addEventListener('devicechange', onDeviceChange);
    return () => md.removeEventListener('devicechange', onDeviceChange);
  }, [refreshAudioOutputs]);

  // Subscribe to real-time call status updates in Firestore
  useEffect(() => {
    if (diagnosticOverride?.skipSideEffects) return;
    const unsub = subscribeCallSession(call.id, (updated) => {
      if (!updated) return;
      // Multi-device conflict protection:
      // If a secondary callee browser/tab sees `connecting`/`connected` without having clicked Accept locally,
      // another device of this user already picked up the call -> stop ringing & close gracefully.
      if (
        !isCaller &&
        !acceptedLocallyRef.current &&
        (updated.status === 'connecting' || updated.status === 'connected')
      ) {
        isTerminatedOrUnmountedRef.current = true;
        callAudioManager.stopAll();
        setAcceptedOnOtherDevice(true);
        setCallState(updated);
        window.setTimeout(() => {
          onClose();
        }, 1800);
        return;
      }
      setCallState(updated);
    });
    return () => unsub();
  }, [call.id, isCaller, onClose, diagnosticOverride?.skipSideEffects]);

  // Listen for autoplay block warnings from CallAudioManager
  useEffect(() => {
    if (diagnosticOverride?.skipSideEffects) return;
    callAudioManager.onAutoplayBlockedChange((blocked) => {
      setAutoplayBlocked(blocked);
    });
    return () => {
      callAudioManager.onAutoplayBlockedChange(null);
      callAudioManager.stopAll();
    };
  }, [diagnosticOverride?.skipSideEffects]);

  // Strict audio routing by role (caller vs callee) and call status
  useEffect(() => {
    if (diagnosticOverride?.skipSideEffects) return;
    if (status === 'initiating' || status === 'connecting') {
      if (isCaller) {
        callAudioManager.playCallerWaiting();
      }
    } else if (status === 'ringing') {
      if (isCaller) {
        callAudioManager.playCallerPhoneRinging();
      } else {
        callAudioManager.playIncomingRing();
      }
    } else {
      callAudioManager.stopAll();
    }
  }, [status, isCaller, diagnosticOverride?.skipSideEffects]);

  // 60-second unanswered ring timeout + smooth countdown ring progress (NO fake connection)
  useEffect(() => {
    if (diagnosticOverride?.skipSideEffects) return;
    if (!isCaller || (status !== 'ringing' && status !== 'initiating')) return;

    const tickInterval = window.setInterval(() => {
      const elapsedMs = Date.now() - ringStartedAtRef.current;
      const remainSec = Math.max(0, Math.ceil((RING_TIMEOUT_MS - elapsedMs) / 1000));
      setRemainingRingSec(remainSec);
    }, 250);

    const remainingTotalMs = Math.max(
      0,
      RING_TIMEOUT_MS - (Date.now() - ringStartedAtRef.current)
    );
    const timeout = window.setTimeout(async () => {
      setRemainingRingSec(0);
      await updateCallStatus(call.id, 'missed', { endedAtMs: Date.now() });
    }, remainingTotalMs);

    return () => {
      window.clearInterval(tickInterval);
      window.clearTimeout(timeout);
    };
  }, [isCaller, status, call.id, diagnosticOverride?.skipSideEffects]);

  // Real call duration counter ONLY after LiveKit Room is connected;
  // Keeps counting continuously during `unstable` or `reconnecting` states!
  useEffect(() => {
    if (diagnosticOverride?.skipSideEffects) return;
    if (status !== 'connected' && status !== 'reconnecting') return;
    if (!connectedStartedRef.current) {
      connectedStartedRef.current = Date.now();
    }
    const interval = window.setInterval(() => {
      if (connectedStartedRef.current) {
        setDurationSec(Math.floor((Date.now() - connectedStartedRef.current) / 1000));
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [status, diagnosticOverride?.skipSideEffects]);

  // Cleanup LiveKit room, network monitor, and local hardware media tracks safely
  const disconnectRoomAndTracks = () => {
    if (networkCleanupRef.current) {
      networkCleanupRef.current();
      networkCleanupRef.current = null;
    }
    const activeRoom = roomRef.current;
    if (activeRoom) {
      try {
        activeRoom.localParticipant.getTrackPublications().forEach((pub) => {
          pub.track?.stop();
        });
        activeRoom.disconnect();
      } catch {
        // Ignore cleanup errors
      }
      roomRef.current = null;
    }
  };

  // Helper to attach highest-priority remote video (ScreenShare > Camera)
  const syncRemoteVideoStage = useCallback((participants: RemoteParticipant[]) => {
    const el = remoteVideoRef.current;
    if (!el) return;

    let selectedTrack: RemoteTrack | null = null;
    for (const p of participants) {
      const screenPub = Array.from(p.videoTrackPublications.values()).find(
        (pub) => pub.source === Track.Source.ScreenShare && pub.isSubscribed && pub.track && !pub.isMuted
      );
      if (screenPub?.track) {
        selectedTrack = screenPub.track as RemoteTrack;
        break;
      }
    }
    if (!selectedTrack) {
      for (const p of participants) {
        const camPub = Array.from(p.videoTrackPublications.values()).find(
          (pub) => pub.source === Track.Source.Camera && pub.isSubscribed && pub.track && !pub.isMuted
        );
        if (camPub?.track) {
          selectedTrack = camPub.track as RemoteTrack;
          break;
        }
      }
    }

    if (selectedTrack) {
      selectedTrack.attach(el);
    } else if (el.srcObject) {
      el.srcObject = null;
    }
  }, []);

  // Connect to LiveKit Cloud when caller or accepting callee transitions to `connecting`/`connected`
  useEffect(() => {
    if (diagnosticOverride?.skipSideEffects) return;
    if (!isCaller && !acceptedLocallyRef.current) return;
    if (
      (status !== 'connecting' && status !== 'connected') ||
      hasConnectedLiveKitRef.current ||
      isTerminatedOrUnmountedRef.current
    ) {
      return;
    }
    hasConnectedLiveKitRef.current = true;

    async function connectToLiveKitRoom() {
      try {
        setErrorBanner(null);
        const { token, wsUrl } = await fetchLiveKitToken(
          callState.id,
          callState.roomName,
          currentUser.name
        );

        if (isTerminatedOrUnmountedRef.current) return;

        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
          audioCaptureDefaults: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          videoCaptureDefaults: {
            facingMode: 'user',
            resolution: VideoPresets.h720.resolution,
          },
          publishDefaults: {
            simulcast: true,
            videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
          },
        });

        roomRef.current = room;

        const syncParticipants = () => {
          const list = Array.from(room.remoteParticipants.values());
          setRemoteParticipants(list);
          syncRemoteVideoStage(list);
        };

        room.on(RoomEvent.Connected, async () => {
          if (isTerminatedOrUnmountedRef.current) return;
          if (!connectedStartedRef.current) {
            connectedStartedRef.current = Date.now();
          }
          await updateCallStatus(call.id, 'connected', {
            connectedAtMs: connectedStartedRef.current,
          });
          syncParticipants();
          networkCleanupRef.current?.();
          networkCleanupRef.current = startRoomNetworkMonitor(room, (res) => {
            setNetworkState(res);
          });
          void refreshAudioOutputs();
        });

        room.on(RoomEvent.Reconnecting, () => {
          setNetworkState((prev) => ({
            ...prev,
            health: 'reconnecting',
            affectedTarget: prev.affectedTarget || 'remote',
          }));
          void updateCallStatus(call.id, 'reconnecting');
        });

        room.on(RoomEvent.Reconnected, () => {
          void updateCallStatus(call.id, 'connected');
        });

        room.on(RoomEvent.Disconnected, () => {
          setNetworkState((prev) => ({ ...prev, health: 'disconnected' }));
          syncParticipants();
        });

        room.on(RoomEvent.ParticipantConnected, syncParticipants);
        room.on(RoomEvent.ParticipantDisconnected, syncParticipants);
        room.on(RoomEvent.TrackMuted, syncParticipants);
        room.on(RoomEvent.TrackUnmuted, syncParticipants);

        room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
          if (track.kind === Track.Kind.Audio && remoteAudioContainerRef.current) {
            const el = track.attach() as HTMLAudioElement;
            el.muted = speakerMuted;
            if (
              selectedAudioOutputId &&
              selectedAudioOutputId !== 'default' &&
              'setSinkId' in el &&
              typeof (el as any).setSinkId === 'function'
            ) {
              void (el as any).setSinkId(selectedAudioOutputId).catch(() => {});
            }
            remoteAudioContainerRef.current.appendChild(el);
          }
          syncParticipants();
        });

        room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
          track.detach().forEach((el) => el.remove());
          syncParticipants();
        });

        await room.connect(wsUrl, token);
        await room.startAudio().catch(() => {});

        if (isTerminatedOrUnmountedRef.current) {
          disconnectRoomAndTracks();
          return;
        }

        try {
          await room.localParticipant.setMicrophoneEnabled(true);
        } catch (micErr: any) {
          setMicMuted(true);
          setErrorBanner(
            micErr?.name === 'NotAllowedError'
              ? 'Bạn đã từ chối quyền Micro. Hãy cấp quyền trong trình duyệt để nói chuyện.'
              : 'Không thể khởi tạo Micro thiết bị.'
          );
        }

        if (call.isVideo) {
          try {
            await room.localParticipant.setCameraEnabled(true);
            const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
            if (camPub?.track && localVideoRef.current) {
              camPub.track.attach(localVideoRef.current);
            }
          } catch (camErr: any) {
            setCamOff(true);
            setErrorBanner(
              camErr?.name === 'NotAllowedError'
                ? 'Không có quyền Camera — cuộc gọi vẫn tiếp tục bằng âm thanh.'
                : 'Không thể bật Camera, đang dùng chế độ gọi thoại.'
            );
          }
        }
      } catch (err: any) {
        console.error('[LiveKit Connect Error]:', err);
        const msg = err?.message || '';
        const friendly = msg.includes('LIVEKIT_NOT_CONFIGURED')
          ? 'Máy chủ chưa cấu hình kết nối cuộc gọi LiveKit.'
          : msg.includes('CALL_ALREADY_ENDED')
            ? 'Cuộc gọi này đã kết thúc trước đó.'
            : msg.includes('UNAUTHORIZED') || msg.includes('FORBIDDEN')
              ? 'Xác thực phiên gọi thất bại. Vui lòng đăng nhập lại.'
              : 'Không thể kết nối máy chủ LiveKit. Kiểm tra mạng hoặc cấu hình LiveKit.';
        setErrorBanner(friendly);
        await updateCallStatus(call.id, 'failed', { failureReason: friendly });
      }
    }

    void connectToLiveKitRoom();
  }, [
    status,
    isCaller,
    call.id,
    call.isVideo,
    callState.id,
    callState.roomName,
    currentUser.name,
    refreshAudioOutputs,
    selectedAudioOutputId,
    speakerMuted,
    syncRemoteVideoStage,
    diagnosticOverride?.skipSideEffects,
  ]);

  // Re-attach local camera track whenever PiP <video> mounts or corner changes
  useEffect(() => {
    const room = roomRef.current;
    if (!room || camOff) return;
    const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
    if (camPub?.track && localVideoRef.current) {
      camPub.track.attach(localVideoRef.current);
    }
  }, [camOff, status, pipCorner]);

  const persistHistoryOnce = (finalStatus: CallStatus) => {
    if (diagnosticOverride?.skipSideEffects) return;
    if (!isCaller || historyRecordedRef.current || finalStatus === 'busy') return;
    historyRecordedRef.current = true;
    const finalDuration = connectedStartedRef.current
      ? Math.max(1, Math.floor((Date.now() - connectedStartedRef.current) / 1000))
      : 0;
    void recordCallHistory({
      callId: call.id,
      conversationId: call.conversationId,
      callerId: call.callerId,
      callerName: call.callerName,
      callerAvatar: call.callerAvatar,
      calleeId: call.calleeId,
      calleeName: call.calleeName,
      calleeAvatar: call.calleeAvatar,
      participantIds: call.participantIds || [call.callerId, call.calleeId],
      isVideo: call.isVideo,
      isGroup: call.isGroup,
      status: finalDuration > 0 && finalStatus === 'ended' ? 'ended' : finalStatus,
      startedAtMs: typeof call.createdAt === 'number' ? call.createdAt : Date.now(),
      endedAtMs: Date.now(),
      durationSeconds: finalDuration,
    });
  };

  // Persist call history once when call reaches a terminal state
  useEffect(() => {
    if (diagnosticOverride?.skipSideEffects) return;
    const terminalStates: CallStatus[] = ['ended', 'rejected', 'missed', 'busy', 'failed'];
    if (!terminalStates.includes(status)) return;

    isTerminatedOrUnmountedRef.current = true;
    setNetworkState((prev) => ({ ...prev, health: 'ended' }));
    callAudioManager.stopAll();
    disconnectRoomAndTracks();
    persistHistoryOnce(status);
  }, [status, diagnosticOverride?.skipSideEffects]);

  // Ensure hardware tracks and network listeners are released if component unmounts
  useEffect(() => {
    return () => {
      isTerminatedOrUnmountedRef.current = true;
      callAudioManager.stopAll();
      disconnectRoomAndTracks();
    };
  }, []);

  const handleAcceptIncoming = async () => {
    acceptedLocallyRef.current = true;
    callAudioManager.stopAll();
    if (!diagnosticOverride?.skipSideEffects) {
      await updateCallStatus(call.id, 'connecting');
    }
  };

  const handleRejectIncoming = async () => {
    isTerminatedOrUnmountedRef.current = true;
    callAudioManager.stopAll();
    if (!diagnosticOverride?.skipSideEffects) {
      await updateCallStatus(call.id, 'rejected', { endedAtMs: Date.now() });
    }
    onClose();
  };

  const handleEndCall = async () => {
    isTerminatedOrUnmountedRef.current = true;
    callAudioManager.stopAll();
    disconnectRoomAndTracks();
    const nextStatus: CallStatus =
      status === 'ringing' || status === 'initiating' ? 'missed' : 'ended';
    if (!diagnosticOverride?.skipSideEffects) {
      persistHistoryOnce(nextStatus);
      await updateCallStatus(call.id, nextStatus, {
        endedAtMs: Date.now(),
        durationSeconds: durationSec,
      });
    }
    onClose();
  };

  const toggleMic = async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      const nextMuted = !micMuted;
      await room.localParticipant.setMicrophoneEnabled(!nextMuted);
      setMicMuted(nextMuted);
    } catch {
      pushToast('Không thể thay đổi trạng thái micro.', 'warning');
    }
  };

  const toggleSpeakerMute = () => {
    const nextMuted = !speakerMuted;
    setSpeakerMuted(nextMuted);
    if (remoteAudioContainerRef.current) {
      const audioEls = remoteAudioContainerRef.current.querySelectorAll('audio');
      audioEls.forEach((el) => {
        el.muted = nextMuted;
      });
    }
  };

  const handleSelectAudioOutput = async (deviceId: string) => {
    setSelectedAudioOutputId(deviceId);
    setAudioMenuOpen(false);
    try {
      if (roomRef.current && typeof roomRef.current.switchActiveDevice === 'function') {
        await roomRef.current.switchActiveDevice('audiooutput', deviceId, true);
      }
      if (remoteAudioContainerRef.current) {
        const audioEls = remoteAudioContainerRef.current.querySelectorAll('audio');
        for (const el of Array.from(audioEls)) {
          if ('setSinkId' in el && typeof (el as any).setSinkId === 'function') {
            await (el as any).setSinkId(deviceId);
          }
        }
      }
    } catch {
      pushToast('Không thể chuyển thiết bị phát âm thanh trên trình duyệt này.', 'warning');
    }
  };

  const toggleCam = async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      const nextOff = !camOff;
      await room.localParticipant.setCameraEnabled(!nextOff);
      setCamOff(nextOff);
      if (!nextOff) {
        const pub = room.localParticipant.getTrackPublication(Track.Source.Camera);
        if (pub?.track && localVideoRef.current) {
          pub.track.attach(localVideoRef.current);
        }
      }
    } catch {
      pushToast('Không thể bật camera. Kiểm tra quyền truy cập thiết bị.', 'warning');
    }
  };

  const handleSwitchCamera = async () => {
    const room = roomRef.current;
    if (!room || camOff) return;
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    try {
      const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
      if (camPub?.videoTrack) {
        await camPub.videoTrack.restartTrack({ facingMode: nextMode });
        setFacingMode(nextMode);
      }
    } catch {
      pushToast('Thiết bị không hỗ trợ chuyển camera trước/sau.', 'warning');
    }
  };

  const handleToggleScreenShare = async () => {
    const room = roomRef.current;
    setMoreMenuOpen(false);
    if (!room) return;
    try {
      const next = !screenSharing;
      await room.localParticipant.setScreenShareEnabled(next);
      setScreenSharing(next);
    } catch {
      pushToast('Trình duyệt không hỗ trợ hoặc đã hủy chia sẻ màn hình.', 'warning');
    }
  };

  const handleToggleFullscreen = async () => {
    setMoreMenuOpen(false);
    try {
      if (!document.fullscreenElement && modalRootRef.current) {
        await modalRootRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen denial
    }
  };

  const cyclePipCorner = () => {
    const order: PipCorner[] = ['top-right', 'bottom-right', 'bottom-left', 'top-left'];
    setPipCorner((prev) => order[(order.indexOf(prev) + 1) % order.length]);
  };

  const pipCornerClass = (() => {
    switch (pipCorner) {
      case 'bottom-right':
        return 'bottom-4 right-3 sm:bottom-5 sm:right-5';
      case 'top-left':
        return 'top-3 left-3 sm:top-4 sm:left-5';
      case 'bottom-left':
        return 'bottom-4 left-3 sm:bottom-5 sm:left-5';
      case 'top-right':
      default:
        return 'top-3 right-3 sm:top-4 sm:right-5';
    }
  })();

  const isTerminal = ['ended', 'rejected', 'missed', 'busy', 'failed'].includes(status);
  const isRingingOrInitiating = status === 'initiating' || status === 'ringing';
  const isActiveCall = status === 'connecting' || status === 'connected' || status === 'reconnecting';
  const showWeakNetworkWarning =
    isActiveCall &&
    !isTerminal &&
    (networkState.health === 'unstable' ||
      networkState.health === 'reconnecting' ||
      status === 'reconnecting');

  const isTimerYellow = showWeakNetworkWarning;

  const hasRemoteScreenShare = Boolean(
    !isTerminal &&
      remoteParticipants.some((p) =>
        Array.from(p.videoTrackPublications.values()).some(
          (pub) => pub.source === Track.Source.ScreenShare && pub.isSubscribed && !pub.isMuted
        )
      )
  );

  const hasRemoteVideo =
    diagnosticOverride?.remoteCamActive ??
    Boolean(
      !isTerminal &&
        remoteParticipants.some((p) =>
          Array.from(p.videoTrackPublications.values()).some(
            (pub) => pub.isSubscribed && !pub.isMuted
          )
        )
    );

  const showLocalPipVideo =
    diagnosticOverride?.localCamActive ?? (!camOff && !isTerminal && isActiveCall);

  const statusText = (() => {
    if (acceptedOnOtherDevice) {
      return 'Cuộc gọi đã được nhận trên thiết bị khác';
    }
    switch (status) {
      case 'initiating':
        return 'Đang gọi...';
      case 'ringing':
        if (isCaller) {
          return calleeOfflineHint
            ? 'Đang đổ chuông · Người nhận ngoại tuyến'
            : 'Đang đổ chuông';
        }
        return call.isVideo ? 'Cuộc gọi Video đến' : 'Cuộc gọi Thoại đến';
      case 'connecting':
        return 'Đang kết nối LiveKit...';
      case 'connected':
        return networkState.health === 'unstable'
          ? 'Đang ổn định lại kết nối...'
          : 'Đang kết nối trực tiếp';
      case 'reconnecting':
        return 'Mạng yếu, đang kết nối lại...';
      case 'rejected':
        return 'Đối phương đã từ chối cuộc gọi';
      case 'missed':
        return 'Người nhận không trả lời';
      case 'busy':
        return 'Người nhận đang bận';
      case 'failed':
        return 'Cuộc gọi thất bại';
      case 'ended':
      default:
        return `Cuộc gọi đã kết thúc${durationSec > 0 ? ` · ${formatDuration(durationSec)}` : ''}`;
    }
  })();

  // Circular 60s countdown ring math (radius = 58px inside 128x128 SVG)
  const ringRadius = 58;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringProgress = Math.max(0, Math.min(1, remainingRingSec / RING_TIMEOUT_SEC));
  const ringDashOffset = ringCircumference * (1 - ringProgress);

  const controlsEnabled = status === 'connected' || status === 'reconnecting';

  if (isMinimized) {
    return (
      <div
        ref={modalRootRef}
        className="fixed bottom-24 right-4 z-[100] max-w-sm rounded-2xl tami-call-glass-popover p-3 flex items-center gap-3 shadow-2xl border border-white/25 animate-in fade-in slide-in-from-bottom-3"
      >
        <div ref={remoteAudioContainerRef} className="hidden" />
        <div className="relative shrink-0">
          <Avatar src={peerAvatar} name={peerName} size="md" />
          {status === 'connected' && (
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 absolute -bottom-0.5 -right-0.5 ring-2 ring-slate-900" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-white truncate">{peerName}</p>
          <p className="text-[11px] font-semibold text-emerald-400 tabular-nums truncate">
            {status === 'connected' || status === 'reconnecting'
              ? formatDuration(durationSec)
              : statusText}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleMic}
            disabled={!controlsEnabled}
            aria-label={micMuted ? 'Bật micro' : 'Tắt micro'}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
              micMuted ? 'bg-red-500 text-white' : 'bg-white/20 text-white hover:bg-white/30'
            }`}
          >
            {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setIsMinimized(false)}
            aria-label="Mở rộng cuộc gọi"
            title="Mở rộng cuộc gọi"
            className="w-8 h-8 rounded-full bg-white/20 text-white hover:bg-white/30 flex items-center justify-center transition-colors"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleEndCall}
            aria-label="Kết thúc cuộc gọi"
            title="Kết thúc"
            className="w-8 h-8 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow transition-colors"
          >
            <PhoneOff className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={modalRootRef}
      className="fixed inset-0 z-[100] bg-black/88 backdrop-blur-xl flex items-center justify-center p-2 sm:p-6"
    >
      {/* Hidden audio container for remote audio tracks */}
      <div ref={remoteAudioContainerRef} className="hidden" />

      <div
        className={`relative w-full overflow-hidden flex flex-col justify-between shadow-2xl border border-white/20 ${
          isFullscreen
            ? 'h-full max-w-none rounded-none'
            : 'h-[calc(100dvh-16px)] max-h-[820px] sm:h-auto sm:aspect-video sm:max-w-4xl rounded-3xl'
        }`}
      >
        {/* Vietnamese Cultural Call Wallpapers (Desktop Landscape / Mobile Portrait) */}
        <picture className="pointer-events-none select-none absolute inset-0 z-0 w-full h-full">
          <source
            media="(orientation: portrait), (max-width: 767px)"
            srcSet="/assets/aistudio/_i_n_Tho_i_e330d0ad.png"
          />
          <img
            src="/assets/aistudio/M_y_T_nh_e6145588.png"
            alt="Hình nền cuộc gọi Tami Chat"
            className="w-full h-full object-cover object-center"
          />
        </picture>

        {/* Active Remote Video / ScreenShare Feed */}
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className={`absolute inset-0 z-[1] w-full h-full ${
            hasRemoteScreenShare ? 'object-contain bg-black' : 'object-cover'
          } transition-opacity duration-200 ${
            hasRemoteVideo ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        />

        {/* Remote Demo Backdrop Simulation Guard when remoteCamActive is explicitly previewed without MediaStream */}
        {diagnosticOverride?.remoteCamActive && (
          <div className="absolute inset-0 z-[1] bg-gradient-to-br from-[#10203a] via-[#152d4f] to-[#0a1426] flex items-center justify-center">
            <div className="flex flex-col items-center gap-3 opacity-85">
              <Avatar src={peerAvatar} name={peerName} size="xl" className="ring-4 ring-white/25" />
              <span className="text-xs font-semibold text-sky-200/80 tracking-wide">
                Luồng video từ {peerName}
              </span>
            </div>
          </div>
        )}

        {/* Top Header */}
        <div className="relative z-20 p-3 sm:p-5 bg-gradient-to-b from-[#040d1c]/80 via-[#06152b]/40 to-transparent">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#061a36]/70 backdrop-blur-md border border-white/20 text-xs text-white shadow-sm min-w-0">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="font-bold truncate">{peerName}</span>
                <span className="text-white/50 hidden sm:inline">·</span>
                <span className="text-white/80 shrink-0 hidden sm:inline">
                  {call.isVideo ? 'Video' : 'Thoại'}
                </span>
              </div>

              {(status === 'connected' || status === 'reconnecting') && (
                <div
                  data-testid="call-duration-timer"
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#061a36]/72 backdrop-blur-md border text-xs font-bold tabular-nums shadow-sm transition-colors duration-200 ${
                    isTimerYellow
                      ? 'border-yellow-400/50 text-[#FACC15]'
                      : 'border-white/20 text-white'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isTimerYellow ? 'bg-[#FACC15] animate-pulse' : 'bg-emerald-400'
                    }`}
                  />
                  <span>{formatDuration(durationSec)}</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {remoteParticipants.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowParticipants((v) => !v)}
                  className="min-h-[36px] px-2.5 rounded-xl bg-[#061a36]/65 backdrop-blur-md border border-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span className="tabular-nums">{remoteParticipants.length + 1}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-label="Toàn màn hình"
                className="w-9 h-9 rounded-xl bg-[#061a36]/65 backdrop-blur-md border border-white/20 flex items-center justify-center text-white hover:bg-[#061a36]/85 shadow-sm transition-colors"
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Weak Network Warning Banner with real participant display name & yellow spinner */}
          {showWeakNetworkWarning && (
            <div
              role="status"
              data-testid="call-weak-network-banner"
              className="mt-2.5 mx-auto max-w-lg px-3.5 py-2 rounded-2xl bg-[#1a1506]/82 backdrop-blur-md border border-yellow-400/45 flex items-center justify-center gap-2.5 text-xs font-semibold text-[#FACC15] shadow-lg"
            >
              <span
                aria-hidden="true"
                className="w-3.5 h-3.5 rounded-full border-2 border-[#FACC15] border-t-transparent animate-spin shrink-0"
              />
              <span className="text-center leading-snug">
                {peerName} có kết nối không ổn định. Vui lòng chờ trong giây lát.
              </span>
            </div>
          )}

          {/* Autoplay blocked banner */}
          {autoplayBlocked && !isTerminal && (
            <div className="mt-2 flex justify-center">
              <button
                type="button"
                onClick={() => callAudioManager.unlockPlayback()}
                className="px-4 py-2 rounded-xl tami-gradient text-[#111318] text-xs font-bold inline-flex items-center gap-2 shadow-lg"
              >
                <Volume2 className="w-4 h-4" />
                <span>Nhấn để bật âm thanh chuông cuộc gọi</span>
              </button>
            </div>
          )}

          {/* Error / permission alert */}
          {errorBanner && (
            <div className="mt-2 mx-auto max-w-md px-4 py-2 rounded-2xl bg-red-950/85 backdrop-blur-md border border-red-400/40 text-xs font-semibold text-red-100 text-center shadow-lg">
              {errorBanner}
            </div>
          )}
        </div>

        {/* Center Stage: Clean Circular Avatar with Dedicated State Rings */}
        <div className="relative z-10 flex-1 flex items-center justify-center px-4 min-h-0">
          {!hasRemoteVideo && (
            <div className="flex flex-col items-center gap-5 text-center max-w-xs sm:max-w-sm">
              <div className="relative w-32 h-32 flex items-center justify-center">
                {/* Radiating continuous concentric wave rings ONLY during ringing state */}
                {status === 'ringing' && !isTerminal && !acceptedOnOtherDevice && (
                  <>
                    <span className="tami-call-wave" />
                    <span className="tami-call-wave tami-call-wave-delay-1" />
                    <span className="tami-call-wave tami-call-wave-delay-2" />
                  </>
                )}

                {/* Rotating Clockwise Spinner Ring: White for initiating/connecting */}
                {(status === 'initiating' || status === 'connecting') && !isTerminal && (
                  <div
                    aria-hidden="true"
                    className="absolute -inset-2 rounded-full border-2 border-white/85 border-t-transparent animate-spin pointer-events-none"
                  />
                )}

                {/* Rotating Clockwise Spinner Ring: Orange for ringing */}
                {status === 'ringing' && !isTerminal && (
                  <div
                    aria-hidden="true"
                    className="absolute -inset-2 rounded-full border-2 border-amber-500 border-t-transparent animate-spin pointer-events-none"
                  />
                )}

                <Avatar
                  src={peerAvatar}
                  name={peerName}
                  size="xl"
                  className="shadow-2xl relative z-10"
                />
              </div>

              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-bold text-white drop-shadow-sm">
                  {peerName}
                </h2>
                <p
                  className={`text-sm font-semibold tabular-nums ${
                    isTimerYellow
                      ? 'text-[#FACC15]'
                      : isTerminal
                        ? 'text-amber-200'
                        : 'text-sky-100/90'
                  }`}
                >
                  {statusText}
                </p>
              </div>
            </div>
          )}

          {/* Local PiP Camera Container (top-right by default, tap to cycle corner) */}
          {showLocalPipVideo && (
            <button
              type="button"
              onClick={cyclePipCorner}
              title="Nhấn để đổi góc khung hình của bạn"
              aria-label="Khung camera của bạn"
              className={`group absolute ${pipCornerClass} w-24 sm:w-36 aspect-[3/4] sm:aspect-video rounded-2xl overflow-hidden border border-white/40 bg-[#081326] shadow-2xl z-20 transition-all duration-300 focus:outline-none`}
            >
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${
                  facingMode === 'user' ? 'scale-x-[-1]' : ''
                }`}
              />
              {diagnosticOverride?.localCamActive && (
                <div className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-black flex flex-col items-center justify-center gap-1">
                  <Avatar src={currentUser.avatarUrl} name={currentUser.name} size="sm" />
                  <span className="text-[10px] font-bold text-white/80">Bạn</span>
                </div>
              )}
              <span className="absolute bottom-1 right-1.5 px-1.5 py-0.5 rounded-md bg-black/55 text-[9px] font-bold text-white/85 opacity-0 group-hover:opacity-100 transition-opacity">
                Đổi góc
              </span>
            </button>
          )}

          {/* Local Camera-off mini badge when in active video call */}
          {!showLocalPipVideo && isActiveCall && call.isVideo && !isTerminal && (
            <div
              className={`absolute ${pipCornerClass} w-20 sm:w-28 aspect-[3/4] sm:aspect-video rounded-2xl bg-[#07152a]/80 backdrop-blur-md border border-white/25 shadow-xl z-20 flex flex-col items-center justify-center gap-1.5`}
            >
              <Avatar src={currentUser.avatarUrl} name={currentUser.name} size="sm" />
              <span className="text-[10px] font-semibold text-white/75">Camera đang tắt</span>
            </div>
          )}

          {/* Group / Call Participants Drawer */}
          {showParticipants && (
            <div className="absolute top-3 left-3 sm:left-5 w-60 rounded-2xl tami-call-glass-popover p-3.5 space-y-2.5 z-30">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold text-sky-200/85">
                  Người tham gia ({remoteParticipants.length + 1})
                </p>
                <button
                  type="button"
                  onClick={() => setShowParticipants(false)}
                  className="text-[11px] text-white/60 hover:text-white font-bold"
                >
                  Đóng
                </button>
              </div>
              <div className="space-y-2 text-xs text-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">{currentUser.name} (Bạn)</span>
                  {micMuted ? (
                    <MicOff className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  ) : (
                    <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                </div>
                {remoteParticipants.map((p) => (
                  <div key={p.identity} className="flex items-center justify-between gap-2">
                    <span className="truncate">
                      {resolveDisplayName(p.identity, p.name || p.identity)}
                    </span>
                    {p.isMicrophoneEnabled ? (
                      <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <MicOff className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Restrained Liquid Glass Call Control Bar */}
        <div className="relative z-30 px-4 pt-5 pb-4 sm:pb-6 bg-gradient-to-t from-[#030b18]/88 via-[#06152b]/48 to-transparent flex justify-center">
          <div className="relative flex flex-col items-center">
            {/* Popover A: Audio Output Device Selector */}
            {audioMenuOpen && isActiveCall && (
              <div className="absolute bottom-full mb-3 w-64 rounded-2xl tami-call-glass-popover p-2.5 space-y-1.5 text-xs text-white z-40">
                <div className="px-2 py-1 flex items-center justify-between border-b border-white/10">
                  <span className="font-bold text-white/90">Thiết bị phát âm thanh</span>
                  <button
                    type="button"
                    onClick={toggleSpeakerMute}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                      speakerMuted ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-white/85'
                    }`}
                  >
                    {speakerMuted ? 'Đang tắt tiếng' : 'Tắt tiếng'}
                  </button>
                </div>

                {!sinkIdSupported ? (
                  <p className="px-2 py-2 text-[11px] text-white/75 leading-relaxed">
                    Trình duyệt này không hỗ trợ chuyển cổng phát âm thanh từ trang web (đang dùng cài đặt âm thanh hệ thống).
                  </p>
                ) : audioOutputs.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => void handleSelectAudioOutput('default')}
                    className="w-full px-2.5 py-2 rounded-xl bg-white/10 flex items-center justify-between text-left font-semibold"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Speaker className="w-3.5 h-3.5 text-sky-300" />
                      <span>Loa mặc định hệ thống</span>
                    </span>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  </button>
                ) : (
                  audioOutputs.map((dev, idx) => {
                    const id = dev.deviceId || 'default';
                    const selected = selectedAudioOutputId === id;
                    const label = dev.label || `Loa / Tai nghe ${idx + 1}`;
                    const isHeadset = /head|tai|airpods|bluetooth|ear/i.test(label);
                    return (
                      <button
                        key={id + idx}
                        type="button"
                        onClick={() => void handleSelectAudioOutput(id)}
                        className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition-colors ${
                          selected ? 'bg-white/18 font-bold' : 'hover:bg-white/10 font-medium'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          {isHeadset ? (
                            <Headphones className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                          ) : (
                            <Speaker className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                          )}
                          <span className="truncate">{label}</span>
                        </span>
                        {selected && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {/* Popover B: `...` More Menu (Screen Share, Flip Cam, Fullscreen, Participants) */}
            {moreMenuOpen && isActiveCall && (
              <div className="absolute bottom-full mb-3 right-0 w-56 rounded-2xl tami-call-glass-popover p-2 space-y-1 text-xs text-white z-40">
                <button
                  type="button"
                  onClick={handleToggleScreenShare}
                  className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between gap-2 text-left font-semibold"
                >
                  <span className="inline-flex items-center gap-2">
                    <Monitor className="w-4 h-4 text-sky-300" />
                    <span>{screenSharing ? 'Dừng chia sẻ màn hình' : 'Chia sẻ màn hình'}</span>
                  </span>
                  {screenSharing && <span className="w-2 h-2 rounded-full bg-emerald-400" />}
                </button>

                <button
                  type="button"
                  disabled={camOff}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleSwitchCamera();
                  }}
                  className="w-full px-3 py-2 rounded-xl hover:bg-white/10 disabled:opacity-40 flex items-center gap-2 text-left font-semibold"
                >
                  <SwitchCamera className="w-4 h-4 text-sky-300" />
                  <span>Đổi camera trước/sau</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center gap-2 text-left font-semibold"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-4 h-4 text-sky-300" />
                  ) : (
                    <Maximize2 className="w-4 h-4 text-sky-300" />
                  )}
                  <span>{isFullscreen ? 'Thu nhỏ màn hình' : 'Toàn màn hình'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setShowParticipants((v) => !v);
                  }}
                  className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between text-left font-semibold"
                >
                  <span className="inline-flex items-center gap-2">
                    <Users className="w-4 h-4 text-sky-300" />
                    <span>Người tham gia</span>
                  </span>
                  <span className="text-white/70 tabular-nums">{remoteParticipants.length + 1}</span>
                </button>
              </div>
            )}

            {/* Main 5-Control Restrained Liquid Glass Bar */}
            <div className="tami-call-glass-bar inline-flex items-center justify-center gap-2.5 sm:gap-3.5 px-3.5 sm:px-4 py-2.5 rounded-full">
              {!isCaller && status === 'ringing' ? (
                <>
                  <button
                    type="button"
                    onClick={handleRejectIncoming}
                    className="min-h-[48px] px-6 rounded-full bg-red-600 hover:bg-red-700 text-white font-bold text-sm inline-flex items-center gap-2 shadow-lg transition-transform active:scale-95"
                  >
                    <PhoneOff className="w-5 h-5" />
                    <span>Từ chối</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAcceptIncoming}
                    className="min-h-[48px] px-6 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-sm inline-flex items-center gap-2 shadow-lg transition-transform active:scale-95"
                  >
                    <PhoneIncoming className="w-5 h-5" />
                    <span>Chấp nhận</span>
                  </button>
                </>
              ) : isTerminal ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      void startCall(peerId, peerName, call.isVideo, call.conversationId, peerAvatar);
                    }}
                    className="min-h-[44px] px-5 rounded-full tami-gradient text-[#111318] font-bold text-sm inline-flex items-center gap-2 shadow-lg"
                  >
                    <Phone className="w-4 h-4" />
                    <span>Gọi lại</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-5 rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/20 text-sm font-bold"
                  >
                    Đóng
                  </button>
                </>
              ) : (
                <>
                  {/* A. Microphone */}
                  <button
                    type="button"
                    onClick={toggleMic}
                    disabled={!controlsEnabled}
                    aria-label={micMuted ? 'Bật micro' : 'Tắt micro'}
                    title={micMuted ? 'Bật micro' : 'Tắt micro'}
                    className={`w-12 h-12 rounded-full flex items-center justify-center transition-all disabled:opacity-45 shadow-md ${
                      micMuted
                        ? 'bg-red-500 hover:bg-red-600 text-white'
                        : 'bg-white/16 hover:bg-white/26 text-white border border-white/20'
                    }`}
                  >
                    {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  </button>

                  {/* B. Camera */}
                  <button
                    type="button"
                    onClick={toggleCam}
                    disabled={!controlsEnabled}
                    aria-label={camOff ? 'Bật camera' : 'Tắt camera'}
                    title={camOff ? 'Bật camera' : 'Tắt camera'}
                    className={`w-12 h-12 rounded-full flex items-center justify-center transition-all disabled:opacity-45 shadow-md ${
                      camOff
                        ? 'bg-white/12 hover:bg-white/22 text-white/75 border border-white/15'
                        : 'bg-white/22 hover:bg-white/30 text-white border border-white/28'
                    }`}
                  >
                    {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                  </button>

                  {/* C. Audio Output Switcher */}
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setAudioMenuOpen((v) => !v);
                      void refreshAudioOutputs();
                    }}
                    disabled={!controlsEnabled}
                    aria-label="Loa ngoài"
                    title="Loa ngoài"
                    className={`w-12 h-12 rounded-full flex items-center justify-center transition-all disabled:opacity-45 shadow-md ${
                      speakerMuted
                        ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                        : audioMenuOpen
                          ? 'bg-white/30 text-white border border-white/35'
                          : 'bg-white/16 hover:bg-white/26 text-white border border-white/20'
                    }`}
                  >
                    {speakerMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                  </button>

                  {/* D. Minimize into Floating Widget */}
                  <button
                    type="button"
                    onClick={() => setIsMinimized(true)}
                    aria-label="Thu nhỏ cuộc gọi"
                    title="Thu nhỏ cuộc gọi"
                    className="w-12 h-12 rounded-full bg-white/16 hover:bg-white/26 text-white border border-white/20 flex items-center justify-center shadow-md transition-all active:scale-95"
                  >
                    <Minimize2 className="w-5 h-5" />
                  </button>

                  {/* E. End Call: Minimalist PhoneOff Icon Only */}
                  <button
                    type="button"
                    onClick={handleEndCall}
                    aria-label="Kết thúc cuộc gọi"
                    title="Kết thúc cuộc gọi"
                    className="w-14 h-12 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95"
                  >
                    <PhoneOff className="w-6 h-6" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
