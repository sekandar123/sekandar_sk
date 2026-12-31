import type {
  CharacterAlignment,
  DetectedLanguage,
  VisemeId,
} from '../types/assistant';

export interface VisemeTargets {
  id: VisemeId;
  jawOpen: number;
  mouthWide: number;
  mouthRound: number;
  lipClose: number;
  labiodental: number;
  tongueTip: number;
  lipPucker: number;
  cheekRaise: number;
  pause: boolean;
  durationWeight: number;
}

export interface TimelineSegment {
  startNorm: number;
  endNorm: number;
  weight: number;
  viseme: VisemeTargets;
}

export interface AcousticBandFrame {
  energy: number;
  jawOpen: number;
  mouthWide: number;
  mouthRound: number;
  lipClose: number;
  f1Low?: number;
  f1f2Mid?: number;
  f2High?: number;
  fricativeHigh?: number;
  zcr?: number;
}

export interface AlignedVisemeSegment {
  startSec: number;
  endSec: number;
  viseme: VisemeTargets;
}

export interface LipSyncSampleInput {
  isLiveAudioSpeaking: boolean;
  isBrowserTtsSpeaking: boolean;
  isPaused: boolean;
  isMuted: boolean;
  bands: AcousticBandFrame;
  wavProgress: number | null;
  activeWavText: string;
  activeWavTimeSec?: number | null;
  activeAlignment?: CharacterAlignment | null;
  streamingText: string;
  browserTtsText: string;
  browserTtsCharIndex: number;
  browserTtsHasBoundaryEvents: boolean;
  browserTtsElapsedMs: number;
  browserTtsEstDurationMs: number;
  browserTtsLastBoundaryElapsedMs: number;
  browserTtsRate: number;
  preferredLanguage?: DetectedLanguage;
  emotion?: string;
}

export interface LipSyncSampleResult {
  isSpeaking: boolean;
  outputEnergy: number;
  jawOpen: number;
  mouthWide: number;
  mouthRound: number;
  lipClose: number;
  labiodental: number;
  tongueTip: number;
  lipPucker: number;
  cheekRaise: number;
  viseme: VisemeId;
  detectedLanguage: DetectedLanguage;
}

const VISEME_PRESETS: Record<VisemeId, VisemeTargets> = {
  REST: {
    id: 'REST',
    jawOpen: 0,
    mouthWide: 0,
    mouthRound: 0,
    lipClose: 0.14,
    labiodental: 0,
    tongueTip: 0,
    lipPucker: 0,
    cheekRaise: 0,
    pause: true,
    durationWeight: 1.45,
  },
  A: {
    id: 'A',
    jawOpen: 0.9,
    mouthWide: 0.2,
    mouthRound: 0.12,
    lipClose: 0,
    labiodental: 0,
    tongueTip: 0.12,
    lipPucker: 0.04,
    cheekRaise: 0.06,
    pause: false,
    durationWeight: 1.65,
  },
  E: {
    id: 'E',
    jawOpen: 0.44,
    mouthWide: 0.62,
    mouthRound: 0.06,
    lipClose: 0,
    labiodental: 0,
    tongueTip: 0.1,
    lipPucker: 0,
    cheekRaise: 0.16,
    pause: false,
    durationWeight: 1.38,
  },
  I: {
    id: 'I',
    jawOpen: 0.26,
    mouthWide: 0.9,
    mouthRound: 0.02,
    lipClose: 0,
    labiodental: 0,
    tongueTip: 0.06,
    lipPucker: 0,
    cheekRaise: 0.42,
    pause: false,
    durationWeight: 1.32,
  },
  O: {
    id: 'O',
    jawOpen: 0.62,
    mouthWide: 0.06,
    mouthRound: 0.9,
    lipClose: 0,
    labiodental: 0,
    tongueTip: 0,
    lipPucker: 0.78,
    cheekRaise: 0,
    pause: false,
    durationWeight: 1.5,
  },
  U: {
    id: 'U',
    jawOpen: 0.28,
    mouthWide: 0.02,
    mouthRound: 0.96,
    lipClose: 0.08,
    labiodental: 0,
    tongueTip: 0,
    lipPucker: 0.96,
    cheekRaise: 0,
    pause: false,
    durationWeight: 1.4,
  },
  M: {
    id: 'M',
    jawOpen: 0.01,
    mouthWide: 0.05,
    mouthRound: 0.04,
    lipClose: 0.98,
    labiodental: 0,
    tongueTip: 0,
    lipPucker: 0.08,
    cheekRaise: 0,
    pause: false,
    durationWeight: 0.95,
  },
  B: {
    id: 'B',
    jawOpen: 0.01,
    mouthWide: 0.04,
    mouthRound: 0.04,
    lipClose: 0.96,
    labiodental: 0,
    tongueTip: 0,
    lipPucker: 0.06,
    cheekRaise: 0,
    pause: false,
    durationWeight: 0.85,
  },
  P: {
    id: 'P',
    jawOpen: 0.01,
    mouthWide: 0.04,
    mouthRound: 0.06,
    lipClose: 1.0,
    labiodental: 0,
    tongueTip: 0,
    lipPucker: 0.1,
    cheekRaise: 0,
    pause: false,
    durationWeight: 0.85,
  },
  F: {
    id: 'F',
    jawOpen: 0.16,
    mouthWide: 0.28,
    mouthRound: 0.04,
    lipClose: 0.28,
    labiodental: 0.96,
    tongueTip: 0,
    lipPucker: 0.06,
    cheekRaise: 0,
    pause: false,
    durationWeight: 0.92,
  },
  V: {
    id: 'V',
    jawOpen: 0.18,
    mouthWide: 0.3,
    mouthRound: 0.04,
    lipClose: 0.24,
    labiodental: 0.92,
    tongueTip: 0,
    lipPucker: 0.05,
    cheekRaise: 0,
    pause: false,
    durationWeight: 0.92,
  },
  L: {
    id: 'L',
    jawOpen: 0.34,
    mouthWide: 0.32,
    mouthRound: 0.06,
    lipClose: 0.02,
    labiodental: 0,
    tongueTip: 0.82,
    lipPucker: 0,
    cheekRaise: 0.05,
    pause: false,
    durationWeight: 0.82,
  },
  TH: {
    id: 'TH',
    jawOpen: 0.26,
    mouthWide: 0.4,
    mouthRound: 0.05,
    lipClose: 0.04,
    labiodental: 0.18,
    tongueTip: 0.88,
    lipPucker: 0,
    cheekRaise: 0.04,
    pause: false,
    durationWeight: 0.86,
  },
  SH: {
    id: 'SH',
    jawOpen: 0.2,
    mouthWide: 0.56,
    mouthRound: 0.28,
    lipClose: 0.06,
    labiodental: 0.06,
    tongueTip: 0.22,
    lipPucker: 0.32,
    cheekRaise: 0.08,
    pause: false,
    durationWeight: 0.88,
  },
};

const REST_POSE = VISEME_PRESETS.REST;

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function makePose(id: VisemeId, durationWeightOverride?: number): VisemeTargets {
  const base = VISEME_PRESETS[id];
  if (durationWeightOverride === undefined) return base;
  return { ...base, durationWeight: durationWeightOverride };
}

const BANGLISH_HINTS =
  /\b(ami|tumi|apni|amar|tomar|apnar|kemon|acho|achen|achi|bhalo|valo|korbo|koro|kori|hobe|hocche|bolbo|bolo|shono|asche|achhe|jabo|khub|sundor|ekhon|ektu|kotha|bos|bangla|dada|didi|mone|bhai|tui)\b/i;
const HINGLISH_HINTS =
  /\b(namaste|kaise|kaisi|bahut|accha|achha|theek|thik|mera|meri|tera|tum|aap|hoon|hun|hain|hai|kya|kyun|karo|karna|raha|rahi|baat|suno|samjha|batao|yaar|dost|pyaar|shukriya|bura|khush|abhi|yahan|wahan)\b/i;

export function detectUtteranceLanguage(
  text: string,
  fallback: DetectedLanguage = 'English'
): DetectedLanguage {
  if (!text) return fallback;
  let bnCount = 0;
  let hiCount = 0;
  let latinCount = 0;

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x0980 && code <= 0x09ff) {
      bnCount++;
    } else if (code >= 0x0900 && code <= 0x097f) {
      hiCount++;
    } else if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
      latinCount++;
    }
  }

  if (bnCount > 0 && bnCount >= hiCount) return 'Bengali';
  if (hiCount > 0) return 'Hindi';
  if (latinCount > 0) {
    if (BANGLISH_HINTS.test(text)) return 'Bengali';
    if (HINGLISH_HINTS.test(text)) return 'Hindi';
  }
  return fallback === 'Bengali' || fallback === 'Hindi' || fallback === 'English'
    ? fallback
    : 'English';
}

function isPauseChar(ch: string): boolean {
  return (
    ch === ',' ||
    ch === ';' ||
    ch === ':' ||
    ch === '.' ||
    ch === '!' ||
    ch === '?' ||
    ch === '।' ||
    ch === '॥' ||
    ch === '—' ||
    ch === '–' ||
    ch === '…' ||
    ch === '\n'
  );
}

function pauseWeight(ch: string): number {
  if (ch === '.' || ch === '!' || ch === '?' || ch === '।' || ch === '॥' || ch === '…' || ch === '\n') {
    return 2.6;
  }
  if (ch === ';' || ch === ':' || ch === '—' || ch === '–') {
    return 1.9;
  }
  if (ch === ',') {
    return 1.45;
  }
  return 0.55;
}

// ---------- 1. BENGALI (বাংলা) PHONEME-TO-VISEME COMPILER ----------
const BN_VOWEL_SIGN_MAP: Record<string, VisemeId[]> = {
  'া': ['A'],
  'ি': ['I'],
  'ী': ['I'],
  'ু': ['U'],
  'ূ': ['U'],
  'ৃ': ['L', 'I'],
  'ে': ['E'],
  'ৈ': ['O', 'I'],
  'ো': ['O'],
  'ৌ': ['O', 'U'],
};

const BN_INDEP_VOWEL_MAP: Record<string, VisemeId[]> = {
  'অ': ['O'],
  'আ': ['A'],
  'ই': ['I'],
  'ঈ': ['I'],
  'উ': ['U'],
  'ঊ': ['U'],
  'ঋ': ['L', 'I'],
  'এ': ['E'],
  'ঐ': ['O', 'I'],
  'ও': ['O'],
  'ঔ': ['O', 'U'],
};

function mapBengaliConsonant(ch: string): VisemeId {
  switch (ch) {
    case 'প':
      return 'P';
    case 'ব':
    case 'ভ':
      return 'B';
    case 'ম':
      return 'M';
    case 'ফ':
      // Spoken standard Bengali realizes ফ frequently as labiodental/bilabial fricative /f/
      return 'F';
    case 'ত':
    case 'থ':
    case 'দ':
    case 'ধ':
      return 'TH';
    case 'ন':
    case 'ট':
    case 'ঠ':
    case 'ড':
    case 'ঢ':
    case 'ণ':
    case 'ল':
    case 'র':
    case 'ড়':
    case 'ঢ়':
      return 'L';
    case 'শ':
    case 'ষ':
    case 'স':
    case 'চ':
    case 'ছ':
    case 'জ':
    case 'ঝ':
      return 'SH';
    case 'হ':
    case 'য়':
    case 'য':
      return 'E';
    case 'ক':
    case 'খ':
    case 'গ':
    case 'ঘ':
    case 'ঙ':
      return 'A';
    case 'ঞ':
      return 'I';
    case 'ৎ':
      return 'TH';
    default:
      return 'E';
  }
}

function isBengaliConsonant(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 0x0995 && code <= 0x09b9) || ch === 'ড়' || ch === 'ঢ়' || ch === 'য়' || ch === 'ৎ';
}

function compileBengaliWord(word: string, out: VisemeTargets[]): void {
  const len = word.length;
  for (let i = 0; i < len; i++) {
    const ch = word[i];
    const next = word[i + 1] ?? '';

    if (BN_INDEP_VOWEL_MAP[ch]) {
      const seq = BN_INDEP_VOWEL_MAP[ch];
      for (const v of seq) out.push(makePose(v));
      continue;
    }

    if (BN_VOWEL_SIGN_MAP[ch]) {
      const seq = BN_VOWEL_SIGN_MAP[ch];
      for (const v of seq) out.push(makePose(v));
      continue;
    }

    if (ch === '্') {
      // Hasanta suppresses inherent vowel of previous consonant
      continue;
    }

    if (ch === 'ং') {
      out.push(makePose('E', 0.72));
      continue;
    }
    if (ch === 'ঃ') {
      out.push(makePose('A', 0.72));
      continue;
    }
    if (ch === 'ঁ') {
      // Chandrabindu nasalizes current vowel softly without breaking flow
      continue;
    }

    if (isBengaliConsonant(ch)) {
      const cViseme = mapBengaliConsonant(ch);
      out.push(makePose(cViseme, cViseme === 'M' || cViseme === 'B' || cViseme === 'P' ? 0.92 : 0.78));

      // Handle following vowel sign or conjunct hasanta
      if (next === '্') {
        i += 1;
        continue;
      }
      if (next && BN_VOWEL_SIGN_MAP[next]) {
        const seq = BN_VOWEL_SIGN_MAP[next];
        for (const v of seq) out.push(makePose(v));
        i += 1;
        continue;
      }

      // Inherent Bengali vowel (অ-কার): sounds warm rounded 'O' / open 'A' in mid-word;
      // suppressed naturally at end of most closed words (e.g., বস -> B O SH? wait 'বস' has O vowel!)
      const isFinal = i === len - 1 || (i === len - 2 && next === 'ঁ');
      if (!isFinal && ch !== 'ৎ') {
        // In Bengali, initial/medial inherent vowel often colors toward rounded 'O'
        out.push(makePose(i === 0 ? 'O' : 'A', 0.95));
      } else if (len === 1) {
        out.push(makePose('O', 0.9));
      }
    }
  }
}

// ---------- 2. HINDI (हिन्दी) DEVANAGARI PHONEME-TO-VISEME COMPILER ----------
const HI_VOWEL_SIGN_MAP: Record<string, VisemeId[]> = {
  'ा': ['A'],
  'ि': ['I'],
  'ी': ['I'],
  'ु': ['U'],
  'ू': ['U'],
  'ृ': ['L', 'I'],
  'े': ['E'],
  'ै': ['E', 'A'],
  'ो': ['O'],
  'ौ': ['O', 'U'],
  'ॉ': ['O'],
  'ॅ': ['E'],
};

const HI_INDEP_VOWEL_MAP: Record<string, VisemeId[]> = {
  'अ': ['A'],
  'आ': ['A'],
  'इ': ['I'],
  'ई': ['I'],
  'उ': ['U'],
  'ऊ': ['U'],
  'ऋ': ['L', 'I'],
  'ए': ['E'],
  'ऐ': ['E', 'A'],
  'ओ': ['O'],
  'औ': ['O', 'U'],
  'ऑ': ['O'],
};

function isHindiConsonant(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 0x0915 && code <= 0x0939) || (code >= 0x0958 && code <= 0x095f);
}

function mapHindiConsonant(ch: string, hasNukta: boolean): VisemeId {
  if (hasNukta) {
    if (ch === 'फ') return 'F';
    if (ch === 'ज') return 'SH';
    if (ch === 'क' || ch === 'ख' || ch === 'ग') return 'A';
  }
  switch (ch) {
    case 'प':
      return 'P';
    case 'ब':
    case 'भ':
      return 'B';
    case 'म':
      return 'M';
    case 'फ':
    case 'फ़':
      return 'F';
    case 'व':
      return 'V';
    case 'त':
    case 'थ':
    case 'द':
    case 'ध':
      return 'TH';
    case 'न':
    case 'ट':
    case 'ठ':
    case 'ड':
    case 'ढ':
    case 'ण':
    case 'ल':
    case 'र':
    case 'ड़':
    case 'ढ़':
      return 'L';
    case 'श':
    case 'ष':
    case 'स':
    case 'च':
    case 'छ':
    case 'ज':
    case 'झ':
    case 'ज़':
      return 'SH';
    case 'य':
    case 'ह':
      return 'E';
    case 'क':
    case 'ख':
    case 'ग':
    case 'घ':
    case 'ङ':
    case 'क़':
    case 'ख़':
    case 'ग़':
      return 'A';
    case 'ञ':
      return 'I';
    default:
      return 'E';
  }
}

function compileHindiWord(word: string, out: VisemeTargets[]): void {
  const len = word.length;
  for (let i = 0; i < len; i++) {
    const ch = word[i];
    if (ch === '़' || ch === '्' || ch === 'ँ') continue;

    if (HI_INDEP_VOWEL_MAP[ch]) {
      for (const v of HI_INDEP_VOWEL_MAP[ch]) out.push(makePose(v));
      continue;
    }

    if (HI_VOWEL_SIGN_MAP[ch]) {
      for (const v of HI_VOWEL_SIGN_MAP[ch]) out.push(makePose(v));
      continue;
    }

    if (ch === 'ं') {
      out.push(makePose('M', 0.45));
      continue;
    }
    if (ch === 'ः') {
      out.push(makePose('A', 0.65));
      continue;
    }

    if (isHindiConsonant(ch)) {
      const hasNukta = word[i + 1] === '़';
      if (hasNukta) i += 1;
      const next = word[i + 1] ?? '';

      const cViseme = mapHindiConsonant(ch, hasNukta);
      out.push(
        makePose(
          cViseme,
          cViseme === 'M' || cViseme === 'B' || cViseme === 'P' || cViseme === 'F' || cViseme === 'V'
            ? 0.94
            : 0.78
        )
      );

      if (next === '्') {
        i += 1;
        continue;
      }

      if (next && HI_VOWEL_SIGN_MAP[next]) {
        for (const v of HI_VOWEL_SIGN_MAP[next]) out.push(makePose(v));
        i += 1;
        continue;
      }

      // Smart Hindi inherent schwa handling:
      // - Drop word-final schwa on multi-letter words (e.g. बहुत, आप, आज, नमस्ते)
      // - Keep medial schwa unless flanked by open CV patterns that typically delete it
      const isFinal = i === len - 1 || (i === len - 2 && (next === 'ं' || next === 'ँ'));
      if (!isFinal) {
        const afterNext = word[i + 2] ?? '';
        const dropMedialSchwa =
          len >= 4 &&
          i >= 1 &&
          isHindiConsonant(next) &&
          afterNext !== '' &&
          Boolean(HI_VOWEL_SIGN_MAP[afterNext]);
        if (!dropMedialSchwa) {
          out.push(makePose('A', 0.88));
        }
      } else if (len === 1) {
        out.push(makePose('A', 0.88));
      }
    }
  }
}

// ---------- 3. ENGLISH & ROMANIZED MULTILINGUAL G2P COMPILER ----------
function compileLatinWord(word: string, lang: DetectedLanguage, out: VisemeTargets[]): void {
  const lower = word.toLowerCase().replace(/[^a-z']/g, '');
  if (!lower) return;
  const len = lower.length;

  for (let i = 0; i < len; i++) {
    const ch = lower[i];
    const next = lower[i + 1] ?? '';
    const pair = ch + next;

    // Silent apostrophe
    if (ch === "'") continue;

    // Digraphs (prioritize over single chars)
    if (pair === 'ph') {
      out.push(makePose('F'));
      i += 1;
      continue;
    }
    if (pair === 'th') {
      out.push(makePose('TH'));
      i += 1;
      continue;
    }
    if (pair === 'sh' || pair === 'ch' || pair === 'zh') {
      out.push(makePose('SH'));
      i += 1;
      continue;
    }
    if (pair === 'wh' || pair === 'qu') {
      out.push(makePose('U', 0.95));
      i += 1;
      continue;
    }
    if (pair === 'bh') {
      out.push(makePose('B'));
      i += 1;
      continue;
    }
    if (pair === 'oo') {
      out.push(makePose('U', 1.55));
      i += 1;
      continue;
    }
    if (pair === 'ee' || pair === 'ea' || pair === 'ey' || pair === 'ie') {
      out.push(makePose('I', 1.48));
      i += 1;
      continue;
    }
    if (pair === 'oa' || pair === 'ow' || pair === 'oh') {
      out.push(makePose('O', 1.52));
      i += 1;
      continue;
    }
    if (pair === 'au' || pair === 'aw') {
      out.push(makePose('O', 1.48));
      i += 1;
      continue;
    }
    if (pair === 'ou') {
      out.push(makePose('O', 1.0));
      out.push(makePose('U', 0.9));
      i += 1;
      continue;
    }
    if (pair === 'oi' || pair === 'oy') {
      out.push(makePose('O', 0.95));
      out.push(makePose('I', 0.85));
      i += 1;
      continue;
    }
    if (pair === 'ai' || pair === 'ay') {
      out.push(makePose('E', 0.95));
      out.push(makePose('I', 0.85));
      i += 1;
      continue;
    }
    if (pair === 'aa' || pair === 'ah') {
      out.push(makePose('A', 1.7));
      i += 1;
      continue;
    }
    if (pair === 'gh' || pair === 'ng') {
      out.push(makePose('E', 0.65));
      i += 1;
      continue;
    }
    if (pair === 'ck') {
      out.push(makePose('E', 0.58));
      i += 1;
      continue;
    }

    // Silent trailing 'e' in English multi-letter words (e.g., "voice", "make", "smile", "like")
    if (
      lang === 'English' &&
      ch === 'e' &&
      i === len - 1 &&
      len >= 3 &&
      !/[aeiouy]/.test(lower[i - 1] ?? '')
    ) {
      continue;
    }

    // Skip duplicate identical consonant (e.g. "hello", "happy", "boss")
    if (i > 0 && ch === lower[i - 1] && !/[aeiou]/.test(ch)) {
      continue;
    }

    switch (ch) {
      case 'a':
        out.push(makePose(lang === 'Bengali' && i === 0 && len <= 4 ? 'A' : 'A'));
        break;
      case 'e':
        out.push(makePose('E'));
        break;
      case 'i':
      case 'y':
        out.push(makePose('I'));
        break;
      case 'o':
        out.push(makePose('O'));
        break;
      case 'u':
        out.push(makePose(lang === 'English' && i > 0 && lower[i - 1] === 'b' ? 'U' : 'U'));
        break;
      case 'w':
        out.push(makePose('U', 0.86));
        break;
      case 'm':
        out.push(makePose('M'));
        break;
      case 'b':
        out.push(makePose('B'));
        break;
      case 'p':
        out.push(makePose('P'));
        break;
      case 'f':
        out.push(makePose('F'));
        break;
      case 'v':
        out.push(makePose('V'));
        break;
      case 'l':
      case 't':
      case 'd':
      case 'n':
      case 'r':
        out.push(makePose('L'));
        break;
      case 's':
      case 'z':
      case 'j':
      case 'x':
        out.push(makePose('SH'));
        break;
      case 'c':
        out.push(makePose(next === 'e' || next === 'i' || next === 'y' ? 'SH' : 'E', 0.65));
        break;
      case 'k':
      case 'g':
      case 'q':
        out.push(makePose('A', 0.56));
        break;
      case 'h':
        out.push(makePose('A', 0.5));
        break;
      default:
        break;
    }
  }
}

export function compileVisemeSequence(
  text: string,
  languageHint: DetectedLanguage = 'English'
): { language: DetectedLanguage; sequence: VisemeTargets[] } {
  const clean = text.trim();
  if (!clean) {
    return { language: languageHint, sequence: [REST_POSE] };
  }

  const detected = detectUtteranceLanguage(clean, languageHint);
  const out: VisemeTargets[] = [];

  // Tokenize keeping words and punctuation pauses in exact speaking order
  const tokenRegex = /([\u0980-\u09FF]+|[\u0900-\u097F]+|[A-Za-z']+|[0-9]+|[,;:.!?।॥—–…\n])/g;
  let match: RegExpExecArray | null;
  let hadToken = false;

  while ((match = tokenRegex.exec(clean)) !== null) {
    const token = match[0];
    if (isPauseChar(token[0])) {
      if (out.length > 0 && !out[out.length - 1].pause) {
        out.push(makePose('REST', pauseWeight(token[0])));
      }
      continue;
    }

    if (hadToken && out.length > 0 && !out[out.length - 1].pause) {
      // Tiny inter-word co-articulation dip (keeps speech fluidly connected while distinct; only punctuation sets pause: true)
      out.push({
        ...REST_POSE,
        pause: false,
        lipClose: 0.14,
        jawOpen: 0.08,
        durationWeight: 0.26,
      });
    }

    const firstCode = token.charCodeAt(0);
    if (firstCode >= 0x0980 && firstCode <= 0x09ff) {
      compileBengaliWord(token, out);
    } else if (firstCode >= 0x0900 && firstCode <= 0x097f) {
      compileHindiWord(token, out);
    } else if (/^[0-9]+$/.test(token)) {
      // Spoken digits gently cycle neutral vowel syllables
      for (let d = 0; d < Math.min(token.length, 6); d++) {
        out.push(makePose(d % 2 === 0 ? 'O' : 'E', 1.1));
      }
    } else {
      compileLatinWord(token, detected, out);
    }

    hadToken = true;
  }

  if (out.length === 0) {
    return { language: detected, sequence: [REST_POSE] };
  }
  return { language: detected, sequence: out };
}

export function compileVisemeTimeline(
  text: string,
  languageHint: DetectedLanguage = 'English'
): { language: DetectedLanguage; segments: TimelineSegment[]; totalWeight: number } {
  const { language, sequence } = compileVisemeSequence(text, languageHint);
  let totalWeight = 0;
  for (let i = 0; i < sequence.length; i++) {
    totalWeight += sequence[i].durationWeight;
  }
  if (totalWeight <= 0) {
    return {
      language,
      segments: [{ startNorm: 0, endNorm: 1, weight: 1, viseme: REST_POSE }],
      totalWeight: 1,
    };
  }

  const segments: TimelineSegment[] = [];
  let accum = 0;
  for (let i = 0; i < sequence.length; i++) {
    const v = sequence[i];
    const startNorm = accum / totalWeight;
    accum += v.durationWeight;
    const endNorm = accum / totalWeight;
    segments.push({ startNorm, endNorm, weight: v.durationWeight, viseme: v });
  }
  return { language, segments, totalWeight };
}

export function sampleTimelineAtProgress(
  segments: TimelineSegment[],
  progress01: number
): VisemeTargets {
  if (segments.length === 0) return REST_POSE;
  const p = clamp01(progress01);

  let idx = 0;
  // Binary search for fast O(log N) sampling on long utterances
  let lo = 0;
  let hi = segments.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const seg = segments[mid];
    if (p < seg.startNorm) {
      hi = mid - 1;
    } else if (p > seg.endNorm) {
      lo = mid + 1;
    } else {
      idx = mid;
      break;
    }
  }
  if (lo >= segments.length) idx = segments.length - 1;

  const curr = segments[idx];
  const span = Math.max(0.0001, curr.endNorm - curr.startNorm);
  const localT = (p - curr.startNorm) / span;

  // Co-articulation: smoothly blend across segment edges without blunting M/B/P/F/V peaks
  let blendTarget = curr.viseme;
  let blendAmt = 0;

  if (localT < 0.28 && idx > 0) {
    blendTarget = segments[idx - 1].viseme;
    blendAmt = (1 - smoothstep(localT / 0.28)) * 0.45;
  } else if (localT > 0.72 && idx < segments.length - 1) {
    blendTarget = segments[idx + 1].viseme;
    blendAmt = smoothstep((localT - 0.72) / 0.28) * 0.45;
  }

  if (blendAmt <= 0.001) return curr.viseme;

  const a = curr.viseme;
  const b = blendTarget;
  const lerp = (x: number, y: number) => x + (y - x) * blendAmt;

  return {
    id: a.id,
    jawOpen: lerp(a.jawOpen, b.jawOpen),
    mouthWide: lerp(a.mouthWide, b.mouthWide),
    mouthRound: lerp(a.mouthRound, b.mouthRound),
    lipClose: lerp(a.lipClose, b.lipClose),
    labiodental: lerp(a.labiodental, b.labiodental),
    tongueTip: lerp(a.tongueTip, b.tongueTip),
    lipPucker: lerp(a.lipPucker, b.lipPucker),
    cheekRaise: lerp(a.cheekRaise, b.cheekRaise),
    pause: a.pause && b.pause ? true : a.pause && blendAmt < 0.5,
    durationWeight: a.durationWeight,
  };
}

/**
 * Formant-based acoustic estimator (used to refine text-aligned visemes AND to drive
 * unscripted Gemini 4 Live 24kHz PCM streams accurately without random oscillation).
 */
export function estimateFormantViseme(bands: AcousticBandFrame): VisemeTargets {
  if (bands.energy < 0.04) {
    return REST_POSE;
  }
  const f1 = clamp01(bands.f1Low ?? bands.jawOpen);
  const f12 = clamp01(bands.f1f2Mid ?? bands.mouthWide * 0.7);
  const f2 = clamp01(bands.f2High ?? bands.mouthWide * 0.5);
  const fric = clamp01(bands.fricativeHigh ?? 0);
  const zcr = bands.zcr ?? 0;

  if (bands.lipClose >= 0.58 && bands.jawOpen < 0.26) {
    return VISEME_PRESETS.M;
  }
  if (fric > 0.42 && zcr > 0.2) {
    if (f2 > 0.36 && f1 < 0.45) return VISEME_PRESETS.F;
    return VISEME_PRESETS.SH;
  }
  if (f1 > 0.62 && f12 > 0.32 && f2 < 0.58) {
    return VISEME_PRESETS.A;
  }
  if (f2 > 0.55 && f1 < 0.42) {
    return VISEME_PRESETS.I;
  }
  if (f12 > 0.46 && f2 >= 0.34) {
    return VISEME_PRESETS.E;
  }
  if (f1 > 0.42 && f2 < 0.3) {
    return bands.energy > 0.35 ? VISEME_PRESETS.O : VISEME_PRESETS.U;
  }
  return VISEME_PRESETS.E;
}

export function compileAlignedVisemeTimeline(
  alignment: CharacterAlignment,
  languageHint: DetectedLanguage = 'English'
): { language: DetectedLanguage; segments: AlignedVisemeSegment[] } {
  const fullText = alignment.characters.join('');
  const detected = detectUtteranceLanguage(fullText, languageHint);
  const len = Math.min(
    alignment.characters.length,
    alignment.characterStartTimesSeconds.length,
    alignment.characterEndTimesSeconds.length
  );
  if (len === 0) {
    return { language: detected, segments: [] };
  }

  const segments: AlignedVisemeSegment[] = [];
  const push = (startSec: number, endSec: number, viseme: VisemeTargets) => {
    const s = Math.max(0, startSec);
    const e = Math.max(s + 0.012, endSec);
    // Insert explicit REST pause if there is a real silence gap (> 65 ms) between adjacent sounds
    const prev = segments[segments.length - 1];
    if (prev && s - prev.endSec > 0.065) {
      segments.push({ startSec: prev.endSec, endSec: s, viseme: REST_POSE });
    }
    segments.push({ startSec: s, endSec: e, viseme });
  };

  for (let i = 0; i < len; i++) {
    const ch = alignment.characters[i];
    const startSec = alignment.characterStartTimesSeconds[i];
    const endSec = alignment.characterEndTimesSeconds[i];
    if (!ch || ch === ' ' || ch === '\t') {
      continue;
    }
    if (isPauseChar(ch)) {
      push(startSec, Math.max(endSec, startSec + 0.08), REST_POSE);
      continue;
    }

    const code = ch.charCodeAt(0);
    // Bengali Unicode character
    if (code >= 0x0980 && code <= 0x09ff) {
      const next = alignment.characters[i + 1] ?? '';
      const nextEnd = alignment.characterEndTimesSeconds[i + 1] ?? endSec;
      if (BN_INDEP_VOWEL_MAP[ch]) {
        const seq = BN_INDEP_VOWEL_MAP[ch];
        const step = (Math.max(endSec, startSec + 0.04) - startSec) / seq.length;
        seq.forEach((v, k) => push(startSec + k * step, startSec + (k + 1) * step, makePose(v)));
      } else if (BN_VOWEL_SIGN_MAP[ch]) {
        const seq = BN_VOWEL_SIGN_MAP[ch];
        const step = (Math.max(endSec, startSec + 0.04) - startSec) / seq.length;
        seq.forEach((v, k) => push(startSec + k * step, startSec + (k + 1) * step, makePose(v)));
      } else if (ch === '্' || ch === 'ঁ') {
        continue;
      } else if (ch === 'ং') {
        push(startSec, endSec, makePose('E'));
      } else if (ch === 'ঃ') {
        push(startSec, endSec, makePose('A'));
      } else if (isBengaliConsonant(ch)) {
        const cv = mapBengaliConsonant(ch);
        if (next === '্') {
          push(startSec, nextEnd, makePose(cv));
          i += 1;
        } else if (BN_VOWEL_SIGN_MAP[next]) {
          const splitT = Math.min(endSec, startSec + (nextEnd - startSec) * 0.36);
          push(startSec, splitT, makePose(cv));
          const seq = BN_VOWEL_SIGN_MAP[next];
          const step = Math.max(0.02, (nextEnd - splitT) / seq.length);
          seq.forEach((v, k) => push(splitT + k * step, splitT + (k + 1) * step, makePose(v)));
          i += 1;
        } else {
          const dur = Math.max(0.045, endSec - startSec);
          const nextIsWordEnd = !next || next === ' ' || isPauseChar(next);
          if (!nextIsWordEnd && ch !== 'ৎ') {
            push(startSec, startSec + dur * 0.48, makePose(cv));
            push(startSec + dur * 0.48, startSec + dur, makePose('O'));
          } else {
            push(startSec, endSec, makePose(cv));
          }
        }
      }
      continue;
    }

    // Hindi Devanagari character
    if (code >= 0x0900 && code <= 0x097f) {
      if (ch === '़' || ch === '्' || ch === 'ँ') continue;
      if (HI_INDEP_VOWEL_MAP[ch]) {
        const seq = HI_INDEP_VOWEL_MAP[ch];
        const step = (Math.max(endSec, startSec + 0.04) - startSec) / seq.length;
        seq.forEach((v, k) => push(startSec + k * step, startSec + (k + 1) * step, makePose(v)));
      } else if (HI_VOWEL_SIGN_MAP[ch]) {
        const seq = HI_VOWEL_SIGN_MAP[ch];
        const step = (Math.max(endSec, startSec + 0.04) - startSec) / seq.length;
        seq.forEach((v, k) => push(startSec + k * step, startSec + (k + 1) * step, makePose(v)));
      } else if (ch === 'ं') {
        push(startSec, endSec, makePose('M'));
      } else if (ch === 'ः') {
        push(startSec, endSec, makePose('A'));
      } else if (isHindiConsonant(ch)) {
        const hasNukta = alignment.characters[i + 1] === '़';
        if (hasNukta) i += 1;
        const next = alignment.characters[i + 1] ?? '';
        const nextEnd = alignment.characterEndTimesSeconds[i + 1] ?? endSec;
        const cv = mapHindiConsonant(ch, hasNukta);
        if (next === '्') {
          push(startSec, nextEnd, makePose(cv));
          i += 1;
        } else if (HI_VOWEL_SIGN_MAP[next]) {
          const splitT = Math.min(endSec, startSec + (nextEnd - startSec) * 0.36);
          push(startSec, splitT, makePose(cv));
          const seq = HI_VOWEL_SIGN_MAP[next];
          const step = Math.max(0.02, (nextEnd - splitT) / seq.length);
          seq.forEach((v, k) => push(splitT + k * step, splitT + (k + 1) * step, makePose(v)));
          i += 1;
        } else {
          const dur = Math.max(0.045, endSec - startSec);
          const nextIsWordEnd = !next || next === ' ' || isPauseChar(next);
          if (!nextIsWordEnd) {
            push(startSec, startSec + dur * 0.48, makePose(cv));
            push(startSec + dur * 0.48, startSec + dur, makePose('A'));
          } else {
            // Smart word-final schwa deletion
            push(startSec, endSec, makePose(cv));
          }
        }
      }
      continue;
    }

    // English & Romanized multilingual character with digraph awareness
    const lower = ch.toLowerCase();
    const nextLower = (alignment.characters[i + 1] ?? '').toLowerCase();
    const nextEnd = alignment.characterEndTimesSeconds[i + 1] ?? endSec;
    const pair = lower + nextLower;

    if (pair === 'ph') {
      push(startSec, nextEnd, makePose('F'));
      i += 1;
    } else if (pair === 'th') {
      push(startSec, nextEnd, makePose('TH'));
      i += 1;
    } else if (pair === 'sh' || pair === 'ch' || pair === 'zh') {
      push(startSec, nextEnd, makePose('SH'));
      i += 1;
    } else if (pair === 'oo') {
      push(startSec, nextEnd, makePose('U'));
      i += 1;
    } else if (pair === 'ee' || pair === 'ea' || pair === 'ey') {
      push(startSec, nextEnd, makePose('I'));
      i += 1;
    } else if (pair === 'oa' || pair === 'ow' || pair === 'oh') {
      push(startSec, nextEnd, makePose('O'));
      i += 1;
    } else if (pair === 'ou') {
      const mid = (startSec + nextEnd) * 0.52;
      push(startSec, mid, makePose('O'));
      push(mid, nextEnd, makePose('U'));
      i += 1;
    } else if (pair === 'ai' || pair === 'ay') {
      const mid = (startSec + nextEnd) * 0.52;
      push(startSec, mid, makePose('E'));
      push(mid, nextEnd, makePose('I'));
      i += 1;
    } else if (pair === 'bh') {
      push(startSec, nextEnd, makePose('B'));
      i += 1;
    } else if (pair === 'wh' || pair === 'qu') {
      push(startSec, nextEnd, makePose('U'));
      i += 1;
    } else {
      const tmp: VisemeTargets[] = [];
      compileLatinWord(ch, detected, tmp);
      if (tmp.length > 0) {
        push(startSec, endSec, tmp[0]);
      }
    }
  }

  return { language: detected, segments };
}

export function sampleAlignedTimelineAtTime(
  segments: AlignedVisemeSegment[],
  timeSec: number,
  anticipationSec = 0.045
): VisemeTargets {
  if (segments.length === 0) return REST_POSE;
  const t = Math.max(0, timeSec + anticipationSec);
  if (t > segments[segments.length - 1].endSec + 0.08) {
    return REST_POSE;
  }

  let lo = 0;
  let hi = segments.length - 1;
  let idx = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const seg = segments[mid];
    if (t < seg.startSec) {
      hi = mid - 1;
    } else if (t > seg.endSec) {
      lo = mid + 1;
    } else {
      idx = mid;
      break;
    }
  }
  if (lo >= segments.length) idx = segments.length - 1;

  const curr = segments[idx];
  const span = Math.max(0.015, curr.endSec - curr.startSec);
  const localT = clamp01((t - curr.startSec) / span);

  // Smooth rapid co-articulation transition without blunting peak M/B/P/F/V/O/U poses
  let other = curr.viseme;
  let blend = 0;
  if (localT < 0.24 && idx > 0) {
    other = segments[idx - 1].viseme;
    blend = (1 - smoothstep(localT / 0.24)) * 0.42;
  } else if (localT > 0.76 && idx < segments.length - 1) {
    other = segments[idx + 1].viseme;
    blend = smoothstep((localT - 0.76) / 0.24) * 0.42;
  }
  if (blend <= 0.001) return curr.viseme;

  const a = curr.viseme;
  const b = other;
  const lerp = (x: number, y: number) => x + (y - x) * blend;
  return {
    id: a.id,
    jawOpen: lerp(a.jawOpen, b.jawOpen),
    mouthWide: lerp(a.mouthWide, b.mouthWide),
    mouthRound: lerp(a.mouthRound, b.mouthRound),
    lipClose: lerp(a.lipClose, b.lipClose),
    labiodental: lerp(a.labiodental, b.labiodental),
    tongueTip: lerp(a.tongueTip, b.tongueTip),
    lipPucker: lerp(a.lipPucker, b.lipPucker),
    cheekRaise: lerp(a.cheekRaise, b.cheekRaise),
    pause: a.pause && b.pause,
    durationWeight: a.durationWeight,
  };
}

export class LipSyncEngine {
  private cachedText = '';
  private cachedLang: DetectedLanguage = 'English';
  private cachedSegments: TimelineSegment[] = [];
  private cachedAlignmentRef: CharacterAlignment | null = null;
  private cachedAlignedSegments: AlignedVisemeSegment[] = [];
  private activeStreamingText = '';
  private streamingLang: DetectedLanguage = 'English';
  private lastSample: LipSyncSampleResult = {
    isSpeaking: false,
    outputEnergy: 0,
    jawOpen: 0,
    mouthWide: 0,
    mouthRound: 0,
    lipClose: 0,
    labiodental: 0,
    tongueTip: 0,
    lipPucker: 0,
    cheekRaise: 0,
    viseme: 'REST',
    detectedLanguage: 'English',
  };

  private ensureTimeline(
    text: string,
    hint: DetectedLanguage = 'English'
  ): { language: DetectedLanguage; segments: TimelineSegment[] } {
    if (text === this.cachedText && text.length > 0) {
      return { language: this.cachedLang, segments: this.cachedSegments };
    }
    const compiled = compileVisemeTimeline(text, hint);
    this.cachedText = text;
    this.cachedLang = compiled.language;
    this.cachedSegments = compiled.segments;
    return { language: compiled.language, segments: compiled.segments };
  }

  startUtterance(text: string, languageHint: DetectedLanguage = 'English'): void {
    const clean = text.trim();
    if (!clean) {
      this.stop();
      return;
    }
    this.ensureTimeline(clean, languageHint);
    this.activeStreamingText = clean;
    this.streamingLang = this.cachedLang;
  }

  updateStreamingText(text: string, languageHint: DetectedLanguage = 'English'): void {
    const clean = text.trim();
    if (!clean) return;
    this.activeStreamingText = clean;
    this.streamingLang = detectUtteranceLanguage(clean, languageHint);
  }

  stop(): void {
    this.cachedText = '';
    this.cachedSegments = [];
    this.cachedAlignmentRef = null;
    this.cachedAlignedSegments = [];
    this.activeStreamingText = '';
    this.lastSample = {
      isSpeaking: false,
      outputEnergy: 0,
      jawOpen: 0,
      mouthWide: 0,
      mouthRound: 0,
      lipClose: 0,
      labiodental: 0,
      tongueTip: 0,
      lipPucker: 0,
      cheekRaise: 0,
      viseme: 'REST',
      detectedLanguage: this.cachedLang,
    };
  }

  sampleFrame(input: LipSyncSampleInput): LipSyncSampleResult {
    const langHint = input.preferredLanguage ?? this.streamingLang ?? 'English';

    // Immediate hard closure on mute, pause, or stopped playback (zero lingering animation)
    if (input.isMuted || input.isPaused || (!input.isLiveAudioSpeaking && !input.isBrowserTtsSpeaking)) {
      return {
        isSpeaking: false,
        outputEnergy: 0,
        jawOpen: 0,
        mouthWide: 0,
        mouthRound: 0,
        lipClose: 0,
        labiodental: 0,
        tongueTip: 0,
        lipPucker: 0,
        cheekRaise: 0,
        viseme: 'REST',
        detectedLanguage: this.cachedLang || langHint,
      };
    }

    const { bands } = input;
    const isWarmEmotion =
      input.emotion === 'happy' ||
      input.emotion === 'caring' ||
      input.emotion === 'affectionate' ||
      input.emotion === 'playful' ||
      input.emotion === 'excited';

    // CASE 1: Real audio buffer (ElevenLabs / Gemini 3.8 TTS WAV/MP3) or Gemini 4 Live PCM stream
    if (input.isLiveAudioSpeaking) {
      if (bands.energy < 0.03) {
        // Real pause / breath gap inside audio: lips close naturally to rest
        return {
          isSpeaking: false,
          outputEnergy: 0,
          jawOpen: 0,
          mouthWide: 0,
          mouthRound: 0,
          lipClose: 0.16,
          labiodental: 0,
          tongueTip: 0,
          lipPucker: 0,
          cheekRaise: isWarmEmotion ? 0.16 : 0,
          viseme: 'REST',
          detectedLanguage: this.cachedLang || langHint,
        };
      }

      const spokenText = (input.activeWavText || this.activeStreamingText || input.streamingText || '').trim();
      const formantPose = estimateFormantViseme(bands);
      const voicedScale = Math.min(1, 0.25 + bands.energy * 1.15);

      let pose: VisemeTargets = formantPose;
      let detectedLanguage: DetectedLanguage = detectUtteranceLanguage(spokenText, langHint);
      let textWeight = 0;

      if (
        input.activeAlignment &&
        input.activeWavTimeSec !== null &&
        input.activeWavTimeSec !== undefined
      ) {
        // GOLD STANDARD: exact ElevenLabs millisecond character timestamps + 45ms speech anticipation
        if (this.cachedAlignmentRef !== input.activeAlignment) {
          const compiled = compileAlignedVisemeTimeline(input.activeAlignment, langHint);
          this.cachedAlignmentRef = input.activeAlignment;
          this.cachedAlignedSegments = compiled.segments;
          this.cachedLang = compiled.language;
        }
        detectedLanguage = this.cachedLang;
        pose = sampleAlignedTimelineAtTime(
          this.cachedAlignedSegments,
          input.activeWavTimeSec,
          0.045
        );
        textWeight = 0.86;
      } else if (input.wavProgress !== null && spokenText.length > 0) {
        const tl = this.ensureTimeline(spokenText, langHint);
        detectedLanguage = tl.language;
        pose = sampleTimelineAtProgress(tl.segments, input.wavProgress);
        textWeight = 0.72; // Strict master-clock phoneme alignment for decoded Gemini TTS audio
      } else if (spokenText.length > 0) {
        // Live streaming Gemini 4 PCM: anchor to trailing phrase visemes + 1024-bin formant estimation
        const tailText = spokenText.slice(Math.max(0, spokenText.length - 18));
        const compiled = compileVisemeTimeline(tailText, langHint);
        detectedLanguage = compiled.language;
        pose = sampleTimelineAtProgress(compiled.segments, 0.88);
        textWeight = 0.34;
      }

      if (pose.pause && bands.energy < 0.08 && textWeight > 0.5) {
        return {
          isSpeaking: false,
          outputEnergy: 0,
          jawOpen: 0,
          mouthWide: 0,
          mouthRound: 0,
          lipClose: Math.max(0.24, bands.lipClose),
          labiodental: 0,
          tongueTip: 0,
          lipPucker: 0,
          cheekRaise: isWarmEmotion ? 0.14 : 0,
          viseme: 'REST',
          detectedLanguage,
        };
      }

      const acousticWeight = 1 - textWeight;
      const jawRaw =
        bands.jawOpen * acousticWeight +
        pose.jawOpen * voicedScale * textWeight;
      let jawOpen = clamp01(jawRaw * 1.12);

      // Keep bilabial closures (M/B/P) and labiodental (F/V) crisp and legible
      const isBilabial = pose.id === 'M' || pose.id === 'B' || pose.id === 'P';
      const isLabiodental = pose.id === 'F' || pose.id === 'V';
      if (isBilabial && bands.jawOpen < 0.52) {
        jawOpen *= 0.12;
      } else if (isLabiodental && bands.jawOpen < 0.58) {
        jawOpen *= 0.34;
      }

      const mouthWide = clamp01(
        bands.mouthWide * (acousticWeight * 0.85) +
          (pose.mouthWide * textWeight + formantPose.mouthWide * acousticWeight * 0.15) * voicedScale
      );
      const mouthRound = clamp01(
        bands.mouthRound * (acousticWeight * 0.85) +
          (pose.mouthRound * textWeight + formantPose.mouthRound * acousticWeight * 0.15) * voicedScale
      );
      const lipClose = clamp01(
        Math.max(
          bands.lipClose,
          isBilabial ? pose.lipClose * Math.max(0.45, 1 - bands.jawOpen * 0.65) : pose.lipClose * 0.55
        )
      );
      const labiodental = clamp01(
        (isLabiodental ? pose.labiodental : formantPose.labiodental * 0.4) *
          Math.max(0.55, voicedScale)
      );
      const tongueTip = clamp01(pose.tongueTip * Math.max(0.45, voicedScale));
      const lipPucker = clamp01(
        (pose.lipPucker * textWeight + formantPose.lipPucker * acousticWeight) *
          Math.max(0.55, voicedScale)
      );
      const cheekRaise = clamp01(
        pose.cheekRaise * voicedScale + (isWarmEmotion ? 0.24 : 0)
      );

      this.lastSample = {
        isSpeaking: true,
        outputEnergy: clamp01(bands.energy),
        jawOpen,
        mouthWide,
        mouthRound,
        lipClose,
        labiodental,
        tongueTip,
        lipPucker,
        cheekRaise,
        viseme: textWeight >= 0.5 ? pose.id : formantPose.id,
        detectedLanguage,
      };
      return this.lastSample;
    }

    // CASE 2: Browser SpeechSynthesis fallback (strictly boundary-char / progress aligned, zero random wobble)
    const text = input.browserTtsText.trim();
    if (!text) {
      this.stop();
      return this.lastSample;
    }

    const tl = this.ensureTimeline(text, langHint);
    let progress01 = 0;

    if (input.browserTtsHasBoundaryEvents) {
      let wordEnd = input.browserTtsCharIndex;
      while (wordEnd < text.length && !/\s/.test(text[wordEnd])) {
        wordEnd++;
      }
      const wordLen = Math.max(1, wordEnd - input.browserTtsCharIndex);
      const rate = Math.max(0.65, Math.min(1.5, input.browserTtsRate));
      const estWordMs = Math.max(140, (wordLen * 68) / rate);
      const withinWord = Math.min(0.95, input.browserTtsLastBoundaryElapsedMs / estWordMs);
      const charPos = Math.min(text.length - 1, input.browserTtsCharIndex + withinWord * wordLen);
      progress01 = charPos / Math.max(1, text.length - 1);
    } else {
      progress01 = clamp01(
        input.browserTtsElapsedMs / Math.max(250, input.browserTtsEstDurationMs)
      );
    }

    const pose = sampleTimelineAtProgress(tl.segments, progress01);
    if (pose.pause) {
      return {
        isSpeaking: false,
        outputEnergy: 0,
        jawOpen: 0,
        mouthWide: 0,
        mouthRound: 0,
        lipClose: 0.2,
        labiodental: 0,
        tongueTip: 0,
        lipPucker: 0,
        cheekRaise: isWarmEmotion ? 0.14 : 0,
        viseme: 'REST',
        detectedLanguage: tl.language,
      };
    }

    const energy = clamp01(0.28 + pose.jawOpen * 0.56 + pose.labiodental * 0.12);
    this.lastSample = {
      isSpeaking: true,
      outputEnergy: energy,
      jawOpen: pose.jawOpen,
      mouthWide: pose.mouthWide,
      mouthRound: pose.mouthRound,
      lipClose: pose.lipClose,
      labiodental: pose.labiodental,
      tongueTip: pose.tongueTip,
      lipPucker: pose.lipPucker,
      cheekRaise: clamp01(pose.cheekRaise + (isWarmEmotion ? 0.2 : 0)),
      viseme: pose.id,
      detectedLanguage: tl.language,
    };
    return this.lastSample;
  }
}
