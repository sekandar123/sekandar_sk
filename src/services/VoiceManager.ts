import {
  AGENT_ORDER,
  AGENT_REGISTRY,
  AGENT_VOICE_IDS,
  MYRA_VOICE_ID,
  type AgentId,
  type AgentVoiceProvider,
  type AgentVoiceStatus,
  type VoiceManagerSnapshot,
} from '../types/agents';
import { authorizedFetch } from './DeviceAuthService';
import type {
  CharacterAlignment,
  DetectedLanguage,
  EmotionState,
} from '../types/assistant';
import type { AudioStreamer } from './AudioStreamer';
import { agentWorkspaceStore } from './AgentWorkspaceStore';
import { safeParseJsonBody } from '../utils/safeFetchJson';

export interface LoadedAgentVoiceConfig {
  agentId: AgentId;
  voiceId: string;
  voiceName: string;
  preferredElevenLabsName: string;
  displayLabel: string;
  gender: 'female' | 'male';
  pitch: number;
  speed: number;
  postPlaybackPitch: number;
  toneProfile: string;
  styleDirective: string;
}

export interface VoiceManagerHost {
  audioStreamer: AudioStreamer;
  isSpeakerMuted: () => boolean;
  /** Returns the centralized activeAgent ID from ActiveAgentManager (hard ownership source of truth). */
  getActiveAgent: () => AgentId;
  getMyraVoiceId: () => string;
  getMyraVoiceLabel: () => string;
  /** Calls MYRA's untouched original speech pipeline (ElevenLabs/Gemini + lip sync). */
  speakMyraOriginal: (
    text: string,
    language: DetectedLanguage,
    speechSessionId: number
  ) => Promise<{
    ok: boolean;
    provider?: AgentVoiceProvider;
    voiceLabel?: string;
    error?: string;
  }>;
  /** Immediately cancels any active MYRA live session / WebSocket playback / TTS fetch. */
  cancelExternalPlayback: () => void;
  /** Called right after switching back to MYRA so her original tone/pitch/speed settings are restored. */
  restoreMyraVoiceConfig: () => void;
  /** Optional listener for speaking state changes (e.g. avatar/UI animations). */
  onSpeakingChange?: (agentId: AgentId | null) => void;
}

function makeInitialStatuses(): Record<AgentId, AgentVoiceStatus> {
  return {
    myra: 'ready',
    friday: 'ready',
    jarvis: 'ready',
    ultron: 'ready',
    venom: 'ready',
  };
}

function makeInitialErrors(): Record<AgentId, string | null> {
  return {
    myra: null,
    friday: null,
    jarvis: null,
    ultron: null,
    venom: null,
  };
}

function makeInitialProviders(): Record<AgentId, AgentVoiceProvider> {
  return {
    myra: 'none',
    friday: 'none',
    jarvis: 'none',
    ultron: 'none',
    venom: 'none',
  };
}

function makeInitialLabels(): Record<AgentId, string> {
  const out = {} as Record<AgentId, string>;
  for (const id of AGENT_ORDER) {
    out[id] = AGENT_REGISTRY[id].voice.voiceDisplayLabel;
  }
  return out;
}

/**
 * Centralized Voice Manager enforcing EXCLUSIVE ACTIVE-AGENT VOICE OWNERSHIP:
 *  - Tracks `activeAgent` and a monotonic `speechSessionId`.
 *  - Only `agentId === activeAgent` can synthesize or play audio.
 *  - All inactive agents (including MYRA when a specialist is active) remain completely silent.
 *  - Every handover immediately stops previous audio, cancels pending speech queues,
 *    increments `speechSessionId` to drop delayed responses from old agents, and loads
 *    the new agent's unique TTS voice ID.
 *  - Specialist agents can NEVER use MYRA_VOICE_ID.
 */
export class VoiceManager {
  private host: VoiceManagerHost;
  private listeners = new Set<(snap: VoiceManagerSnapshot) => void>();
  private activeAgent: AgentId = 'myra';
  private speechSessionId = 0;
  private activeAbortController: AbortController | null = null;
  private loadedVoiceConfig: LoadedAgentVoiceConfig;
  private snapshot: VoiceManagerSnapshot;

  constructor(host: VoiceManagerHost) {
    this.host = host;
    this.activeAgent = host.getActiveAgent();
    const labels = makeInitialLabels();
    labels.myra = host.getMyraVoiceLabel() || AGENT_REGISTRY.myra.voice.voiceDisplayLabel;
    this.loadedVoiceConfig = this.buildVoiceConfig(this.activeAgent);

    this.snapshot = {
      speakingAgent: null,
      activeVoiceLabel: labels[this.activeAgent],
      activeVoiceProvider: 'none',
      voiceStatusByAgent: makeInitialStatuses(),
      voiceErrorByAgent: makeInitialErrors(),
      voiceProviderByAgent: makeInitialProviders(),
      voiceLabelByAgent: labels,
      lastVoiceError: null,
    };
  }

  subscribe(listener: (snap: VoiceManagerSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): VoiceManagerSnapshot {
    return this.snapshot;
  }

  getActiveAgent(): AgentId {
    return this.activeAgent;
  }

  getSpeechSessionId(): number {
    return this.speechSessionId;
  }

  getLoadedVoiceConfig(): LoadedAgentVoiceConfig {
    return this.loadedVoiceConfig;
  }

  isAgentAllowedToSpeak(agentId: AgentId): boolean {
    return agentId === this.activeAgent && agentId === this.host.getActiveAgent();
  }

  private emit(partial: Partial<VoiceManagerSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private setAgentVoiceState(
    agentId: AgentId,
    patch: {
      status?: AgentVoiceStatus;
      error?: string | null;
      provider?: AgentVoiceProvider;
      label?: string;
    }
  ): void {
    this.emit({
      voiceStatusByAgent:
        patch.status !== undefined
          ? { ...this.snapshot.voiceStatusByAgent, [agentId]: patch.status }
          : this.snapshot.voiceStatusByAgent,
      voiceErrorByAgent:
        patch.error !== undefined
          ? { ...this.snapshot.voiceErrorByAgent, [agentId]: patch.error }
          : this.snapshot.voiceErrorByAgent,
      voiceProviderByAgent:
        patch.provider !== undefined
          ? { ...this.snapshot.voiceProviderByAgent, [agentId]: patch.provider }
          : this.snapshot.voiceProviderByAgent,
      voiceLabelByAgent:
        patch.label !== undefined
          ? { ...this.snapshot.voiceLabelByAgent, [agentId]: patch.label }
          : this.snapshot.voiceLabelByAgent,
      ...(patch.error !== undefined ? { lastVoiceError: patch.error } : {}),
    });
  }

  private buildVoiceConfig(agentId: AgentId): LoadedAgentVoiceConfig {
    const def = AGENT_REGISTRY[agentId];
    if (agentId === 'myra') {
      const configuredId = this.host.getMyraVoiceId().trim() || MYRA_VOICE_ID;
      const myraLabel = this.host.getMyraVoiceLabel() || def.voice.voiceDisplayLabel;
      return {
        agentId: 'myra',
        voiceId: configuredId,
        voiceName: def.voice.voiceName,
        preferredElevenLabsName: def.voice.preferredElevenLabsName,
        displayLabel: myraLabel,
        gender: 'female',
        pitch: def.voice.pitch,
        speed: def.voice.speed,
        postPlaybackPitch: def.voice.postPlaybackPitch,
        toneProfile: def.voice.toneProfile,
        styleDirective: def.voice.styleDirective,
      };
    }

    const voiceId = def.voice.elevenLabsVoiceId || AGENT_VOICE_IDS[agentId];
    return {
      agentId,
      voiceId,
      voiceName: def.voice.voiceName,
      preferredElevenLabsName: def.voice.preferredElevenLabsName,
      displayLabel: def.voice.voiceDisplayLabel,
      gender: def.voice.gender,
      pitch: def.voice.pitch,
      speed: def.voice.speed,
      postPlaybackPitch: def.voice.postPlaybackPitch,
      toneProfile: def.voice.toneProfile,
      styleDirective: def.voice.styleDirective,
    };
  }

  /**
   * Transfers exclusive voice ownership to `agentId`.
   * Stops previous agent audio, cancels pending speech queues, and loads the new agent's voice.
   */
  setActiveAgent(agentId: AgentId): void {
    const changing = this.activeAgent !== agentId;
    if (changing) {
      this.stopPreviousAgentSpeech();
      this.cancelPendingSpeech();
    }
    this.activeAgent = agentId;
    if (agentId === 'myra') {
      this.host.restoreMyraVoiceConfig();
    }
    const cfg = this.loadAgentVoice(agentId);
    this.emit({
      activeVoiceLabel: cfg.displayLabel,
      activeVoiceProvider: this.snapshot.voiceProviderByAgent[agentId] ?? 'none',
    });
  }

  /**
   * Loads and applies the unique TTS voice configuration for the given agent.
   */
  loadAgentVoice(agentId: AgentId): LoadedAgentVoiceConfig {
    const cfg = this.buildVoiceConfig(agentId);
    this.loadedVoiceConfig = cfg;

    // Apply agent-specific EQ profile immediately (MYRA restores her exact settings)
    if (agentId === 'myra') {
      this.host.restoreMyraVoiceConfig();
    } else {
      this.host.audioStreamer.setVoiceToneProfile(
        cfg.toneProfile === 'crisp-synthetic'
          ? 'crisp-synthetic'
          : cfg.toneProfile === 'calm-studio'
            ? 'calm-studio'
            : 'balanced-ai'
      );
    }

    this.emit({
      activeVoiceLabel: cfg.displayLabel,
      voiceLabelByAgent: {
        ...this.snapshot.voiceLabelByAgent,
        [agentId]: cfg.displayLabel,
      },
    });
    return cfg;
  }

  /**
   * Cancels all pending/in-flight TTS requests and clears the audio playback queue,
   * advancing `speechSessionId` so delayed responses from an old agent are discarded.
   */
  cancelPendingSpeech(): void {
    this.speechSessionId += 1;
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    try {
      this.host.audioStreamer.interruptPlayback();
    } catch {
      // Ignore interrupt errors
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }
  }

  /**
   * Immediately halts any currently playing speech (MYRA Live WebSocket audio,
   * ElevenLabs/Gemini WAV buffers, and browser SpeechSynthesis) and releases speaking state.
   */
  stopPreviousAgentSpeech(): void {
    this.speechSessionId += 1;
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    try {
      this.host.cancelExternalPlayback();
    } catch {
      // Ignore external cancel errors
    }
    try {
      this.host.audioStreamer.interruptPlayback();
    } catch {
      // Ignore interrupt errors
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }

    const prevSpeaking = this.snapshot.speakingAgent;
    const nextStatuses = { ...this.snapshot.voiceStatusByAgent };
    for (const id of AGENT_ORDER) {
      if (nextStatuses[id] === 'speaking' || nextStatuses[id] === 'synthesizing') {
        nextStatuses[id] = 'ready';
      }
    }
    this.emit({
      speakingAgent: null,
      voiceStatusByAgent: nextStatuses,
    });
    if (prevSpeaking !== null) {
      this.host.onSpeakingChange?.(null);
    }
  }

  /**
   * Stops ALL active and queued speech across all agents.
   */
  stopAllSpeech(): void {
    this.stopPreviousAgentSpeech();
    this.cancelPendingSpeech();
  }

  /**
   * Restores MYRA's exact original voice configuration (tone profile, pitch, speed, label).
   */
  restoreMyraVoice(): void {
    this.host.restoreMyraVoiceConfig();
    const myraLabel =
      this.host.getMyraVoiceLabel() || AGENT_REGISTRY.myra.voice.voiceDisplayLabel;
    this.emit({
      activeVoiceLabel: myraLabel,
      voiceLabelByAgent: {
        ...this.snapshot.voiceLabelByAgent,
        myra: myraLabel,
      },
    });
  }

  /**
   * Clears any recorded voice error for an agent (e.g. after dismissing a banner).
   */
  clearVoiceError(agentId?: AgentId): void {
    if (agentId) {
      this.setAgentVoiceState(agentId, { error: null, status: 'ready' });
      return;
    }
    this.emit({
      voiceErrorByAgent: makeInitialErrors(),
      lastVoiceError: null,
    });
  }

  /**
   * Core exclusive speech function.
   * CRITICAL SAFETY RULE:
   *  - MUST verify `agentId === activeAgent` before synthesizing AND before playing audio.
   *  - Uses `speechSessionId` so delayed responses from an old agent NEVER play after handover.
   *  - NEVER uses MYRA_VOICE_ID for any specialist agent.
   */
  async speakAsAgent(
    agentId: AgentId,
    text: string,
    language: DetectedLanguage,
    emotion?: EmotionState
  ): Promise<{ ok: boolean; error?: string; provider: AgentVoiceProvider; blocked?: boolean }> {
    const cleanText = text.trim();
    if (!cleanText) {
      return { ok: true, provider: 'none' };
    }
    if (this.host.isSpeakerMuted()) {
      return { ok: true, provider: 'none' };
    }

    // HARD OWNERSHIP CHECK #1: Only the currently active agent can speak!
    const currentOwner = this.host.getActiveAgent();
    if (agentId !== this.activeAgent || agentId !== currentOwner) {
      return {
        ok: false,
        provider: 'none',
        blocked: true,
        error: `Blocked speech from inactive agent ${agentId.toUpperCase()} (active: ${currentOwner.toUpperCase()}).`,
      };
    }

    // 1. Stop any lingering speech and clear pending queues before starting this utterance
    this.stopPreviousAgentSpeech();
    this.cancelPendingSpeech();
    const mySessionId = ++this.speechSessionId;

    // Load exact voice configuration for this active agent
    const voiceCfg = this.loadAgentVoice(agentId);
    agentWorkspaceStore.appendSpeechHistory(agentId, {
      text: cleanText,
      language: String(language || 'auto'),
      voiceLabel: voiceCfg.displayLabel,
    });

    // 2. MYRA uses her untouched original voice configuration & lip sync pipeline
    if (agentId === 'myra') {
      this.setAgentVoiceState('myra', {
        status: 'synthesizing',
        error: null,
        label: voiceCfg.displayLabel,
      });
      this.emit({
        speakingAgent: 'myra',
        activeVoiceLabel: voiceCfg.displayLabel,
      });
      this.host.onSpeakingChange?.('myra');

      try {
        const res = await this.host.speakMyraOriginal(cleanText, language, mySessionId);
        // HARD OWNERSHIP CHECK #2: Ensure MYRA is still active and session wasn't cancelled
        if (
          mySessionId !== this.speechSessionId ||
          this.activeAgent !== 'myra' ||
          this.host.getActiveAgent() !== 'myra'
        ) {
          return {
            ok: false,
            provider: 'none',
            blocked: true,
            error: 'Speech interrupted by handover.',
          };
        }
        if (!res.ok) {
          const errMsg = res.error || 'MYRA voice service is unavailable.';
          this.setAgentVoiceState('myra', {
            status: 'unavailable',
            error: errMsg,
            provider: 'none',
          });
          this.emit({ speakingAgent: null });
          this.host.onSpeakingChange?.(null);
          return { ok: false, provider: 'none', error: errMsg };
        }
        this.setAgentVoiceState('myra', {
          status: 'ready',
          error: null,
          provider: res.provider ?? 'elevenlabs',
          label: res.voiceLabel || voiceCfg.displayLabel,
        });
        this.emit({
          speakingAgent: null,
          activeVoiceProvider: res.provider ?? 'elevenlabs',
          activeVoiceLabel: res.voiceLabel || voiceCfg.displayLabel,
        });
        this.host.onSpeakingChange?.(null);
        return { ok: true, provider: res.provider ?? 'elevenlabs' };
      } catch (err) {
        if (mySessionId !== this.speechSessionId || this.activeAgent !== 'myra') {
          return { ok: false, provider: 'none', error: 'Speech interrupted.' };
        }
        const errMsg =
          err instanceof Error ? err.message : 'MYRA voice playback failed.';
        this.setAgentVoiceState('myra', {
          status: 'error',
          error: errMsg,
          provider: 'none',
        });
        this.emit({ speakingAgent: null });
        this.host.onSpeakingChange?.(null);
        return { ok: false, provider: 'none', error: errMsg };
      }
    }

    // 3. Specialist agents (FRIDAY, JARVIS, ULTRON, VENOM) — strict independent voice!
    const def = AGENT_REGISTRY[agentId];
    const configuredMyraVoiceId = this.host.getMyraVoiceId().trim();
    const forbiddenVoiceIds = Array.from(
      new Set(
        [MYRA_VOICE_ID, configuredMyraVoiceId].filter((v) => v && v.trim().length > 0)
      )
    );
    const controller = new AbortController();
    this.activeAbortController = controller;
    const ttsTimeoutId = window.setTimeout(() => controller.abort(), 7000);

    this.setAgentVoiceState(agentId, {
      status: 'synthesizing',
      error: null,
      label: voiceCfg.displayLabel,
    });
    this.emit({
      activeVoiceLabel: voiceCfg.displayLabel,
      activeVoiceProvider: 'none',
    });

    try {
      const res = await authorizedFetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          agentId,
          speechSessionId: mySessionId,
          text: cleanText,
          voiceName: voiceCfg.voiceName,
          alternateVoiceId: voiceCfg.voiceId,
          voiceToneProfile: voiceCfg.toneProfile,
          voicePitch: voiceCfg.pitch,
          voiceSpeed: voiceCfg.speed,
          gender: voiceCfg.gender,
          styleDirective: voiceCfg.styleDirective,
          strictVoiceIdentity: true,
          forbiddenVoiceIds,
          ttsQualityMode: 'fast',
          language,
          emotion: emotion ?? 'confident',
        }),
      });

      // HARD OWNERSHIP CHECK #2 (after network fetch, before audio decode/play)
      if (
        mySessionId !== this.speechSessionId ||
        controller.signal.aborted ||
        !this.isAgentAllowedToSpeak(agentId)
      ) {
        return {
          ok: false,
          provider: 'none',
          blocked: true,
          error: 'Speech interrupted by handover.',
        };
      }

      const data =
        (await safeParseJsonBody<{
          ok?: boolean;
          audioBase64?: string;
          voiceName?: string;
          usedVoiceName?: string;
          provider?: 'elevenlabs' | 'gemini' | 'gemini-fallback';
          alignment?: CharacterAlignment;
          error?: string;
        }>(res)) ?? {};

      if (!res.ok || !data.ok || !data.audioBase64) {
        const retryHeader = res.headers.get('Retry-After');
        const errMsg =
          data.error ||
          (res.status === 429
            ? `${def.name} voice rate limit reached (HTTP 429)${retryHeader ? `. Please wait ${retryHeader}s.` : '. Please wait for quota reset.'}`
            : `${def.name} voice service unavailable (HTTP ${res.status}). Refusing to substitute another agent's voice.`);
        this.setAgentVoiceState(agentId, {
          status: 'unavailable',
          error: errMsg,
          provider: 'none',
        });
        this.emit({ speakingAgent: null, activeVoiceProvider: 'none' });
        this.host.onSpeakingChange?.(null);
        return { ok: false, provider: 'none', error: errMsg };
      }

      // Hard client-side guard: NEVER play MYRA_VOICE_ID for another agent
      if (
        data.voiceName &&
        forbiddenVoiceIds.includes(data.voiceName.trim())
      ) {
        const errMsg = `Blocked cross-voice fallback: server returned MYRA's voice for ${def.name}.`;
        this.setAgentVoiceState(agentId, {
          status: 'error',
          error: errMsg,
          provider: 'none',
        });
        this.emit({ speakingAgent: null, activeVoiceProvider: 'none' });
        this.host.onSpeakingChange?.(null);
        return { ok: false, provider: 'none', error: errMsg };
      }

      // HARD OWNERSHIP CHECK #3 (immediately before audio playback)
      if (
        mySessionId !== this.speechSessionId ||
        this.host.isSpeakerMuted() ||
        !this.isAgentAllowedToSpeak(agentId)
      ) {
        return {
          ok: false,
          provider: 'none',
          blocked: true,
          error: 'Speech cancelled.',
        };
      }

      const resolvedProvider: AgentVoiceProvider =
        data.provider === 'elevenlabs' ? 'elevenlabs' : 'gemini';
      const resolvedLabel =
        data.usedVoiceName
          ? `${data.usedVoiceName} · ${resolvedProvider === 'elevenlabs' ? 'ElevenLabs' : 'Gemini'}`
          : resolvedProvider === 'elevenlabs'
            ? `${voiceCfg.preferredElevenLabsName} · ElevenLabs`
            : `${data.voiceName || voiceCfg.voiceName} · Gemini`;

      this.setAgentVoiceState(agentId, {
        status: 'speaking',
        error: null,
        provider: resolvedProvider,
        label: resolvedLabel,
      });
      this.emit({
        speakingAgent: agentId,
        activeVoiceProvider: resolvedProvider,
        activeVoiceLabel: resolvedLabel,
      });
      this.host.onSpeakingChange?.(agentId);

      await this.host.audioStreamer.playWavBase64(
        data.audioBase64,
        1.0,
        voiceCfg.postPlaybackPitch,
        cleanText,
        data.alignment
      );

      if (mySessionId === this.speechSessionId && this.isAgentAllowedToSpeak(agentId)) {
        this.setAgentVoiceState(agentId, {
          status: 'ready',
          provider: resolvedProvider,
          label: resolvedLabel,
        });
        this.emit({ speakingAgent: null });
        this.host.onSpeakingChange?.(null);
      }
      return { ok: true, provider: resolvedProvider };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, provider: 'none', error: 'Speech interrupted.' };
      }
      if (mySessionId !== this.speechSessionId || !this.isAgentAllowedToSpeak(agentId)) {
        return { ok: false, provider: 'none', blocked: true, error: 'Speech interrupted.' };
      }
      const errMsg =
        err instanceof Error
          ? `${def.name} voice unavailable: ${err.message}`
          : `${def.name} voice service unavailable.`;
      this.setAgentVoiceState(agentId, {
        status: 'unavailable',
        error: errMsg,
        provider: 'none',
      });
      this.emit({ speakingAgent: null, activeVoiceProvider: 'none' });
      this.host.onSpeakingChange?.(null);
      return { ok: false, provider: 'none', error: errMsg };
    } finally {
      window.clearTimeout(ttsTimeoutId);
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
    }
  }

  /**
   * Backwards-compatible alias for `speakAsAgent`.
   */
  async speak(
    agentId: AgentId,
    text: string,
    language: DetectedLanguage,
    emotion?: EmotionState
  ): Promise<{ ok: boolean; error?: string; provider: AgentVoiceProvider; blocked?: boolean }> {
    return this.speakAsAgent(agentId, text, language, emotion);
  }

  /**
   * Speaks a short voice identity test phrase for an agent.
   * Only plays when that agent currently holds voice ownership (or refuses with a clear message).
   */
  async testAgentVoice(
    agentId: AgentId,
    language: DetectedLanguage = 'English'
  ): Promise<{ ok: boolean; error?: string }> {
    const def = AGENT_REGISTRY[agentId];
    const line =
      language === 'Bengali'
        ? def.onlineGreetingBn
        : def.onlineGreetingEn;

    if (!this.isAgentAllowedToSpeak(agentId)) {
      return {
        ok: false,
        error: `Switch to ${def.name} first so ${def.name} owns the voice channel.`,
      };
    }

    const res = await this.speakAsAgent(agentId, line, language, 'confident');
    return { ok: res.ok, error: res.error };
  }
}
