import type {
  DetectedLanguage,
  PreferredLanguage,
  VoiceRecognitionStatus,
} from '../types/assistant';

export type VoiceCommandIntent =
  | 'wake_up'
  | 'open_youtube'
  | 'volume_up'
  | 'volume_down'
  | 'media_pause'
  | 'media_resume'
  | 'stop_speaking'
  | 'tell_time'
  | 'close_current_tab'
  | 'open_3d_studio'
  | 'open_avatar_stage'
  | 'open_vscode_studio'
  | 'open_google_maps'
  | 'map_current_location'
  | 'map_zoom_in'
  | 'map_zoom_out'
  | 'map_rotate'
  | 'map_satellite_view'
  | 'map_normal_view'
  | 'map_find_place'
  | 'map_find_nearby'
  | 'map_reset'
  | 'confirm_action'
  | 'cancel_action'
  | 'emergency_stop';

export interface ParsedVoiceCommand {
  intent: VoiceCommandIntent;
  label: string;
  language: DetectedLanguage;
  requiresConfirmation: boolean;
  query?: string;
}

function detectCmdLang(text: string): DetectedLanguage {
  if (/[\u0980-\u09FF]/.test(text)) return 'Bengali';
  if (/[\u0900-\u097F]/.test(text)) return 'Hindi';
  if (
    /\b(jago|otho|kholo|barao|komao|thamao|chala|chalu|bondho|somoy|koyta|baje|ha|na|batil|ghorao|dekhao|khujo|boro|choto)\b/i.test(
      text
    )
  ) {
    return 'Bengali';
  }
  return 'English';
}

function extractMapPlaceQuery(cleaned: string): string {
  const withoutWake = cleaned
    .replace(/^(hey|hi|hello)\s+myra\s+/i, '')
    .replace(/^myra\s+/i, '')
    .replace(/^(please\s+)/i, '')
    .trim();

  const enMatch = withoutWake.match(
    /^(?:find|search(?:\s+for)?|locate|show(?:\s+me)?|go\s+to|take\s+me\s+to|navigate\s+to)\s+(.+)$/i
  );
  if (enMatch?.[1]) {
    return enMatch[1]
      .replace(/\s+(?:on|in)\s+(?:google\s+)?maps?$/i, '')
      .replace(/^(?:the\s+city\s+of\s+|place\s+)/i, '')
      .trim();
  }

  const bnMatch = withoutWake.match(
    /^(?:ম্যাপে\s*)?(.+?)\s*(?:খুঁজে\s*দাও|খুঁজো|দেখাও|লোকেট\s*করো|সার্চ\s*করো|ম্যাপে\s*দেখাও|dikhao|khujo|kholo)$/i
  );
  if (bnMatch?.[1]) {
    return bnMatch[1].replace(/^ম্যাপে\s*/i, '').trim();
  }

  return '';
}

/**
 * Deterministic bilingual (English + Bengali + Banglish) voice command parser.
 * Evaluates explicit action commands without needing a round-trip LLM call,
 * while also honoring confirmation gating on destructive actions.
 */
export function parseVoiceCommand(
  rawTranscript: string,
  hasPendingConfirmation = false
): ParsedVoiceCommand | null {
  const cleaned = rawTranscript
    .trim()
    .replace(/[.,!?;:।|"'`]+/g, ' ')
    .replace(/\s+/g, ' ');
  if (!cleaned) return null;

  const lower = cleaned.toLowerCase();
  const language = detectCmdLang(cleaned);

  // 1. Emergency stop (highest priority)
  if (
    /\b(emergency stop|stop everything|abort everything|halt all)\b/i.test(lower) ||
    /(জরুরি থামাও|সব বন্ধ করো|সবকিছু থামাও|ইমার্জেন্সি স্টপ)/.test(cleaned)
  ) {
    return {
      intent: 'emergency_stop',
      label: 'Emergency Stop',
      language,
      requiresConfirmation: false,
    };
  }

  // 2. Confirmation / Cancellation when a pending confirmation dialog is waiting
  if (hasPendingConfirmation) {
    if (
      /\b(confirm|yes|yes please|proceed|approve|do it|go ahead|ok close|confirm close)\b/i.test(
        lower
      ) ||
      /(হ্যাঁ|কনফার্ম|ঠিক আছে|অবশ্যই|বন্ধ করে দাও|চালিয়ে যাও)/.test(cleaned)
    ) {
      return {
        intent: 'confirm_action',
        label: 'Confirm Action',
        language,
        requiresConfirmation: false,
      };
    }

    if (
      /\b(cancel|no|never mind|abort|don't|do not|stop that)\b/i.test(lower) ||
      /(না|বাতিল|থাক|দরকার নেই|ক্যানসেল)/.test(cleaned)
    ) {
      return {
        intent: 'cancel_action',
        label: 'Cancel Action',
        language,
        requiresConfirmation: false,
      };
    }
  }

  // 3. Close Current Tab (Sensitive / Destructive -> Always requires confirmation!)
  if (
    /\b(close (the )?(current |this |active )?tab|close tab)\b/i.test(lower) ||
    /(কারেন্ট ট্যাব বন্ধ|এই ট্যাব বন্ধ|ট্যাব(টা)? বন্ধ|ট্যাব ক্লোজ)/.test(cleaned)
  ) {
    return {
      intent: 'close_current_tab',
      label: 'Close Current Tab',
      language,
      requiresConfirmation: true,
    };
  }

  // 4. Stop Speaking
  if (
    /\b(stop speaking|stop talking|be quiet|silence myra|stop voice|quiet myra|shut up)\b/i.test(
      lower
    ) ||
    /(কথা বলা থামাও|কথা থামাও|বলা বন্ধ করো|চুপ করো|মাইরা থামো|শান্ত হও)/.test(
      cleaned
    ) ||
    /\b(kotha (bola )?thamao|chup koro|myra thamo)\b/i.test(lower)
  ) {
    return {
      intent: 'stop_speaking',
      label: 'Stop Speaking',
      language,
      requiresConfirmation: false,
    };
  }

  // 5. Google Maps Bilingual Voice Commands
  if (
    /\b(reset|center|recenter)\s+(the\s+)?(google\s+)?maps?\b/i.test(lower) ||
    /(ম্যাপ রিসেট|গুগল ম্যাপ রিসেট|ম্যাপ রি-?সেট)/.test(cleaned) ||
    /\bmap\s+reset(\s+koro|karo)?\b/i.test(lower)
  ) {
    return {
      intent: 'map_reset',
      label: 'Reset Map',
      language,
      requiresConfirmation: false,
    };
  }

  if (
    /\b(show|find|get|go to)\s+(my\s+)?(current\s+|live\s+|gps\s+)?location\b/i.test(
      lower
    ) ||
    /\b(my current location|where am i)\b/i.test(lower) ||
    /(আমার লোকেশন|বর্তমান লোকেশন|আমি কোথায়|নিজের লোকেশন|আমার অবস্থান)/.test(
      cleaned
    ) ||
    /\b(amar location|current location dekhao)\b/i.test(lower)
  ) {
    return {
      intent: 'map_current_location',
      label: 'Current Location',
      language,
      requiresConfirmation: false,
    };
  }

  if (
    /\b(show|switch to|turn on|enable|open)\s+(the\s+)?satellite(\s+view|\s+map|\s+mode)?\b/i.test(
      lower
    ) ||
    /^((hey|hi)\s+)?(myra\s+)?satellite(\s+view|\s+map)?$/i.test(lower) ||
    /(স্যাটেলাইট ভিউ|স্যাটেলাইট ম্যাপ)/.test(cleaned) ||
    /\bsatellite\s+(view\s+)?(dekhao|chalu|koro)\b/i.test(lower)
  ) {
    return {
      intent: 'map_satellite_view',
      label: 'Satellite View',
      language,
      requiresConfirmation: false,
    };
  }

  if (
    /\b(show|switch to|open)\s+(the\s+)?(normal|standard|road|roadmap|street)\s+(map|view)\b/i.test(
      lower
    ) ||
    /\broadmap(\s+view)?\b/i.test(lower) ||
    /(নরমাল ম্যাপ|সাধারণ ম্যাপ|রোড ম্যাপ|রোডম্যাপ ভিউ)/.test(cleaned) ||
    /\b(normal|roadmap)\s+map\s+(dekhao|koro)\b/i.test(lower)
  ) {
    return {
      intent: 'map_normal_view',
      label: 'Roadmap View',
      language,
      requiresConfirmation: false,
    };
  }

  if (
    /\bzoom\s+in(\s+(on\s+)?(the\s+)?map)?\b/i.test(lower) ||
    /(ম্যাপ জুম ইন|জুম ইন করো|জুম ইন|ম্যাপ বড় করো)/.test(cleaned) ||
    /\b(map\s+)?zoom\s+in(\s+(koro|karo))?\b/i.test(lower)
  ) {
    return {
      intent: 'map_zoom_in',
      label: 'Zoom In Map',
      language,
      requiresConfirmation: false,
    };
  }

  if (
    /\bzoom\s+out(\s+(on\s+)?(the\s+)?map)?\b/i.test(lower) ||
    /(ম্যাপ জুম আউট|জুম আউট করো|জুম আউট|ম্যাপ ছোট করো)/.test(cleaned) ||
    /\b(map\s+)?zoom\s+out(\s+(koro|karo))?\b/i.test(lower)
  ) {
    return {
      intent: 'map_zoom_out',
      label: 'Zoom Out Map',
      language,
      requiresConfirmation: false,
    };
  }

  if (
    /\b(rotate|turn|spin)\s+(the\s+)?(google\s+)?map\b/i.test(lower) ||
    /(ম্যাপ ঘোরাও|ম্যাপটা ঘোরাও|ম্যাপ রোটেট|ম্যাপ ঘুরিয়ে দাও)/.test(cleaned) ||
    /\bmap\s+(ghorao|rotate\s*(koro|karo)?)\b/i.test(lower)
  ) {
    return {
      intent: 'map_rotate',
      label: 'Rotate Map',
      language,
      requiresConfirmation: false,
    };
  }

  if (
    /\b(find|search|show)\s+(me\s+)?(the\s+)?(nearby|near me|closest)\s+(places?|restaurants?|cafes?|hospitals?|parks?|atms?|shops?|hotels?)\b/i.test(
      lower
    ) ||
    /\bnearby\s+(places?|restaurants?|cafes?|hospitals?|parks?|atms?)\b/i.test(lower) ||
    /(কাছাকাছি জায়গা|আশেপাশের জায়গা|কাছাকাছি কী আছে|আশেপাশে কী আছে|কাছের রেস্তোরাঁ)/.test(
      cleaned
    ) ||
    /\b(kachakachi|ashepasher)\s+(jayga|places)\b/i.test(lower)
  ) {
    const typeHintMatch = lower.match(
      /\b(restaurants?|cafes?|hospitals?|parks?|atms?|hotels?|pharmacies?)\b/i
    );
    return {
      intent: 'map_find_nearby',
      label: 'Find Nearby Places',
      language,
      requiresConfirmation: false,
      query: typeHintMatch?.[1] ?? undefined,
    };
  }

  if (
    /\b(open|launch|show|start)\s+(the\s+)?google\s*maps?\b/i.test(lower) ||
    /^(hey\s+|hi\s+)?(myra\s+)?(open\s+)?(the\s+)?map$/i.test(lower) ||
    /(গুগল ম্যাপ খোলো|গুগল ম্যাপ দেখাও|ম্যাপ খোলো|ম্যাপ ওপেন করো)/.test(
      cleaned
    ) ||
    /\b(google\s*)?map\s+(kholo|open\s*(koro|karo)?)\b/i.test(lower)
  ) {
    return {
      intent: 'open_google_maps',
      label: 'Open Google Maps',
      language,
      requiresConfirmation: false,
    };
  }

  // Explicit place search ("MYRA, find Kolkata", "search Delhi on map", "ম্যাপে কলকাতা দেখাও")
  if (
    /^(?:(?:hey|hi|hello)\s+)?(?:myra\s+)?(?:find|locate)\s+(?!out\b|my\s+phone\b|the\s+time\b|nearby\b)[a-z0-9\u0980-\u09FF][a-z0-9\s,\u0980-\u09FF]{1,50}$/i.test(
      cleaned
    ) ||
    /\b(?:search|find|show|locate)\s+.+\s+(?:on|in)\s+(?:google\s+)?maps?\b/i.test(
      lower
    ) ||
    /(?:ম্যাপে\s+.+?(?:দেখাও|খুঁজে দাও)|.+?\s+খুঁজে দাও)/.test(cleaned)
  ) {
    const query = extractMapPlaceQuery(cleaned);
    if (query && !/\b(youtube|3d|vscode|vs code|whatsapp|memory|memories)\b/i.test(query)) {
      return {
        intent: 'map_find_place',
        label: `Find: ${query}`,
        language,
        requiresConfirmation: false,
        query,
      };
    }
  }

  // 6. Open YouTube
  if (
    /\b(open|launch|start|go to)\s+(the\s+)?youtube\b/i.test(lower) ||
    /\byoutube\s+(খোলো|ওপেন করো|চালাও|kholo|open)\b/i.test(cleaned) ||
    /(ইউটিউব খোলো|ইউটিউব ওপেন করো|ইউটিউব দেখাও|ইউটিউব চালু করো)/.test(cleaned)
  ) {
    return {
      intent: 'open_youtube',
      label: 'Open YouTube',
      language,
      requiresConfirmation: false,
    };
  }

  // 7. Volume Up / Down
  if (
    /\b(increase|raise|turn up|boost|louder|up)\s+(the\s+)?(volume|sound|audio)\b/i.test(
      lower
    ) ||
    /\b(volume|sound)\s+(up|higher|increase)\b/i.test(lower) ||
    /(ভলিউম বাড়াও|আওয়াজ বাড়াও|সাউন্ড বাড়াও|ভলিউম বেশি করো)/.test(cleaned) ||
    /\b(volume barao|sound barao|awaz barao)\b/i.test(lower)
  ) {
    return {
      intent: 'volume_up',
      label: 'Increase Volume',
      language,
      requiresConfirmation: false,
    };
  }

  if (
    /\b(decrease|lower|turn down|reduce|quieter|down)\s+(the\s+)?(volume|sound|audio)\b/i.test(
      lower
    ) ||
    /\b(volume|sound)\s+(down|lower|decrease)\b/i.test(lower) ||
    /(ভলিউম কমাও|আওয়াজ কমাও|সাউন্ড কমাও|ভলিউম কম করো)/.test(cleaned) ||
    /\b(volume komao|sound komao|awaz komao)\b/i.test(lower)
  ) {
    return {
      intent: 'volume_down',
      label: 'Decrease Volume',
      language,
      requiresConfirmation: false,
    };
  }

  // 8. Pause / Resume Media
  if (
    /^(hey\s+|hi\s+)?(myra\s+)?(please\s+)?pause(\s+(media|video|music|playback|youtube))?$/i.test(
      lower
    ) ||
    /\bpause\s+(the\s+)?(media|video|music|playback|youtube)\b/i.test(lower) ||
    /(পজ করো|ভিডিও পজ|ভিডিও থামাও|গান থামাও|বিরতি দাও|মিডিয়া থামাও)/.test(
      cleaned
    ) ||
    /\b(pause koro|video thamao)\b/i.test(lower)
  ) {
    return {
      intent: 'media_pause',
      label: 'Pause Media',
      language,
      requiresConfirmation: false,
    };
  }

  if (
    /^(hey\s+|hi\s+)?(myra\s+)?(please\s+)?resume(\s+(media|video|music|playback|youtube))?$/i.test(
      lower
    ) ||
    /\b(resume|unpause|continue)\s+(the\s+)?(media|video|music|playback|youtube)\b/i.test(
      lower
    ) ||
    /(রিজিউম করো|আবার চালাও|প্লে করো|ভিডিও চালাও|মিডিয়া চালাও)/.test(cleaned) ||
    /\b(resume koro|abar chalao|play koro)\b/i.test(lower)
  ) {
    return {
      intent: 'media_resume',
      label: 'Resume Media',
      language,
      requiresConfirmation: false,
    };
  }

  // 9. Tell Me the Time
  if (
    /\b(tell me (the )?time|what time is it|what('s| is) the (current )?time|current time)\b/i.test(
      lower
    ) ||
    /(সময় কত|কয়টা বাজে|এখন কটা বাজে|সময় বলো|কটা বাজে|টাইম বলো)/.test(cleaned) ||
    /\b(somoy koto|koyta baje|time bolo|somoy bolo)\b/i.test(lower)
  ) {
    return {
      intent: 'tell_time',
      label: 'Tell Current Time',
      language,
      requiresConfirmation: false,
    };
  }

  // 10. Open 3D Animation Stage / Back to MYRA Avatar
  if (
    /\b(open|start|show|switch to)\s+(the\s+)?3d\s+(animation|studio|stage|mode|model)\b/i.test(
      lower
    ) ||
    /\b3d\s+(animation|studio|stage|mode|model)\s+(kholo|chalu\s*karo|dikhao|open|start)\b/i.test(
      lower
    ) ||
    /(3d\s*এনিমেশন|থ্রিডি মোড|3d মোড)/.test(cleaned)
  ) {
    return {
      intent: 'open_3d_studio',
      label: 'Open 3D Stage',
      language,
      requiresConfirmation: false,
    };
  }

  if (
    /\b(back to myra|show myra avatar|exit 3d)\b/i.test(lower) ||
    /\b(avatar(\s+stage)?\s*(pe|par)?\s*wapas|wapas\s+avatar|3d\s+band\s+karo)\b/i.test(
      lower
    ) ||
    /(মাইরাতে ফিরে যাও|থ্রিডি বন্ধ করো)/.test(cleaned)
  ) {
    return {
      intent: 'open_avatar_stage',
      label: 'Show MYRA Avatar',
      language,
      requiresConfirmation: false,
    };
  }

  // 11. Open VS Code Web Designer Studio
  if (
    /\b(open|launch|show)\s+(the\s+)?(vs\s*code|vscode|app\s*designer|web\s*studio)\b/i.test(
      lower
    ) ||
    /\b(vs\s*code|vscode|app\s*designer|web\s*studio)\s+.*(kholo|open|banao|design|chalu)\b/i.test(
      lower
    ) ||
    /(ভিএস কোড খোলো|অ্যাপ ডিজাইনার খোলো)/.test(cleaned)
  ) {
    return {
      intent: 'open_vscode_studio',
      label: 'Open VS Code Studio',
      language,
      requiresConfirmation: false,
    };
  }

  // 12. Wake Up / Activate MYRA
  if (
    /\b((hey|hi|hello)\s+)?myra[\s,]+wake\s*up\b/i.test(lower) ||
    /\bwake\s*up\s+myra\b/i.test(lower) ||
    /^(hey\s+myra|activate\s+myra|myra\s+activate)$/i.test(lower) ||
    /(মাইরা জাগো|মাইরা ওঠো|হ্যালো মাইরা|এই মাইরা|মাইরা চালু হও)/.test(cleaned) ||
    /\b(myra jago|hey myra otho)\b/i.test(lower)
  ) {
    return {
      intent: 'wake_up',
      label: 'Wake Up MYRA',
      language,
      requiresConfirmation: false,
    };
  }

  return null;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionInstanceLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives?: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function resolveSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export class VoiceRecognitionController {
  private recognition: SpeechRecognitionInstanceLike | null = null;
  private shouldRun = false;
  private paused = false;
  private lang: string = 'en-IN';
  private restartTimeoutId: number | null = null;
  private lastTranscript = '';
  private lastTranscriptAt = 0;
  private consumedResultIndices = new Set<number>();

  private onStatusCallback:
    | ((status: VoiceRecognitionStatus, error?: string | null) => void)
    | null = null;
  private onTranscriptCallback: ((transcript: string) => void) | null = null;
  private onInterimTranscriptCallback: ((transcript: string) => boolean) | null = null;

  setCallbacks(
    onStatus: (status: VoiceRecognitionStatus, error?: string | null) => void,
    onTranscript: (transcript: string) => void,
    onInterimTranscript?: (transcript: string) => boolean
  ): void {
    this.onStatusCallback = onStatus;
    this.onTranscriptCallback = onTranscript;
    this.onInterimTranscriptCallback = onInterimTranscript ?? null;
  }

  isSupported(): boolean {
    return resolveSpeechRecognitionCtor() !== null;
  }

  setPreferredLanguage(pref: PreferredLanguage): void {
    // Use en-IN for auto/en so English, Hinglish ("friday ko bulao"), and Indian names recognize fast & accurately
    const nextLang =
      pref === 'bn' ? 'bn-IN' : pref === 'hi' ? 'hi-IN' : 'en-IN';
    if (nextLang !== this.lang) {
      this.lang = nextLang;
      if (this.shouldRun && !this.paused) {
        this.restartImmediate();
      }
    }
  }

  start(): void {
    const Ctor = resolveSpeechRecognitionCtor();
    if (!Ctor) {
      this.shouldRun = false;
      this.onStatusCallback?.(
        'unsupported',
        'Browser SpeechRecognition is not supported here. Use Live Mic for voice commands.'
      );
      return;
    }

    this.shouldRun = true;
    if (this.paused) {
      this.onStatusCallback?.('paused', null);
      return;
    }
    this.startInstance();
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!this.shouldRun) return;

    if (paused) {
      this.clearRestartTimer();
      this.teardownInstance();
      this.onStatusCallback?.('paused', null);
    } else {
      this.startInstance();
    }
  }

  stop(): void {
    this.shouldRun = false;
    this.clearRestartTimer();
    this.teardownInstance();
    this.onStatusCallback?.('off', null);
  }

  private clearRestartTimer(): void {
    if (this.restartTimeoutId !== null) {
      window.clearTimeout(this.restartTimeoutId);
      this.restartTimeoutId = null;
    }
  }

  private restartImmediate(): void {
    this.clearRestartTimer();
    this.teardownInstance();
    if (this.shouldRun && !this.paused) {
      this.restartTimeoutId = window.setTimeout(() => {
        this.restartTimeoutId = null;
        if (this.shouldRun && !this.paused) {
          this.startInstance();
        }
      }, 60);
    }
  }

  private teardownInstance(): void {
    const rec = this.recognition;
    this.consumedResultIndices.clear();
    if (!rec) return;
    this.recognition = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    rec.onstart = null;
    try {
      rec.stop();
    } catch {
      // Ignore stop error if not started
    }
  }

  private startInstance(): void {
    if (this.recognition || !this.shouldRun || this.paused) return;
    const Ctor = resolveSpeechRecognitionCtor();
    if (!Ctor) return;

    try {
      const rec = new Ctor();
      rec.continuous = true;
      // Enable interimResults so wake/call-agent commands ("friday ko bulao") trigger instantly without waiting for silence timeout
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      rec.lang = this.lang;
      this.consumedResultIndices.clear();

      rec.onstart = () => {
        if (this.recognition !== rec) return;
        this.onStatusCallback?.('listening', null);
      };

      rec.onresult = (ev) => {
        if (this.recognition !== rec) return;
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          if (!res) continue;

          // If this utterance slot already triggered an instant interim switch, ignore trailing updates & final text
          if (this.consumedResultIndices.has(i)) {
            continue;
          }

          if (!res.isFinal) {
            if (!this.onInterimTranscriptCallback) continue;
            // Check top alternatives so phonetic spellings match immediately
            const altCount = Math.min(res.length || 1, 3);
            for (let a = 0; a < altCount; a++) {
              const interimText = res[a]?.transcript?.trim() ?? '';
              if (!interimText) continue;
              if (this.onInterimTranscriptCallback(interimText)) {
                this.consumedResultIndices.add(i);
                break;
              }
            }
            continue;
          }

          const altCount = Math.min(res.length || 1, 3);
          const primaryTranscript = res[0]?.transcript?.trim() ?? '';
          if (!primaryTranscript) continue;

          const now = Date.now();
          if (
            primaryTranscript === this.lastTranscript &&
            now - this.lastTranscriptAt < 900
          ) {
            continue;
          }
          this.lastTranscript = primaryTranscript;
          this.lastTranscriptAt = now;

          // If alternative transcript matches an agent call command better, prefer it
          let chosenTranscript = primaryTranscript;
          if (this.onInterimTranscriptCallback && altCount > 1) {
            for (let a = 1; a < altCount; a++) {
              const altText = res[a]?.transcript?.trim() ?? '';
              if (altText && this.onInterimTranscriptCallback(altText)) {
                this.consumedResultIndices.add(i);
                chosenTranscript = '';
                break;
              }
            }
          }
          if (chosenTranscript) {
            this.onTranscriptCallback?.(chosenTranscript);
          }
        }
      };

      rec.onerror = (ev) => {
        if (this.recognition !== rec) return;
        const code = ev.error ?? 'unknown';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          this.shouldRun = false;
          this.teardownInstance();
          this.onStatusCallback?.(
            'error',
            'Microphone permission was denied for voice commands. Allow microphone access and re-enable Voice Control.'
          );
          return;
        }
        if (code === 'audio-capture') {
          this.onStatusCallback?.(
            'error',
            'No microphone device was detected for voice commands.'
          );
          return;
        }
        // Transient errors ('no-speech', 'aborted', 'network') restart cleanly in onend
      };

      rec.onend = () => {
        if (this.recognition !== rec) return;
        this.recognition = null;
        this.consumedResultIndices.clear();
        if (!this.shouldRun) {
          this.onStatusCallback?.('off', null);
          return;
        }
        if (this.paused) {
          this.onStatusCallback?.('paused', null);
          return;
        }
        this.clearRestartTimer();
        this.restartTimeoutId = window.setTimeout(() => {
          this.restartTimeoutId = null;
          if (this.shouldRun && !this.paused) {
            this.startInstance();
          }
        }, 90);
      };

      this.recognition = rec;
      rec.start();
    } catch (err) {
      this.recognition = null;
      this.onStatusCallback?.(
        'error',
        err instanceof Error
          ? err.message
          : 'Unable to start browser voice command listener.'
      );
    }
  }
}
