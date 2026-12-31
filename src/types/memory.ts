export type MemoryCategory =
  | 'personal_info'
  | 'food'
  | 'clothing'
  | 'colors'
  | 'hobbies'
  | 'communication'
  | 'routine'
  | 'dates'
  | 'goals'
  | 'conversation';

export type MemoryPolarity = 'like' | 'dislike' | 'neutral' | 'goal' | 'fact';

export type MemorySource = 'voice' | 'chat' | 'manual' | 'summary';

export type MemoryLanguage = 'English' | 'Bengali' | 'Hindi';

export interface MemoryRecord {
  id: string;
  ownerUid: string;
  category: MemoryCategory;
  key: string;
  title: string;
  value: string;
  summary: string;
  polarity: MemoryPolarity;
  language: MemoryLanguage;
  tags: string[];
  source: MemorySource;
  confidence: number;
  createdAt: number;
  updatedAt: number;
}

export interface MemorySaveInput {
  category: MemoryCategory;
  key?: string;
  title: string;
  value: string;
  summary?: string;
  polarity?: MemoryPolarity;
  language?: MemoryLanguage;
  tags?: string[];
  source?: MemorySource;
  confidence?: number;
  forceSensitive?: boolean;
}

export interface MemorySaveResult {
  ok: boolean;
  action?: 'created' | 'updated';
  memory?: MemoryRecord;
  blockedReason?:
    | 'sensitive_secret'
    | 'temporary_statement'
    | 'needs_confirmation'
    | 'invalid_input'
    | 'consent_disabled';
  error?: string;
}

export interface MemorySearchQuery {
  query?: string;
  category?: MemoryCategory | 'all';
  limit?: number;
}

export interface MemoryAuthState {
  authReady: boolean;
  signedIn: boolean;
  uid: string | null;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  cloudStatus: 'local_only' | 'syncing' | 'synced' | 'error';
  cloudError: string | null;
  lastSyncedAt: number | null;
}

export interface MemorySnapshot {
  initialized: boolean;
  consentEnabled: boolean;
  memories: MemoryRecord[];
  auth: MemoryAuthState;
}

export interface MemoryCategoryMeta {
  id: MemoryCategory;
  label: string;
  shortLabel: string;
  placeholderTitle: string;
  placeholderValue: string;
}

export const VALID_MEMORY_CATEGORIES: readonly MemoryCategory[] = [
  'personal_info',
  'food',
  'clothing',
  'colors',
  'hobbies',
  'communication',
  'routine',
  'dates',
  'goals',
  'conversation',
] as const;

export const MEMORY_CATEGORY_META: Record<MemoryCategory, MemoryCategoryMeta> = {
  personal_info: {
    id: 'personal_info',
    label: 'Personal Information',
    shortLabel: 'Personal',
    placeholderTitle: 'Preferred Name',
    placeholderValue: 'Boss',
  },
  food: {
    id: 'food',
    label: 'Favorite Foods',
    shortLabel: 'Food & Drinks',
    placeholderTitle: 'Favorite Dish',
    placeholderValue: 'Biryani, dislikes overly spicy dishes',
  },
  clothing: {
    id: 'clothing',
    label: 'Clothing Preferences',
    shortLabel: 'Clothing',
    placeholderTitle: 'Everyday Style',
    placeholderValue: 'Prefers relaxed casual outfits',
  },
  colors: {
    id: 'colors',
    label: 'Favorite Colors',
    shortLabel: 'Colors',
    placeholderTitle: 'Favorite Color',
    placeholderValue: 'Black',
  },
  hobbies: {
    id: 'hobbies',
    label: 'Hobbies and Interests',
    shortLabel: 'Hobbies',
    placeholderTitle: 'Free-Time Interest',
    placeholderValue: 'Listening to music',
  },
  communication: {
    id: 'communication',
    label: 'Communication Preferences',
    shortLabel: 'Style',
    placeholderTitle: 'Conversation Style',
    placeholderValue: 'Soft, caring voice in Bengali and English',
  },
  routine: {
    id: 'routine',
    label: 'Daily Routine',
    shortLabel: 'Routine',
    placeholderTitle: 'Morning Schedule',
    placeholderValue: 'Starts work at 9:30 AM after tea',
  },
  dates: {
    id: 'dates',
    label: 'Important Dates',
    shortLabel: 'Dates',
    placeholderTitle: 'Birthday',
    placeholderValue: 'May 14',
  },
  goals: {
    id: 'goals',
    label: 'Goals and Projects',
    shortLabel: 'Goals',
    placeholderTitle: 'Active Project',
    placeholderValue: 'Building MYRA AI personal assistant',
  },
  conversation: {
    id: 'conversation',
    label: 'Previous Conversation Memories',
    shortLabel: 'Conversations',
    placeholderTitle: 'Project Decision',
    placeholderValue: 'Decided to add persistent IndexedDB + cloud memory',
  },
};
