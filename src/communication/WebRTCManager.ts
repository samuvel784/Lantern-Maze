import type { AudioManager } from '../audio/AudioManager.ts';
import type { NetworkClient } from '../multiplayer/NetworkClient.ts';

export type MicStatus = 'off' | 'requesting' | 'active' | 'denied' | 'unavailable';
export type PeerConnectionStatus = 'connecting' | 'connected' | 'failed' | 'disconnected' | 'closed';

export interface PeerVoiceSnapshot {
  peerId: string;
  connectionState: PeerConnectionStatus;
  iceState: RTCIceConnectionState;
  iceGatheringState: RTCIceGatheringState;
  rttMs: number | null;
  distanceMeters: number | null;
  remoteMicEnabled: boolean;
  remoteMuted: boolean;
  remoteSpeakerEnabled: boolean;
  localMuted: boolean;
  localVoiceMuted: boolean;
  localAllAudioMuted: boolean;
  volume: number;
}

export interface VoiceStatusSnapshot {
  micStatus: MicStatus;
  muted: boolean;
  speakerEnabled: boolean;
  peerCount: number;
  connectedPeerCount: number;
  failedPeerCount: number;
  stunOnly: true;
  errorNotice: string | null;
  peers: Record<string, PeerVoiceSnapshot>;
}

export interface SpatialVoicePosition {
  x: number;
  y?: number;
  z: number;
}

export interface VoiceProximityInput {
  sourcePos: SpatialVoicePosition;
  listenerPos: SpatialVoicePosition;
  listenerYaw?: number;
  wallCount?: number;
  maxDistance?: number;
  refDistance?: number;
  rolloffFactor?: number;
  minVolume?: number;
  minOcclusionGain?: number;
}

export interface SpatialVoiceAttenuation {
  distance: number;
  volume: number;
  lowpassCutoffHz: number;
  pan: number;
  occlusion: number;
  occluded: boolean;
}

/**
 * Pure client-side P2P spatial attenuation utility leveraging 3D relative player positions,
 * listener yaw orientation, and maze wall obstruction counts. Runs strictly locally in-browser.
 */
export function computeSpatialVoiceAttenuation(
  input: VoiceProximityInput,
): SpatialVoiceAttenuation {
  const maxDist = Math.max(2, input.maxDistance ?? 36);
  const refDist = Math.max(0, Math.min(maxDist - 0.5, input.refDistance ?? 0.5));
  const rolloff = Math.max(0.25, input.rolloffFactor ?? 1.35);
  const minVolume = Math.max(0, Math.min(0.5, input.minVolume ?? 0.06));
  const minOcclusionGain = Math.max(0.05, Math.min(0.6, input.minOcclusionGain ?? 0.2));

  const dx = input.sourcePos.x - input.listenerPos.x;
  const sourceY = input.sourcePos.y ?? input.listenerPos.y ?? 0;
  const listenerY = input.listenerPos.y ?? input.sourcePos.y ?? 0;
  const dy = sourceY - listenerY;
  const dz = input.sourcePos.z - input.listenerPos.z;
  const distance = Math.hypot(dx, dy, dz);

  let distanceScale = 1;
  if (distance >= maxDist) {
    distanceScale = 0;
  } else if (distance > refDist) {
    const normalized = (distance - refDist) / Math.max(0.5, maxDist - refDist);
    distanceScale = Math.pow(Math.max(0, 1 - normalized), rolloff);
  }

  const wallCount = Math.max(0, Math.round(input.wallCount ?? 0));
  const occlusion = wallCount === 0 ? 0 : 1 - Math.pow(0.42, wallCount);
  const occlusionGain = 1 - occlusion * (1 - minOcclusionGain);

  const rawGain = Math.max(0, Math.min(1, distanceScale * occlusionGain));
  const volume =
    distance <= 0.001 && wallCount === 0
      ? 1
      : Math.max(minVolume, Math.min(1, rawGain));

  const lowpassCutoffHz = Math.round(360 + Math.pow(1 - occlusion, 3) * (16000 - 360));

  let pan = 0;
  if (distance > 0.05 && input.listenerYaw !== undefined) {
    const rightX = Math.cos(input.listenerYaw);
    const rightZ = -Math.sin(input.listenerYaw);
    const rightDot = (dx * rightX + dz * rightZ) / Math.max(0.6, distance);
    pan = Math.max(-0.85, Math.min(0.85, rightDot));
  }

  return {
    distance,
    volume,
    lowpassCutoffHz,
    pan,
    occlusion,
    occluded: occlusion > 0.02,
  };
}

// Strictly free STUN-only ICE configuration — zero TURN servers, zero paid voice relays.
export const STUN_ONLY_ICE_SERVERS: readonly RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' }, // free and unlimited
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const MAX_REMOTE_PEERS = 3; // Every room, including Maze Royale, holds at most 4 players (self + 3 peers)
const STATS_POLL_INTERVAL_MS = 2000;

interface PeerEntry {
  peerId: string;
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  pendingIceCandidates: RTCIceCandidateInit[];
  audioSender: RTCRtpSender | null;
  remoteStream: MediaStream | null;
  remoteMicEnabled: boolean;
  remoteMuted: boolean;
  remoteSpeakerEnabled: boolean;
  connectionState: PeerConnectionStatus;
  iceState: RTCIceConnectionState;
  iceGatheringState: RTCIceGatheringState;
  rttMs: number | null;
  lastDistanceMeters: number | null;
  lastProximityVolume: number;
  lastLowpassCutoffHz: number;
  lastPan: number;
  /** Pending ICE-restart timer and bounded retry count for flaky NATs. */
  iceRestartTimer: ReturnType<typeof setTimeout> | null;
  iceRestartAttempts: number;
}

export class WebRTCManager {
  private readonly peers = new Map<string, PeerEntry>();
  private readonly remoteVoiceMeta = new Map<
    string,
    { micEnabled: boolean; muted: boolean; speakerEnabled: boolean }
  >();
  private readonly localVoiceMutedPeers = new Set<string>();
  private readonly localAllAudioMutedPeers = new Set<string>();
  /** Peers hidden by the persistent local block list: no connection, no audio. */
  private readonly blockedPeerIds = new Set<string>();
  private knownPeerIds: string[] = [];
  private localStream: MediaStream | null = null;
  private selfId = '';
  private activeMatchId: string | null = null;
  private micStatus: MicStatus = 'off';
  private muted = false;
  private speakerEnabled = true;
  private proximityEnabled = true;
  private errorNotice: string | null = null;
  private statsIntervalId: ReturnType<typeof setInterval> | null = null;
  private statsPollInFlight = false;

  constructor(
    private readonly network: NetworkClient,
    private readonly audio: AudioManager | null,
    private readonly onStatusChange: (status: VoiceStatusSnapshot) => void,
  ) {}

  /** 0..1 output level for remote voice chat, applied on top of proximity attenuation. */
  private voiceVolume = 1;

  setVoiceVolume(volume: number): void {
    const clamped = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 1;
    if (this.voiceVolume === clamped) return;
    this.voiceVolume = clamped;
    for (const peerId of this.peers.keys()) {
      this.applyAudioElementVolume(peerId);
    }
  }

  getVoiceVolume(): number {
    return this.voiceVolume;
  }

  setProximityEnabled(enabled: boolean): void {
    this.proximityEnabled = enabled;
    if (!enabled) {
      this.resetAllPeerProximity();
    }
  }

  getStatus(): VoiceStatusSnapshot {
    const peersSnapshot: Record<string, PeerVoiceSnapshot> = {};
    let connectedPeerCount = 0;
    let failedPeerCount = 0;

    for (const [peerId, entry] of this.peers.entries()) {
      const localVoiceMuted = this.localVoiceMutedPeers.has(peerId);
      const localAllAudioMuted = this.localAllAudioMutedPeers.has(peerId);
      const localMuted = localVoiceMuted || localAllAudioMuted;
      if (entry.connectionState === 'connected') {
        connectedPeerCount += 1;
      } else if (entry.connectionState === 'failed' || entry.iceState === 'failed') {
        failedPeerCount += 1;
      }
      peersSnapshot[peerId] = {
        peerId,
        connectionState: entry.connectionState,
        iceState: entry.iceState,
        iceGatheringState: entry.iceGatheringState,
        rttMs: entry.connectionState === 'connected' ? entry.rttMs : null,
        distanceMeters: entry.lastDistanceMeters,
        remoteMicEnabled: entry.remoteMicEnabled,
        remoteMuted: entry.remoteMuted,
        remoteSpeakerEnabled: entry.remoteSpeakerEnabled,
        localMuted,
        localVoiceMuted,
        localAllAudioMuted,
        volume: !this.speakerEnabled || localMuted ? 0 : entry.lastProximityVolume,
      };
    }

    return {
      micStatus: this.micStatus,
      muted: this.muted,
      speakerEnabled: this.speakerEnabled,
      peerCount: this.peers.size,
      connectedPeerCount,
      failedPeerCount,
      stunOnly: true,
      errorNotice: this.errorNotice,
      peers: peersSnapshot,
    };
  }

  private emitStatus(): void {
    this.onStatusChange(this.getStatus());
  }

  private startStatsPolling(): void {
    if (this.statsIntervalId !== null || this.peers.size === 0) return;
    this.statsIntervalId = setInterval(() => {
      void this.pollAllPeerStats();
    }, STATS_POLL_INTERVAL_MS);
  }

  private stopStatsPolling(): void {
    if (this.statsIntervalId !== null) {
      clearInterval(this.statsIntervalId);
      this.statsIntervalId = null;
    }
    // Do not clear statsPollInFlight here: an in-flight poll clears it in its own
    // finally block. Forcing it now would let a restart run two poll loops.
  }

  private async pollSinglePeerStats(entry: PeerEntry): Promise<boolean> {
    if (
      entry.pc.connectionState === 'closed' ||
      entry.connectionState !== 'connected' ||
      typeof entry.pc.getStats !== 'function'
    ) {
      if (entry.rttMs !== null) {
        entry.rttMs = null;
        return true;
      }
      return false;
    }

    try {
      const stats = await entry.pc.getStats();
      let activePairId: string | null = null;
      stats.forEach((report) => {
        if (
          report.type === 'transport' &&
          'selectedCandidatePairId' in report &&
          typeof report.selectedCandidatePairId === 'string'
        ) {
          activePairId = report.selectedCandidatePairId;
        }
      });

      let measuredRttMs: number | null = null;
      stats.forEach((report) => {
        if (report.type !== 'candidate-pair') return;
        const pair = report as RTCIceCandidatePairStats & { selected?: boolean };
        if (
          typeof pair.currentRoundTripTime !== 'number' ||
          !Number.isFinite(pair.currentRoundTripTime)
        ) {
          return;
        }
        const isSelected =
          (activePairId !== null && report.id === activePairId) ||
          pair.nominated === true ||
          pair.selected === true;
        if (isSelected) {
          measuredRttMs = Math.max(0, Math.round(pair.currentRoundTripTime * 1000));
        } else if (measuredRttMs === null && pair.state === 'succeeded') {
          measuredRttMs = Math.max(0, Math.round(pair.currentRoundTripTime * 1000));
        }
      });

      if (entry.rttMs !== measuredRttMs) {
        entry.rttMs = measuredRttMs;
        return true;
      }
    } catch {
      // Ignore transient getStats failures during teardown
    }
    return false;
  }

  private async pollAllPeerStats(): Promise<void> {
    if (this.statsPollInFlight || this.peers.size === 0) return;
    this.statsPollInFlight = true;
    try {
      let changed = false;
      for (const entry of Array.from(this.peers.values())) {
        if (await this.pollSinglePeerStats(entry)) {
          changed = true;
        }
      }
      if (changed) {
        this.emitStatus();
      }
    } finally {
      this.statsPollInFlight = false;
    }
  }

  private getOrCreateAudioContainer(): HTMLElement | null {
    if (typeof document === 'undefined') return null;
    let container = document.getElementById('labyrinth-webrtc-audio-root');
    if (!container) {
      container = document.createElement('div');
      container.id = 'labyrinth-webrtc-audio-root';
      container.style.display = 'none';
      document.body.appendChild(container);
    }
    return container;
  }

  /**
   * Microphone permission is strictly requested only after the player clicks to activate voice.
   */
  async enableMicrophone(): Promise<boolean> {
    if (this.localStream && this.micStatus === 'active') {
      return true;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.micStatus = 'unavailable';
      this.errorNotice = 'Microphone access is unavailable in this browser or non-HTTPS context. Team text chat stays active.';
      this.emitStatus();
      return false;
    }

    this.micStatus = 'requesting';
    this.errorNotice = null;
    this.emitStatus();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      // Verify at least one live audio track and explicitly honor initial mute state
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack) {
        stream.getTracks().forEach((t) => t.stop());
        this.micStatus = 'unavailable';
        this.errorNotice = 'No audio input track was returned by your device.';
        this.emitStatus();
        return false;
      }

      audioTrack.enabled = !this.muted;
      this.localStream = stream;
      this.micStatus = 'active';
      this.errorNotice = null;

      // Attach audio track to existing peer connections cleanly (single audio sender per peer)
      for (const entry of this.peers.values()) {
        await this.attachLocalTrackToPeer(entry, audioTrack, stream);
      }

      this.network.sendVoiceState(true, this.muted, this.speakerEnabled);
      this.emitStatus();
      return true;
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        this.micStatus = 'denied';
        this.errorNotice =
          'Microphone permission was denied. Grant access in browser settings or continue using team text chat.';
      } else {
        this.micStatus = 'unavailable';
        this.errorNotice =
          'No usable microphone was found on this device. Team text chat remains active.';
      }
      this.network.sendVoiceState(false, this.muted, this.speakerEnabled);
      this.emitStatus();
      return false;
    }
  }

  disableMicrophone(): void {
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }

    for (const entry of this.peers.values()) {
      if (entry.audioSender) {
        try {
          void entry.audioSender.replaceTrack(null);
        } catch {
          // Ignore track detach failures on closed PCs
        }
      }
    }

    this.micStatus = 'off';
    this.muted = false;
    this.errorNotice = null;
    this.network.sendVoiceState(false, false, this.speakerEnabled);
    this.emitStatus();
  }

  toggleMute(): boolean {
    if (this.micStatus !== 'active' || !this.localStream) {
      return this.muted;
    }
    this.setMuted(!this.muted);
    return this.muted;
  }

  setMuted(muted: boolean): void {
    if (this.micStatus !== 'active' || !this.localStream) {
      return;
    }
    if (this.muted === muted) return;
    this.muted = muted;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !this.muted;
    }
    this.network.sendVoiceState(true, this.muted, this.speakerEnabled);
    this.emitStatus();
  }

  setSpeakerEnabled(enabled: boolean): void {
    this.speakerEnabled = enabled;
    for (const peerId of this.peers.keys()) {
      this.applyAudioElementVolume(peerId);
    }
    if (this.activeMatchId) {
      this.network.sendVoiceState(this.micStatus === 'active', this.muted, this.speakerEnabled);
    }
    this.emitStatus();
  }

  toggleSpeaker(): boolean {
    this.setSpeakerEnabled(!this.speakerEnabled);
    return this.speakerEnabled;
  }

  isSpeakerEnabled(): boolean {
    return this.speakerEnabled;
  }

  private isPeerVoiceSilenced(peerId: string): boolean {
    return this.localVoiceMutedPeers.has(peerId) || this.localAllAudioMutedPeers.has(peerId);
  }

  setPeerVoiceMute(peerId: string, muted: boolean): void {
    if (muted) {
      this.localVoiceMutedPeers.add(peerId);
    } else {
      this.localVoiceMutedPeers.delete(peerId);
    }
    this.applyAudioElementVolume(peerId);
    this.emitStatus();
  }

  togglePeerVoiceMute(peerId: string): boolean {
    const next = !this.localVoiceMutedPeers.has(peerId);
    this.setPeerVoiceMute(peerId, next);
    return next;
  }

  isPeerVoiceMuted(peerId: string): boolean {
    return this.localVoiceMutedPeers.has(peerId);
  }

  setPeerAllAudioMute(peerId: string, muted: boolean): void {
    if (muted) {
      this.localAllAudioMutedPeers.add(peerId);
    } else {
      this.localAllAudioMutedPeers.delete(peerId);
    }
    this.audio?.setPeerAllAudioMuted(peerId, muted);
    this.applyAudioElementVolume(peerId);
    this.emitStatus();
  }

  togglePeerAllAudioMute(peerId: string): boolean {
    const next = !this.localAllAudioMutedPeers.has(peerId);
    this.setPeerAllAudioMute(peerId, next);
    return next;
  }

  isPeerAllAudioMuted(peerId: string): boolean {
    return this.localAllAudioMutedPeers.has(peerId);
  }

  setPeerLocalMute(peerId: string, muted: boolean): void {
    if (muted) {
      this.localVoiceMutedPeers.add(peerId);
    } else {
      this.localVoiceMutedPeers.delete(peerId);
      this.localAllAudioMutedPeers.delete(peerId);
      this.audio?.setPeerAllAudioMuted(peerId, false);
    }
    this.applyAudioElementVolume(peerId);
    this.emitStatus();
  }

  togglePeerLocalMute(peerId: string): boolean {
    const next = !this.isPeerVoiceSilenced(peerId);
    this.setPeerLocalMute(peerId, next);
    return next;
  }

  isPeerLocalMuted(peerId: string): boolean {
    return this.isPeerVoiceSilenced(peerId);
  }

  /**
   * Updates which peers are blocked on this device. A newly blocked peer's
   * connection is closed immediately and any later signalling is ignored.
   */
  setBlockedPeers(peerIds: string[]): void {
    const next = new Set(peerIds.filter(Boolean));
    let changed = next.size !== this.blockedPeerIds.size;
    if (!changed) {
      for (const id of next) {
        if (!this.blockedPeerIds.has(id)) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) return;
    for (const peerId of Array.from(this.peers.keys())) {
      if (next.has(peerId)) this.closePeer(peerId);
    }
    this.blockedPeerIds.clear();
    for (const id of next) this.blockedPeerIds.add(id);
    if (this.peers.size === 0) this.stopStatsPolling();
    this.emitStatus();
  }

  isPeerBlocked(peerId: string): boolean {
    return this.blockedPeerIds.has(peerId);
  }

  syncPeers(selfId: string, peerIds: string[], matchId?: string): void {
    if (!selfId) return;

    // Prevent cross-match peer leakage if room changed
    if (matchId && this.activeMatchId && this.activeMatchId !== matchId) {
      this.closeAllPeersOnly();
    }
    if (matchId) {
      this.activeMatchId = matchId;
    }
    this.selfId = selfId;

    const uniqueTargets = Array.from(new Set(peerIds))
      .filter((id) => Boolean(id) && id !== selfId && !this.blockedPeerIds.has(id))
      .slice(0, MAX_REMOTE_PEERS);
    this.knownPeerIds = uniqueTargets;
    const targetSet = new Set(uniqueTargets);

    // Close removed peers
    for (const existingId of Array.from(this.peers.keys())) {
      if (!targetSet.has(existingId)) {
        this.closePeer(existingId);
      }
    }

    // Create missing peers (never duplicate existing connections)
    for (const peerId of uniqueTargets) {
      if (!this.peers.has(peerId)) {
        this.createPeer(peerId, selfId < peerId);
      }
    }

    if (this.peers.size > 0) {
      this.startStatsPolling();
    } else {
      this.stopStatsPolling();
    }

    this.emitStatus();
  }

  async reconnectPeer(peerId: string): Promise<void> {
    if (!this.selfId || !peerId || peerId === this.selfId || this.blockedPeerIds.has(peerId)) return;
    const prevMeta = this.remoteVoiceMeta.get(peerId);
    this.closePeer(peerId);
    if (prevMeta) {
      this.remoteVoiceMeta.set(peerId, prevMeta);
    }
    this.errorNotice = null;
    this.createPeer(peerId, true);
    this.startStatsPolling();
    this.emitStatus();
  }

  async reconnectFailedPeers(): Promise<void> {
    if (!this.selfId) return;
    this.errorNotice = null;
    const targets: string[] = [];
    for (const [peerId, entry] of this.peers.entries()) {
      if (
        entry.connectionState === 'failed' ||
        entry.connectionState === 'disconnected' ||
        entry.iceState === 'failed' ||
        entry.iceState === 'disconnected'
      ) {
        targets.push(peerId);
      }
    }
    // Nothing is broken: do not tear down healthy calls. A full rebuild is
    // available separately through resetVoiceSession().
    for (const peerId of targets) {
      await this.reconnectPeer(peerId);
    }
  }

  /**
   * Fully tears down and rebuilds all STUN-only P2P peer connections in the current squad room
   * without dropping the player's mic stream, mute preferences, or match membership.
   */
  async resetVoiceSession(): Promise<void> {
    if (!this.selfId) return;
    const preservedMeta = new Map(this.remoteVoiceMeta);
    const peerTargets =
      this.knownPeerIds.length > 0
        ? [...this.knownPeerIds]
        : Array.from(this.peers.keys());

    this.errorNotice = null;
    this.closeAllPeersOnly();
    for (const [peerId, meta] of preservedMeta.entries()) {
      this.remoteVoiceMeta.set(peerId, meta);
    }

    for (const peerId of peerTargets) {
      if (peerId && peerId !== this.selfId && !this.blockedPeerIds.has(peerId)) {
        this.createPeer(peerId, this.selfId < peerId);
      }
    }

    if (this.peers.size > 0) {
      this.startStatsPolling();
    }
    if (this.micStatus === 'active' || !this.speakerEnabled) {
      this.network.sendVoiceState(this.micStatus === 'active', this.muted, this.speakerEnabled);
    }
    this.emitStatus();
  }

  private async attachLocalTrackToPeer(
    entry: PeerEntry,
    track: MediaStreamTrack,
    stream: MediaStream,
  ): Promise<void> {
    if (entry.pc.signalingState === 'closed') return;
    try {
      if (entry.audioSender) {
        await entry.audioSender.replaceTrack(track);
      } else {
        const transceivers = entry.pc.getTransceivers();
        const existingAudio = transceivers.find(
          (t) => t.sender.track?.kind === 'audio' || t.receiver.track?.kind === 'audio',
        );
        if (existingAudio) {
          existingAudio.direction = 'sendrecv';
          await existingAudio.sender.replaceTrack(track);
          entry.audioSender = existingAudio.sender;
        } else {
          entry.audioSender = entry.pc.addTrack(track, stream);
        }
      }
      await this.negotiatePeer(entry);
    } catch {
      // Ignore renegotiation races cleanly
    }
  }

  private createPeer(peerId: string, shouldOfferInitially: boolean): PeerEntry {
    const existing = this.peers.get(peerId);
    if (existing) {
      return existing;
    }

    const pc = new RTCPeerConnection({
      iceServers: [...STUN_ONLY_ICE_SERVERS],
      iceCandidatePoolSize: 2,
    });

    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', 'true');
    audioEl.dataset.peerId = peerId;
    const container = this.getOrCreateAudioContainer();
    container?.appendChild(audioEl);

    const meta = this.remoteVoiceMeta.get(peerId);
    const entry: PeerEntry = {
      peerId,
      pc,
      audioEl,
      polite: this.selfId < peerId,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      pendingIceCandidates: [],
      audioSender: null,
      remoteStream: null,
      remoteMicEnabled: meta?.micEnabled ?? false,
      remoteMuted: meta?.muted ?? false,
      remoteSpeakerEnabled: meta?.speakerEnabled ?? true,
      connectionState: 'connecting',
      iceState: 'new',
      iceGatheringState: pc.iceGatheringState ?? 'new',
      rttMs: null,
      lastDistanceMeters: null,
      lastProximityVolume: 1.0,
      lastLowpassCutoffHz: 16000,
      lastPan: 0,
      iceRestartTimer: null,
      iceRestartAttempts: 0,
    };

    this.peers.set(peerId, entry);

    // Attach local audio track if mic is already enabled, otherwise prepare recvonly audio transceiver
    if (this.localStream) {
      const track = this.localStream.getAudioTracks()[0];
      if (track) {
        entry.audioSender = pc.addTrack(track, this.localStream);
      }
    } else if (shouldOfferInitially) {
      const transceiver = pc.addTransceiver('audio', { direction: 'recvonly' });
      entry.audioSender = transceiver.sender;
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.network.sendIceCandidate(peerId, event.candidate.toJSON());
      }
    };

    pc.onicegatheringstatechange = () => {
      entry.iceGatheringState = pc.iceGatheringState;
      this.emitStatus();
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      entry.remoteStream = stream;
      audioEl.srcObject = stream;
      this.audio?.attachPeerVoiceStream(peerId, stream, audioEl);
      this.applyAudioElementVolume(peerId);
      void audioEl.play().catch(() => {
        // Browser autoplay policy until interaction
      });
    };

    pc.oniceconnectionstatechange = () => {
      entry.iceState = pc.iceConnectionState;
      this.syncPeerStatusFromStates(entry);
    };

    pc.onconnectionstatechange = () => {
      this.syncPeerStatusFromStates(entry);
    };

    pc.onnegotiationneeded = () => {
      void this.negotiatePeer(entry);
    };

    if (shouldOfferInitially) {
      void this.negotiatePeer(entry);
    }

    return entry;
  }

  private syncPeerStatusFromStates(entry: PeerEntry): void {
    const conn = entry.pc.connectionState;
    const ice = entry.pc.iceConnectionState;

    if (conn === 'closed' || ice === 'closed') {
      entry.connectionState = 'closed';
      entry.rttMs = null;
      this.clearIceRestart(entry);
    } else if (conn === 'failed' || ice === 'failed') {
      entry.connectionState = 'failed';
      entry.rttMs = null;
      this.errorNotice =
        'Peer-to-peer voice connection failed under this network NAT/firewall (STUN-only). Retrying automatically; you can also use Reset Voice Session or team text chat.';
      // Try an ICE restart immediately, then give up after a bounded number of tries.
      this.scheduleIceRestart(entry, 0);
    } else if (conn === 'disconnected' || ice === 'disconnected') {
      entry.connectionState = 'disconnected';
      entry.rttMs = null;
      // "disconnected" is often transient (network switch); restart after a grace period.
      this.scheduleIceRestart(entry, 2000);
    } else if (conn === 'connected' || ice === 'connected' || ice === 'completed') {
      entry.connectionState = 'connected';
      this.clearIceRestart(entry);
      entry.iceRestartAttempts = 0;
      // Clear error notice if all remaining peers recovered
      const anyFailed = Array.from(this.peers.values()).some(
        (p) => p.connectionState === 'failed' || p.iceState === 'failed',
      );
      if (!anyFailed && this.micStatus !== 'denied' && this.micStatus !== 'unavailable') {
        this.errorNotice = null;
      }
      void this.pollSinglePeerStats(entry).then((changed) => {
        if (changed) this.emitStatus();
      });
    } else {
      entry.connectionState = 'connecting';
      entry.rttMs = null;
    }

    this.emitStatus();
  }

  /** Schedules at most one bounded ICE restart for a peer. */
  private scheduleIceRestart(entry: PeerEntry, delayMs: number): void {
    if (entry.iceRestartTimer !== null) return;
    if (entry.iceRestartAttempts >= 2) return;
    if (entry.pc.connectionState === 'closed' || entry.pc.signalingState === 'closed') return;
    entry.iceRestartTimer = setTimeout(() => {
      entry.iceRestartTimer = null;
      void this.restartPeerIce(entry);
    }, delayMs);
  }

  private clearIceRestart(entry: PeerEntry): void {
    if (entry.iceRestartTimer !== null) {
      clearTimeout(entry.iceRestartTimer);
      entry.iceRestartTimer = null;
    }
  }

  /**
   * Re-gathers ICE for one peer (new candidates, same peer connection) using the
   * free public STUN servers. No TURN relay is involved.
   */
  private async restartPeerIce(entry: PeerEntry): Promise<void> {
    if (entry.pc.connectionState === 'closed' || entry.pc.signalingState === 'closed') return;
    entry.iceRestartAttempts += 1;
    try {
      if (typeof entry.pc.restartIce === 'function') {
        entry.pc.restartIce();
      } else {
        await this.negotiatePeer(entry, true);
      }
    } catch {
      // The next disconnect/failed event can schedule another bounded attempt.
    }
  }

  private async negotiatePeer(entry: PeerEntry, iceRestart = false): Promise<void> {
    if (entry.pc.signalingState === 'closed' || entry.makingOffer) return;
    try {
      entry.makingOffer = true;
      const offer = await entry.pc.createOffer({
        offerToReceiveAudio: true,
        ...(iceRestart ? { iceRestart: true } : {}),
      });
      if (entry.pc.signalingState !== 'stable') {
        return;
      }
      await entry.pc.setLocalDescription(offer);
      if (entry.pc.localDescription) {
        this.network.sendOffer(entry.peerId, entry.pc.localDescription.toJSON());
      }
    } catch {
      // Ignore transient negotiation race
    } finally {
      entry.makingOffer = false;
    }
  }

  async handleOffer(fromId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    if (!this.selfId || fromId === this.selfId || this.blockedPeerIds.has(fromId)) return;

    let entry = this.peers.get(fromId);
    if (!entry) {
      entry = this.createPeer(fromId, false);
      if (!this.knownPeerIds.includes(fromId) && this.knownPeerIds.length < MAX_REMOTE_PEERS) {
        this.knownPeerIds.push(fromId);
      }
      this.startStatsPolling();
    }

    const pc = entry.pc;
    if (pc.signalingState === 'closed') return;

    const offerCollision =
      entry.makingOffer || (pc.signalingState !== 'stable' && !entry.isSettingRemoteAnswerPending);

    entry.ignoreOffer = !entry.polite && offerCollision;
    if (entry.ignoreOffer) {
      return;
    }

    try {
      if (offerCollision) {
        await pc.setLocalDescription({ type: 'rollback' });
      }
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this.flushPendingIce(entry);

      if (this.localStream && !entry.audioSender) {
        const track = this.localStream.getAudioTracks()[0];
        if (track) {
          const transceivers = pc.getTransceivers();
          const audioTrans = transceivers.find((t) => t.receiver.track?.kind === 'audio');
          if (audioTrans) {
            audioTrans.direction = 'sendrecv';
            await audioTrans.sender.replaceTrack(track);
            entry.audioSender = audioTrans.sender;
          } else {
            entry.audioSender = pc.addTrack(track, this.localStream);
          }
        }
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (pc.localDescription) {
        this.network.sendAnswer(fromId, pc.localDescription.toJSON());
      }
    } catch {
      // Surface failure only when ICE fails
    }
  }

  async handleAnswer(fromId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    if (this.blockedPeerIds.has(fromId)) return;
    const entry = this.peers.get(fromId);
    if (!entry || entry.pc.signalingState === 'closed') return;

    try {
      entry.isSettingRemoteAnswerPending = true;
      if (entry.pc.signalingState === 'have-local-offer') {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await this.flushPendingIce(entry);
      }
    } catch {
      // Ignore stale answer
    } finally {
      entry.isSettingRemoteAnswerPending = false;
    }
  }

  async handleIceCandidate(fromId: string, candidate: RTCIceCandidateInit): Promise<void> {
    if (this.blockedPeerIds.has(fromId)) return;
    const entry = this.peers.get(fromId);
    if (!entry || entry.pc.signalingState === 'closed') return;

    try {
      if (entry.ignoreOffer) return;
      if (!entry.pc.remoteDescription) {
        entry.pendingIceCandidates.push(candidate);
        return;
      }
      await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // Ignore invalid or late ICE candidates
    }
  }

  private async flushPendingIce(entry: PeerEntry): Promise<void> {
    const queued = entry.pendingIceCandidates.splice(0, entry.pendingIceCandidates.length);
    for (const candidate of queued) {
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore queued candidate errors
      }
    }
  }

  updatePeerVoiceMeta(
    playerId: string,
    micEnabled: boolean,
    muted: boolean,
    speakerEnabled = true,
  ): void {
    this.remoteVoiceMeta.set(playerId, { micEnabled, muted, speakerEnabled });
    const entry = this.peers.get(playerId);
    if (entry) {
      entry.remoteMicEnabled = micEnabled;
      entry.remoteMuted = muted;
      entry.remoteSpeakerEnabled = speakerEnabled;
    }
    this.emitStatus();
  }

  computeRelativeSpatialAudio(input: VoiceProximityInput): SpatialVoiceAttenuation {
    return computeSpatialVoiceAttenuation(input);
  }

  updatePeerProximity(peerId: string, input: VoiceProximityInput): number {
    const entry = this.peers.get(peerId);
    const localMuted = this.isPeerVoiceSilenced(peerId);
    const speakerBlocked = !this.speakerEnabled;

    const attenuation = computeSpatialVoiceAttenuation(input);
    if (entry) {
      entry.lastDistanceMeters = attenuation.distance;
    }

    if (!this.proximityEnabled) {
      const vol = speakerBlocked || localMuted ? 0 : 1.0;
      if (entry) {
        entry.lastProximityVolume = 1.0;
        entry.lastLowpassCutoffHz = 16000;
        entry.lastPan = 0;
      }
      const output = vol * this.voiceVolume;
      this.audio?.applyPeerVoiceAttenuation(peerId, {
        volume: output,
        lowpassCutoffHz: 16000,
        pan: 0,
      });
      if (entry) {
        entry.audioEl.volume = output;
      }
      return vol;
    }

    if (entry) {
      entry.lastProximityVolume = attenuation.volume;
      entry.lastLowpassCutoffHz = attenuation.lowpassCutoffHz;
      entry.lastPan = attenuation.pan;
    }

    const effectiveVol = speakerBlocked || localMuted ? 0 : attenuation.volume;
    const outputVol = effectiveVol * this.voiceVolume;
    this.audio?.applyPeerVoiceAttenuation(peerId, {
      volume: outputVol,
      lowpassCutoffHz: attenuation.lowpassCutoffHz,
      pan: attenuation.pan,
    });
    if (entry) {
      entry.audioEl.volume = outputVol;
    }
    return effectiveVol;
  }

  resetAllPeerProximity(): void {
    for (const [peerId, entry] of this.peers.entries()) {
      entry.lastProximityVolume = 1.0;
      entry.lastDistanceMeters = null;
      entry.lastLowpassCutoffHz = 16000;
      entry.lastPan = 0;
      const effectiveVol = !this.speakerEnabled || this.isPeerVoiceSilenced(peerId) ? 0 : 1.0;
      const outputVol = effectiveVol * this.voiceVolume;
      this.audio?.applyPeerVoiceAttenuation(peerId, {
        volume: outputVol,
        lowpassCutoffHz: 16000,
        pan: 0,
      });
      entry.audioEl.volume = outputVol;
    }
  }

  getPeerVolume(peerId: string): number {
    if (!this.speakerEnabled || this.isPeerVoiceSilenced(peerId)) return 0;
    return this.peers.get(peerId)?.lastProximityVolume ?? 1.0;
  }

  private applyAudioElementVolume(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    const effective =
      !this.speakerEnabled || this.isPeerVoiceSilenced(peerId) ? 0 : entry.lastProximityVolume;
    const output = effective * this.voiceVolume;
    entry.audioEl.volume = output;
    this.audio?.applyPeerVoiceAttenuation(peerId, {
      volume: output,
      lowpassCutoffHz: entry.lastLowpassCutoffHz,
      pan: entry.lastPan,
    });
  }

  private closePeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    this.clearIceRestart(entry);
    this.audio?.detachPeerVoiceStream(peerId);
    try {
      entry.pc.onicecandidate = null;
      entry.pc.onicegatheringstatechange = null;
      entry.pc.ontrack = null;
      entry.pc.oniceconnectionstatechange = null;
      entry.pc.onconnectionstatechange = null;
      entry.pc.onnegotiationneeded = null;
      entry.pc.close();
    } catch {
      // Ignore close failures
    }
    entry.audioEl.srcObject = null;
    entry.audioEl.remove();
    this.peers.delete(peerId);
    this.remoteVoiceMeta.delete(peerId);
    if (this.peers.size === 0) {
      this.stopStatsPolling();
    }
  }

  private closeAllPeersOnly(): void {
    this.stopStatsPolling();
    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }
    this.remoteVoiceMeta.clear();
  }

  cleanupAll(): void {
    this.closeAllPeersOnly();
    this.knownPeerIds = [];
    this.localVoiceMutedPeers.clear();
    this.localAllAudioMutedPeers.clear();
    this.audio?.clearPeerAllAudioMutes();
    this.activeMatchId = null;
    this.selfId = '';
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }
    this.micStatus = 'off';
    this.muted = false;
    this.errorNotice = null;
    this.network.sendVoiceState(false, false, this.speakerEnabled);
    if (typeof document !== 'undefined') {
      const audioRoot = document.getElementById('labyrinth-webrtc-audio-root');
      if (audioRoot && typeof audioRoot.remove === 'function') audioRoot.remove();
    }
    this.emitStatus();
  }
}

