import {
  VALID_MEMORY_CATEGORIES,
  type MemoryCategory,
  type MemoryLanguage,
  type MemoryPolarity,
  type MemoryRecord,
  type MemorySaveInput,
  type MemorySource,
} from '../types/memory.ts';

const SECRET_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'API key', pattern: /\b(AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{12,})\b/ },
  { label: 'password or passphrase', pattern: /\b(password|passcode|passphrase|pin\s*code|atm\s*pin|bank\s*pin|card\s*pin|mpin|upi\s*pin|cvv|cvc|otp|secret\s*key|access\s*token|auth\s*token|private\s*key)\b|\bpin\s*(?:is|:|=)\s*\d{3,8}\b|(পাসওয়ার্ড|পাসওয়ার্ড|পিন\s*নম্বর|ওটিপি|ব্যাংক\s*পিন|पासवर्ड|पिन\s*कोड)/i },
  { label: 'payment card or bank account number', pattern: /\b(?:\d[ -]*?){13,19}\b/ },
  { label: 'IFSC or routing secret', pattern: /\b(?:ifsc|iban|swift|routing\s*number|account\s*number|cvv)\s*[:=]?\s*[A-Za-z0-9]{4,}/i },
  { label: 'SSN or government tax ID', pattern: /\b\d{3}-\d{2}-\d{4}\b|\b[A-Z]{5}\d{4}[A-Z]\b/ },
];

const SENSITIVE_PII_PATTERN =
  /\b(aadhaar|passport\s*number|pan\s*card|bank\s*balance|salary|income|medical\s*diagnosis|prescription|home\s*address|street\s*address|flat\s*no|apartment\s*number)\b|(ঠিকানা|বাড়ির\s*ঠিকানা|ফোন\s*নম্বর|আধার|পাসপোর্ট|मेरा\s*पता|आधार)/i;

const TEMPORARY_STATEMENT_PATTERN =
  /\b(right\s+now|at\s+the\s+moment|this\s+moment|wearing\b[^.!?\n]{0,40}\btoday|eating\b[^.!?\n]{0,30}\b(today|now)|feeling\s+(?:tired|hungry|sleepy)\s+today|hungry\s+(?:right\s+)?now|sleepy\s+(?:right\s+)?now|going\s+out\s+today|just\s+had\s+(?:lunch|dinner|breakfast))\b|(এই\s*মুহূর্তে|এখন\s*(?:খাচ্ছি|পরছি|যাচ্ছি|বসে\s*আছি|ঘুম\s*পাচ্ছে)|আজকে\s*(?:পরেছি|খাচ্ছি)|अभी\s*(?:खा|पहन|जा)\s*रहा)/i;

export function detectSensitiveSecret(text: string): {
  blocked: boolean;
  reason?: string;
} {
  const sample = text.trim();
  if (!sample) return { blocked: false };
  for (const rule of SECRET_PATTERNS) {
    if (rule.pattern.test(sample)) {
      return {
        blocked: true,
        reason: `For your security, I never store ${rule.label}, passwords, API keys, or banking credentials in memory.`,
      };
    }
  }
  return { blocked: false };
}

export function requiresSensitiveConfirmation(text: string): boolean {
  return SENSITIVE_PII_PATTERN.test(text);
}

export function isTemporaryStatement(text: string): boolean {
  return TEMPORARY_STATEMENT_PATTERN.test(text);
}

export function normalizeSlug(raw: string, fallback = 'memory_item', maxLen = 80): string {
  const ascii = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen);
  if (ascii.length >= 2) return ascii;
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
  }
  return `${fallback}_${hash.toString(36)}`.slice(0, maxLen);
}

export function generateMemoryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `mem_${crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')}`.slice(0, 64);
  }
  return `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`.slice(
    0,
    64
  );
}

export function inferLanguage(text: string): MemoryLanguage {
  if (/[\u0980-\u09FF]/.test(text)) return 'Bengali';
  if (/[\u0900-\u097F]/.test(text)) return 'Hindi';
  return 'English';
}

const BILINGUAL_TAG_MAP: Record<MemoryCategory, string[]> = {
  personal_info: ['personal', 'owner', 'profile', 'পরিচয়', 'ব্যক্তিগত'],
  food: ['food', 'drink', 'meal', 'খাবার', 'পছন্দ'],
  clothing: ['clothing', 'clothes', 'style', 'পোশাক', 'জামা'],
  colors: ['color', 'colour', 'রঙ', 'প্রিয়'],
  hobbies: ['hobby', 'interest', 'music', 'শখ', 'আগ্রহ'],
  communication: ['language', 'voice', 'style', 'কথা', 'ভাষা'],
  routine: ['routine', 'schedule', 'daily', 'রুটিন', 'সময়'],
  dates: ['date', 'birthday', 'anniversary', 'তারিখ', 'জন্মদিন'],
  goals: ['goal', 'project', 'career', 'লক্ষ্য', 'প্রজেক্ট'],
  conversation: ['conversation', 'decision', 'project', 'আলোচনা', 'কথা'],
};

export function buildMemoryTags(
  category: MemoryCategory,
  title: string,
  value: string,
  extraTags?: string[]
): string[] {
  const set = new Set<string>();
  const add = (tok: string) => {
    const clean = tok.trim().toLowerCase().slice(0, 40);
    if (clean.length >= 2 && set.size < 8) {
      set.add(clean);
    }
  };

  for (const tag of extraTags ?? []) {
    add(tag);
  }
  for (const token of `${title} ${value}`.split(/[\s,.;:!?()[\]{}"'\/\\|]+/)) {
    if (token.length >= 3) add(token);
  }
  for (const base of BILINGUAL_TAG_MAP[category]) {
    add(base);
  }
  return Array.from(set).slice(0, 8);
}

export function sanitizeMemoryInput(
  input: MemorySaveInput,
  ownerUid: string,
  existingRecord?: MemoryRecord
): MemoryRecord {
  const category: MemoryCategory = VALID_MEMORY_CATEGORIES.includes(input.category)
    ? input.category
    : 'personal_info';

  const title = (input.title || 'Saved Preference').trim().slice(0, 120) || 'Saved Preference';
  const value = input.value.trim().slice(0, 600);
  const summary = (input.summary?.trim() || `${title}: ${value}`).slice(0, 700);
  const polarity: MemoryPolarity =
    input.polarity && ['like', 'dislike', 'neutral', 'goal', 'fact'].includes(input.polarity)
      ? input.polarity
      : 'fact';
  const language: MemoryLanguage =
    input.language && ['English', 'Bengali', 'Hindi'].includes(input.language)
      ? input.language
      : inferLanguage(`${title} ${value}`);
  const source: MemorySource = existingRecord
    ? existingRecord.source
    : input.source && ['voice', 'chat', 'manual', 'summary'].includes(input.source)
      ? input.source
      : 'manual';
  const confidence =
    typeof input.confidence === 'number' && Number.isFinite(input.confidence)
      ? Math.max(0, Math.min(1, Math.round(input.confidence * 100) / 100))
      : 0.95;

  const key = normalizeSlug(
    input.key || `${category}_${title}_${polarity === 'dislike' ? 'dislike' : ''}`,
    category,
    80
  );
  const id = existingRecord?.id || generateMemoryId();
  const now = Date.now();

  return {
    id,
    ownerUid: ownerUid.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || 'local_owner',
    category,
    key,
    title,
    value,
    summary,
    polarity,
    language,
    tags: buildMemoryTags(category, title, value, input.tags),
    source,
    confidence,
    createdAt: existingRecord?.createdAt ?? now,
    updatedAt: now,
  };
}
