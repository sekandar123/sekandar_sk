import { AGENT_ORDER, AGENT_REGISTRY, type AgentId } from '../types/agents';
import type { DetectedLanguage } from '../types/assistant';

export interface ActiveAgentChangeEvent {
  previousAgent: AgentId;
  activeAgent: AgentId;
  reason?: string;
  timestamp: number;
}

export interface TransferControlParams {
  fromAgent: AgentId;
  toAgent: AgentId;
  language: DetectedLanguage;
  reason?: string;
  speak?: boolean;
  /** Defaults to false: previous agent is silenced IMMEDIATELY and NEVER speaks after handover is requested. */
  announceFromCaller?: boolean;
  connectingText: string;
  greetingText: string;
  stopPreviousAgentSpeech: () => void;
  cancelPendingSpeech: () => void;
  loadAgentVoice: (agentId: AgentId) => unknown;
  speakAsAgent: (
    agentId: AgentId,
    text: string,
    language: DetectedLanguage
  ) => Promise<unknown>;
  onBeforeActivate?: () => void;
  onActivated?: (targetId: AgentId) => boolean | void;
  onRestoreMyraVoice?: () => void;
}

export interface HandoverResult {
  ok: boolean;
  activeAgent: AgentId;
  cancelled?: boolean;
  targetAgentInitialized?: boolean;
  voiceLoaded?: boolean;
  microphoneConnected?: boolean;
  handoverCompleted?: boolean;
  error?: string;
}

/**
 * Dedicated Active Agent Manager enforcing the single-speaker ownership rule:
 *  - Centralized `activeAgent` ('myra' | 'friday' | 'jarvis' | 'ultron' | 'venom').
 *  - Only the currently active agent owns the microphone, conversation session, and TTS voice.
 *  - Every handover immediately stops the previous agent's speech, cancels its pending queue,
 *    releases its voice ownership, transfers control to the target agent, loads the target's
 *    unique TTS voice ID, opens its interface, and lets ONLY the target agent greet.
 *  - `handoverGen` cancellation token guarantees delayed/superseded handovers can never overwrite
 *    the newly active agent or trigger stale audio.
 */
export class ActiveAgentManager {
  private activeAgent: AgentId = 'myra';
  private previousAgent: AgentId | null = null;
  private handoverInProgress = false;
  private handoverGen = 0;
  private lastActivationTarget: AgentId | null = null;
  private lastActivationAt = 0;
  private listeners = new Set<(event: ActiveAgentChangeEvent) => void>();

  getActiveAgent(): AgentId {
    return this.activeAgent;
  }

  getPreviousAgent(): AgentId | null {
    return this.previousAgent;
  }

  getHandoverGeneration(): number {
    return this.handoverGen;
  }

  isHandoverInProgress(): boolean {
    return this.handoverInProgress;
  }

  /**
   * Returns true if the exact same target agent is already active or was
   * just requested within the duplicate-click suppression window.
   */
  isDuplicateActivation(targetId: AgentId, windowMs = 350): boolean {
    const now = Date.now();
    if (this.lastActivationTarget === targetId && now - this.lastActivationAt < windowMs) {
      return true;
    }
    if (this.activeAgent === targetId && !this.handoverInProgress) {
      return true;
    }
    return false;
  }

  /**
   * Cancels any in-flight handover sequence so stale async steps exit immediately.
   */
  cancelActiveHandover(): void {
    this.handoverGen += 1;
    this.handoverInProgress = false;
  }

  subscribe(listener: (event: ActiveAgentChangeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: ActiveAgentChangeEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  /**
   * Sets the centralized `activeAgent` atomically and notifies all ownership subscribers
   * (VoiceManager, LiveSession, UI, and speech recognition pipeline).
   */
  setActiveAgent(agentId: AgentId, reason?: string): AgentId {
    if (!AGENT_ORDER.includes(agentId)) {
      return this.activeAgent;
    }
    const previous = this.activeAgent;
    this.previousAgent = previous;
    this.activeAgent = agentId;
    this.lastActivationTarget = agentId;
    this.lastActivationAt = Date.now();
    this.emit({
      previousAgent: previous,
      activeAgent: agentId,
      reason,
      timestamp: Date.now(),
    });
    return agentId;
  }

  /** Backwards-compatible alias for `setActiveAgent`. */
  activate(targetId: AgentId, reason?: string): AgentId {
    return this.setActiveAgent(targetId, reason);
  }

  /**
   * Transfers exclusive conversation control and voice ownership from `fromAgent` to `toAgent`.
   */
  async transferAgentControl(params: TransferControlParams): Promise<HandoverResult> {
    const speak = params.speak !== false;
    const announceFromCaller = Boolean(params.announceFromCaller);
    if (!AGENT_ORDER.includes(params.fromAgent) || !AGENT_ORDER.includes(params.toAgent)) {
      return {
        ok: false,
        activeAgent: this.activeAgent,
        targetAgentInitialized: false,
        voiceLoaded: false,
        microphoneConnected: false,
        handoverCompleted: false,
        error: `Invalid agent ID in handover (${String(params.fromAgent)} → ${String(params.toAgent)}).`,
      };
    }
    const callerLabel = params.fromAgent.toUpperCase();
    const targetLabel = params.toAgent.toUpperCase();
    const startedAt = Date.now();

    const myGen = ++this.handoverGen;
    this.handoverInProgress = true;
    this.lastActivationTarget = params.toAgent;
    this.lastActivationAt = startedAt;

    let targetAgentInitialized = false;
    let voiceLoaded = false;
    let microphoneConnected = false;

    const emitDebug = (
      stage: string,
      extra?: {
        handoverCompleted?: boolean;
        handoverError?: string | null;
      }
    ) => {
      console.info('[AgentHandoverDebug]', {
        stage,
        callerAgent: callerLabel,
        recognizedCommand: params.reason ?? '',
        targetAgent: targetLabel,
        callAgentStarted: true,
        targetAgentInitialized,
        voiceLoaded,
        microphoneConnected,
        handoverCompleted: extra?.handoverCompleted ?? false,
        handoverError: extra?.handoverError ?? null,
        handoverGen: myGen,
      });
    };

    emitDebug('started');

    try {
      // 1 & 2. Immediately stop previous agent speech & cancel pending queues
      params.stopPreviousAgentSpeech();
      params.cancelPendingSpeech();

      if (announceFromCaller && speak) {
        try {
          await params.speakAsAgent(params.fromAgent, params.connectingText, params.language);
        } catch (err) {
          emitDebug('caller_announce_error', {
            handoverError: err instanceof Error ? err.message : String(err),
          });
        }
        if (myGen !== this.handoverGen) {
          emitDebug('cancelled_before_switch', { handoverError: 'Superseded by newer handover.' });
          return {
            ok: false,
            activeAgent: this.activeAgent,
            cancelled: true,
            targetAgentInitialized,
            voiceLoaded,
            microphoneConnected,
            handoverCompleted: false,
          };
        }
        params.stopPreviousAgentSpeech();
        params.cancelPendingSpeech();
      }

      // 3 & 4. Release previous ownership & atomically switch activeAgent = toAgent
      params.onBeforeActivate?.();
      this.setActiveAgent(params.toAgent, params.reason);
      targetAgentInitialized = this.activeAgent === params.toAgent;

      // 5. Load target agent's unique TTS voice configuration
      if (params.toAgent === 'myra') {
        params.onRestoreMyraVoice?.();
      }
      const loadedCfg = params.loadAgentVoice(params.toAgent);
      voiceLoaded = loadedCfg !== false;

      // 6. Activate target agent's independent session & interface & connect microphone
      const micOk = params.onActivated?.(params.toAgent);
      microphoneConnected = Boolean(micOk);
      emitDebug('interface_and_voice_ready');

      if (myGen !== this.handoverGen || this.activeAgent !== params.toAgent) {
        emitDebug('cancelled_after_activate', { handoverError: 'Superseded by newer handover.' });
        return {
          ok: false,
          activeAgent: this.activeAgent,
          cancelled: true,
          targetAgentInitialized,
          voiceLoaded,
          microphoneConnected,
          handoverCompleted: false,
        };
      }

      // 7. Only the newly active target agent greets using its OWN voice (guarded with timeout so TTS never hangs handover)
      if (speak) {
        let greetingTimerId: number | null = null;
        try {
          await Promise.race([
            params.speakAsAgent(params.toAgent, params.greetingText, params.language),
            new Promise<void>((_, reject) => {
              greetingTimerId = window.setTimeout(
                () => reject(new Error(`${targetLabel} greeting timed out after 8s.`)),
                8000
              );
            }),
          ]);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const ok = myGen === this.handoverGen && this.activeAgent === params.toAgent;
          emitDebug('greeting_warning', {
            handoverCompleted: ok,
            handoverError: msg,
          });
          // Activation succeeded even if greeting audio failed/timed out — return warning error string
          return {
            ok,
            activeAgent: this.activeAgent,
            targetAgentInitialized,
            voiceLoaded,
            microphoneConnected,
            handoverCompleted: ok,
            error: msg,
          };
        } finally {
          if (greetingTimerId !== null) {
            window.clearTimeout(greetingTimerId);
          }
        }
      }

      const ok = myGen === this.handoverGen && this.activeAgent === params.toAgent;
      emitDebug(ok ? 'completed' : 'cancelled', {
        handoverCompleted: ok,
        handoverError: ok ? null : 'Handover superseded before completion.',
      });
      console.info('[AgentHandover]', {
        callerAgent: callerLabel,
        targetAgent: targetLabel,
        status: ok ? 'completed' : 'cancelled',
        durationMs: Date.now() - startedAt,
      });

      return {
        ok,
        activeAgent: this.activeAgent,
        targetAgentInitialized,
        voiceLoaded,
        microphoneConnected,
        handoverCompleted: ok,
        ...(myGen !== this.handoverGen ? { cancelled: true } : {}),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Agent handover failed.';
      emitDebug('failed', { handoverCompleted: false, handoverError: msg });
      console.error('[AgentHandover]', {
        callerAgent: callerLabel,
        targetAgent: targetLabel,
        status: 'failed',
        error: msg,
      });
      return {
        ok: false,
        activeAgent: this.activeAgent,
        targetAgentInitialized,
        voiceLoaded,
        microphoneConnected,
        handoverCompleted: false,
        error: msg,
      };
    } finally {
      if (myGen === this.handoverGen) {
        this.handoverInProgress = false;
      }
    }
  }

  /**
   * Race-safe wrapper delegating to `transferAgentControl`.
   */
  async performHandover(params: {
    fromId: AgentId;
    targetId: AgentId;
    language: DetectedLanguage;
    reason?: string;
    speak?: boolean;
    immediateSwitch?: boolean;
    connectingText: string;
    greetingText: string;
    stopAllSpeech: () => void;
    loadAgentVoice?: (agentId: AgentId) => unknown;
    speakAs: (
      agentId: AgentId,
      text: string,
      language: DetectedLanguage
    ) => Promise<unknown>;
    onBeforeActivate?: () => void;
    onActivated?: (targetId: AgentId) => boolean | void;
    onRestoreMyraVoice?: () => void;
  }): Promise<HandoverResult> {
    return this.transferAgentControl({
      fromAgent: params.fromId,
      toAgent: params.targetId,
      language: params.language,
      reason: params.reason,
      speak: params.speak,
      announceFromCaller: false,
      connectingText: params.connectingText,
      greetingText: params.greetingText,
      stopPreviousAgentSpeech: params.stopAllSpeech,
      cancelPendingSpeech: params.stopAllSpeech,
      loadAgentVoice: params.loadAgentVoice ?? (() => true),
      speakAsAgent: params.speakAs,
      onBeforeActivate: params.onBeforeActivate,
      onActivated: params.onActivated,
      onRestoreMyraVoice: params.onRestoreMyraVoice,
    });
  }

  getAgentDisplayName(agentId: AgentId): string {
    return AGENT_REGISTRY[agentId].name;
  }
}
