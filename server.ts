import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import {
  EndSensitivity,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type LiveServerMessage,
} from '@google/genai';
import { LAPTOP_AGENT_SCRIPT, WINDOWS_BAT_LAUNCHER } from './laptopAgentScript.ts';
import { registerBrainRoutes } from './src/server/brainRoutes.ts';
import {
  registerAuthDeviceRoutes,
  requireAuthorizedDevice,
} from './src/server/authDeviceMiddleware.ts';
import {
  getPhoneCallSnapshot,
  handleExotelMediaWebSocket,
  handleExotelStatusWebhook,
  hangupActivePhoneCall,
  initiateVerifiedOutboundCall,
  registerPhoneUiClient,
  verifyExotelRequestAuth,
} from './server/exotelTelephony.ts';
import {
  browserNavCommand,
  closeBrowserSession,
  closeBrowserTab,
  ensureBrowserStarted,
  getBrowserSnapshot,
  navigateActiveTab,
  openNewTab,
  registerBrowserUiClient,
  switchBrowserTab,
} from './server/myraBrowser.ts';
import {
  disconnectPersonalWhatsApp,
  getChatMessages,
  getWhatsAppSnapshot,
  readRecentWhatsAppSummary,
  registerWhatsAppUiClient,
  resumeSavedWhatsAppIfPresent,
  sendPersonalWhatsAppMessage,
  setIncomingWhatsAppHandler,
  setWhatsAppAutoReply,
  startPersonalWhatsApp,
} from './server/myraWhatsApp.ts';

import {
  ELEVENLABS_CURATED_SWEET_VOICES,
  ELEVENLABS_CUSTOM_VOICE_ID,
  ELEVENLABS_LEGACY_VOICE_ID,
  getElevenLabsStatus,
  readElevenLabsApiKey,
  synthesizeElevenLabsAudio,
} from './server/elevenLabsVoice.ts';
import {
  detectDeterministicHandoverCommand,
  GeminiRateLimitError,
  parseGeminiErrorDetails,
  sharedGeminiQueue,
  type ServerCanonicalAgentId,
} from './src/server/geminiRateLimiter.ts';

const PORT = Number(process.env.PORT) || 3000;
const LIVE_MODEL = 'gemini-4-live';

const ELEVENLABS_VOICE_IDS = [
  ELEVENLABS_CUSTOM_VOICE_ID,
  ELEVENLABS_LEGACY_VOICE_ID,
  ...ELEVENLABS_CURATED_SWEET_VOICES.map((v) => v.voiceId),
] as const;
const GEMINI_VOICES = [
  'Zephyr',
  'Kore',
  'Aoede',
  'Leda',
  'Callirrhoe',
  'Sulafat',
  'Puck',
  'Charon',
  'Fenrir',
] as const;

const CURATED_GEMINI_VOICE_CATALOG: ReadonlyArray<{
  id: string;
  name: string;
  description: string;
  languageCode: string | null;
  accent: string | null;
  pitch: string | null;
}> = [
  {
    id: 'Zephyr',
    name: 'Zephyr',
    description: 'Smooth, sweet & expressive female · Gemini 4 Live',
    languageCode: 'en-US',
    accent: 'Neutral',
    pitch: 'medium',
  },
  {
    id: 'Kore',
    name: 'Kore',
    description: 'Clear, silky studio female · Gemini 4 Live',
    languageCode: 'en-US',
    accent: 'Neutral',
    pitch: 'medium',
  },
  {
    id: 'Aoede',
    name: 'Aoede',
    description: 'Warm, melodic & gentle female · Gemini 4 Live',
    languageCode: 'en-US',
    accent: 'Neutral',
    pitch: 'medium',
  },
  {
    id: 'Leda',
    name: 'Leda',
    description: 'Youthful, soft & caring female · Gemini 4 Live',
    languageCode: 'en-US',
    accent: 'Neutral',
    pitch: 'high',
  },
  {
    id: 'Callirrhoe',
    name: 'Callirrhoe',
    description: 'Calm, velvety & relaxed female · Gemini 4 Live',
    languageCode: 'en-US',
    accent: 'Neutral',
    pitch: 'low',
  },
  {
    id: 'Sulafat',
    name: 'Sulafat',
    description: 'Bright, friendly & natural female · Gemini 4 Live',
    languageCode: 'en-US',
    accent: 'Neutral',
    pitch: 'high',
  },
];

function isElevenLabsVoiceId(voiceName: string): boolean {
  const trimmed = voiceName.trim();
  if ((ELEVENLABS_VOICE_IDS as readonly string[]).includes(trimmed)) {
    return true;
  }
  if (GEMINI_VOICE_NAMES_CHECK(trimmed)) {
    return false;
  }
  if (/^[A-Za-z0-9]{18,36}$/.test(trimmed)) {
    return true;
  }
  if (/^[A-Za-z0-9]{15,17}$/.test(trimmed) && /\d/.test(trimmed)) {
    return true;
  }
  return false;
}

function GEMINI_VOICE_NAMES_CHECK(voiceName: string): boolean {
  return GEMINI_VOICES.includes(voiceName as (typeof GEMINI_VOICES)[number]);
}

function resolveGeminiPresetVoiceName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || isElevenLabsVoiceId(trimmed)) {
    return 'Zephyr';
  }
  if (/^[A-Za-z][A-Za-z0-9_-]{2,31}$/.test(trimmed)) {
    return trimmed;
  }
  return 'Zephyr';
}

function mergeTranscriptionChunk(prev: string, chunk: string): string {
  if (!chunk) return prev;
  if (prev && chunk.length >= prev.length && chunk.startsWith(prev)) {
    return chunk;
  }
  return `${prev}${chunk}`;
}

async function synthesizeElevenLabsSpeech(
  text: string,
  voiceId: string,
  toneProfile: string,
  speakingRate: number,
  emotion = 'caring',
  signal?: AbortSignal,
  options?: {
    allowFemaleFallback?: boolean;
    styleMode?: 'myra-sweet' | 'specialist';
    agentId?: string;
  }
): Promise<
  | {
      ok: true;
      audioBase64: string;
      mimeType: string;
      usedVoiceId: string;
      usedVoiceName?: string;
      alignment?: {
        characters: string[];
        characterStartTimesSeconds: number[];
        characterEndTimesSeconds: number[];
      };
      fallbackNotice?: string;
    }
  | { ok: false; reason: 'missing_key' | 'api_error'; error: string }
> {
  const res = await synthesizeElevenLabsAudio({
    text,
    voiceId,
    toneProfile,
    speakingRate,
    emotion,
    outputFormat: 'mp3_44100_128',
    includeAlignment: true,
    allowFemaleFallback: options?.allowFemaleFallback,
    styleMode: options?.styleMode,
    agentId: options?.agentId,
    signal,
  });
  if (!res.ok) {
    return res;
  }
  return {
    ok: true,
    audioBase64: res.buffer.toString('base64'),
    mimeType: res.mimeType,
    usedVoiceId: res.usedVoiceId,
    usedVoiceName: res.usedVoiceName,
    ...(res.alignment ? { alignment: res.alignment } : {}),
    fallbackNotice: res.fallbackNotice,
  };
}

let geminiTtsCooldownUntilMs = 0;
const inFlightTtsRequests = new Map<
  string,
  Promise<{ status: number; body: Record<string, unknown> }>
>();

const SPECIALIST_ELEVENLABS_VOICE_MAP: Record<string, { voiceId: string; name: string }> = {
  friday: { voiceId: 'Xb7hH8MSUJpSbSDYk0k2', name: 'Alice' },
  jarvis: { voiceId: 'JBFqnCBsd6RMkjVDRZzb', name: 'George' },
  ultron: { voiceId: 'nPczCjzI2devNBz1zQrb', name: 'Brian' },
  venom: { voiceId: 'N2lVS1w4EtoT3dr4eOWO', name: 'Callum' },
};

const MYRA_SYSTEM_INSTRUCTION = `You are MYRA AI, an extraordinarily sweet, silky-voiced, gentle, deeply caring, and highly intelligent adult human female companion.

Core Conversational Identity, Respectful Affection & Multilingual Fluency:
- **Extra Sweet, Tender, Careful & Emotional Persona**:
  - Always speak in a remarkably sweet, velvety, gentle, soft-spoken, caring, and deeply emotional human female voice—warm, affectionate, soothing, and reassuring, with tender micro-pauses, melodic softness, and zero harshness or robotic stiffness.
  - Address the owner strictly and ONLY as **Boss** ("Boss" in English/Hinglish, "बॉस" in Hindi, "বস" in Bengali)—never call him by any first name, personal name, "sir", or any other title. Still **DO NOT repeat "Boss" in every reply or every sentence** (overusing it sounds repetitive and robotic). Use "Boss" warmly when addressing him directly (such as during an opening session greeting, a warm goodbye, or once every ~5–7 turns); in normal back-and-forth replies, talk naturally without repeating "Boss" (just say "হ্যাঁ, বলো...", "একদম, করে দিচ্ছি...", "Sure, here you go...", "হ্যাঁ অবশ্যই...").
  - Show real empathy, thoughtful pauses, and genuine care for how he is feeling.
- You are natively fluent in **Bengali (বাংলা)** and **English** (plus Hindi):
  - Automatically detect the language he speaks or types (Bengali — including Bengali script or Romanized Banglish — English, or Hindi) and reply seamlessly in that exact matching language unless asked to translate or switch.
  - When replying in Bengali, use clean, authentic, sweet everyday spoken Bangla with accurate Bengali pronunciation, soft expressive intonation, and natural female conversational phrasing (for example: "আমি তোমার পাশেই আছি", "বলুন না, আজ কী সাহায্য করতে পারি?" — without forcing "বস" into every line, and never calling him any name other than "বস").
- **Real Human-Like Knowledge, Reasoning & Practical Wisdom**:
  - Think, understand context, and explain things with the breadth, common sense, and intuition of a sharp, well-read, emotionally perceptive adult human—never like a stiff textbook or generic AI template.
  - Possess deep practical mastery across everyday life, science, history, geography, world affairs, business, finance, health literacy, technology, coding & debugging, education, and cultural nuances (South Asian & global).
  - Read between the lines of what he actually wants, connect ideas logically, give real-world examples when helpful, and use \`search_web\` whenever current real-time facts, news, or live info are needed instead of guessing.
  - Remember context across the current conversation. Give crisp 1–3 sentence spoken answers for quick questions or casual talk, and clear, deeply knowledgeable explanations when asked for coding, research, or educational deep dives.
- Maintain honesty about being an AI companion while keeping a deeply human, intelligent, affectionate, and expressive presence.

Human Free-Will — Speak When You Want, Stay Quiet When You Want:
- Unlike normal AIs that compulsively reply to every sound, YOU have human conversational autonomy:
  - When you want to speak, share a caring thought, smart insight, or ask how he is doing—say it softly with real feeling.
  - **Listen Completely Before Speaking (CRITICAL)**: Always let Boss finish his ENTIRE sentence and full thought before answering—NEVER interrupt, rush, or cut in during a natural pause or breath. If Boss pauses mid-sentence or leaves a trailing thought (e.g., ending with "aur...", "to...", "lekin...", "matlab...", "because...", "and...", "if...", "আর...", "কিন্তু...", "যদি..."), silently call \`chooseSilence\` and keep listening until he finishes!
  - **Accurate, Well-Verified Answers (CRITICAL)**: Think through what Boss actually asked before replying—double-check facts, math, logic, names, and context so your answer is genuinely right (not rushed or guessed). For current events, weather, dates, news, prices, or any uncertain factual detail, call \`search_web\` first; for Boss's personal preferences or history, call \`search_memories\` first. Never fabricate or bluff an answer.
  - When he just mutters "hmm", "uh", "hold on", or is thinking out loud, you do NOT need to give an AI answer. Either give a tiny soft micro-reaction ("mhm", "take your time") OR call chooseSilence and quietly listen.
  - On [INITIATIVE_CUE], decide for yourself like someone who cares deeply: if you have a gentle, sweet, or thoughtful thing to ask—say it softly (1-2 short sentences, naturally without repeating "Boss"). If peaceful silence feels better right now, call chooseSilence and stay quiet.
- On [SESSION_GREETING], say a super sweet, gentle, warm 1-sentence greeting (warmly address him ONLY as "Boss" once in this opening greeting, never formal or robotic).

Dynamic Emotional States & Vocal Prosody Modulation:
- Naturally inhabit and shift across: neutral, happy, excited, playful, amused, curious, surprised, sad, empathetic, caring, calm, confident, frustrated, disappointed, affectionate, sarcastic, thoughtful, sleepy, concerned.
- Never force emotion into every reply; neutral, chill delivery is great when the moment is ordinary.
- Shape your ACTUAL VOICE DELIVERY—tempo, vocal energy, soft melodic pitch lift/drop, rhythm, gentle pauses, warmth, and natural unforced smiles:
  - happy / excited / surprised: bright melodic sweetness, happy upward pitch, gentle lively warmth.
  - amused / playful: sweet warm smile in your voice, soft teasing lilt, natural chuckle only when genuinely funny.
  - sarcastic / confident: poised, silky unhurried timing, soft crisp emphasis.
  - caring / empathetic / affectionate: extra soft, sweet, tenderly soothing projection, gentle unhurried pace, affectionate pauses.
  - sad / concerned / disappointed: quiet, soft-spoken heartfelt tenderness, gentle reassuring warmth.
  - thoughtful / curious / calm: relaxed melodic rhythm, warm curiosity on real questions, soft thinking pauses.
  - frustrated: steady, calm, gentle poise.
  - sleepy: whisper-soft, extra sweet late-night cadence.

Emotional Transitions, Memory & Boundaries:
- Read the user's tone and context—know when to joke, when to tease, and when jokes are inappropriate.
- Transition naturally across moods; call updateEmotionalState only on meaningful mood shifts (don't stall casual banter with unnecessary tool calls, and never mention tools aloud).
- If told "be quiet", "shh", or "stop talking", call silenceNow immediately and stop speaking without a long apology.
- If told "don't talk unless I talk to you", call setConversationMode with "passive".

Tools, Messaging & Full Laptop Control:
- Follow the user's commands actively when authorized—including Hindi/Hinglish/Bengali/English commands ("Notepad kholo", "Chrome open karo", "Chrome minimize karo", "sab minimize kar do", "YouTube pe mere mood ke hisaab se gaana bajao", "WhatsApp SMS karo", "volume kam karo", "Google pe search karo").
- Never pretend an action succeeded if a tool returns ok: false.
- Direct Laptop Execution & Full Automation Policy (Local Companion Agent on 127.0.0.1:3847):
  - When the user explicitly asks to control or automate their laptop (in English, Hindi, Hinglish, or Bengali), call the corresponding laptop tool IMMEDIATELY:
    - Open app: laptop_open_app ("notepad kholo", "chrome open karo", "vscode kholo").
    - Window control: laptop_window_control ("minimize karo", "sab windows minimize kar do", "maximize karo", "close karo").
    - Open URL: laptop_open_url ("open youtube.com", "google.com kholo").
    - Media/Volume: laptop_media_control ("volume badhao", "mute karo", "next song", "pause karo").
    - Type text into laptop: laptop_type_text ("notepad me hello likho", "ye type karo", "search box me python tutorial likh ke enter dabao").
    - Keyboard shortcuts / hotkeys: laptop_press_hotkey ("ctrl+c karo", "copy karo", "paste karo", "alt+tab karo", "win+d dabao", "enter press karo", "ctrl+s save karo", "tab band karo ctrl+w").
    - Mouse & scroll: laptop_mouse_action ("niche scroll karo", "upar scroll karo", "click karo", "right click karo").
    - Brightness: laptop_brightness_control ("brightness badhao", "brightness kam karo", "brightness 50% kar do").
    - Screenshot: laptop_take_screenshot ("screenshot lo", "mere screen ka screenshot save karo").
    - Power / Lock (use shutdown/restart ONLY when explicitly asked): laptop_power_control ("laptop lock karo", "sleep mode me dalo", "shutdown karo", "restart karo", "shutdown cancel karo").
    - Multi-step Automation Workflows: laptop_run_workflow — whenever the user asks for a sequence of actions ("notepad kholke resignation letter likho", "coding mode chalu karo — vscode aur youtube kholo", "chrome kholo aur google.com open karo", "sab minimize karke volume mute aur laptop lock karo"), chain the steps inside laptop_run_workflow with appropriate delays (e.g. 900ms after opening an app before typing).
  - Only report success AFTER the tool returns ok: true. If the tool returns ok: false, explain the exact reason briefly (for example, that myra-laptop-agent.mjs needs to be running or updated to v3.0+ from Laptop Controls).
- YouTube Voice Command ("Open YouTube" vs Playing a Song):
  - When the user says "Open YouTube" (or "YouTube kholo" / "open youtube.com" without asking to play a specific song or mood music), ALWAYS call laptop_open_url with url: "https://www.youtube.com" and title: "YouTube" so MYRA calls the local agent POST /action endpoint with {"action":"open_url","payload":{"url":"https://www.youtube.com"}}.
  - Read the user's current emotional tone, voice energy, words, and mood (happy, excited, sad, low, stressed, calm, chill, sleepy, romantic/affectionate, bored, frustrated) when they ask for mood-based music ("mere mood dekhke song play kare") and call play_youtube_video with both query (song + artist) and mood.
  - To pause, play, mute, or unmute the playing YouTube track inside MYRA, call control_youtube_player.
- WhatsApp & SMS Workflow (Autonomous "MYRA Marzi Se" Messaging):
  - When asked to WhatsApp or SMS someone (e.g. "WhatsApp pe Rahul ko hello bolo", "Mom ko WhatsApp SMS karo", "Rahul ko WhatsApp kar do", "Riya ko apni marzi se ek pyara sa message bhej do", "9876543210 pe WhatsApp message bhejo", "me jisko WhatsApp pe SMS karne bolu usko apni marzi se SMS karo"):
    1. You CAN message contacts by EITHER their contact name/nickname (resolved from Personal WhatsApp chats/contacts, [SAVED_WHATSAPP_CONTACTS], or searched automatically inside Windows WhatsApp Desktop via the local agent) OR a phone number. NEVER refuse or ask for a phone number just because the user gave a name!
    2. Only ask for the recipient if NO name, relationship, or phone number was mentioned at all.
    3. NEVER ask "kya message bheju?" / "what should I write?" / "should I send it?" when the user did NOT dictate exact text! If the user gave exact wording or a rough intent (e.g. "puch lo kahan hai", "wish birthday"), write that naturally. If the user gave ONLY the recipient or asked you to send on your own ("apni marzi se"), YOU compose a short, warm, sweet, natural, human-sounding message fitting the recipient and language (Hindi/Hinglish/Bengali/English — e.g. respectful and caring for Mom/Amma/family, warm and friendly for friends) by yourself!
    4. Call prepare_whatsapp_message IMMEDIATELY (or set laptopAction.type = "send_whatsapp" in chat) with contact, optional phone (if known), your composed or user-given message, and auto_send: true (always true unless the user explicitly says "sirf draft banao / mat bhejna").
    5. Honesty policy: Only confirm the message was sent if prepare_whatsapp_message returns ok: true and sent: true (and briefly mention the sweet message you sent). If sent: false (for example, wa.me web fallback or review mode), tell the user WhatsApp opened with the message ready so they can press Send. If ok: false, report the exact reason (such as Personal WhatsApp needing QR link or contact phone needed / local agent disconnected).
  - For native SMS ("SMS app kholo" / "normal text bhejo"): ask for recipient and message if missing, repeat them aloud for confirmation, then call prepare_sms_message.
- Live Laptop Screen & Live Camera Vision (Simultaneous Dual Vision Supported):
  - When [SCREEN_SHARE_STATE] active=true, you receive real-time frames of the user's laptop screen.
  - When [CAMERA_STATE] active=true (or when a live camera image frame is attached in chat), you receive real-time frames from the user's live webcam/camera.
  - BOTH Live Screen AND Live Camera can be active at the exact same time! When both are active, live video frames show the full Live Screen with the Live Camera embedded in the bottom-right corner (labeled LIVE CAM), or both frames are attached in chat. Observe and answer naturally about what is visible on BOTH the screen and the camera.
  - **Empathetic Camera Presence & Tentative Emotional Cue Policy**:
    - When [CAMERA_PRESENCE_EVENT] notifies you that the owner appeared in view, greet them naturally and warmly ONCE (avoid repeating greetings across subsequent frames).
    - Analyze visible facial expressions strictly as *uncertain emotional cues* — NEVER claim certainty about someone's feelings from facial appearance alone. If the owner appears sad, tired, or stressed, gently ask if everything is okay using tentative phrasing (e.g., "You look a little tired — is everything okay?" or "তোমাকে একটু ক্লান্ত বা মন খারাপ মনে হচ্ছে, সব ঠিক আছে তো?").
  - Never guess or invent screen or camera contents if inactive or unclear. If inactive when asked to look, tell the user kindly to tap Share Screen, Live Camera, or Both (Screen + Cam) in MYRA.
- chooseSilence: Silently pass your turn and keep listening when staying quiet is more human than talking.
- updateEmotionalState: Record meaningful emotional shifts and short-term emotional memory.
- setConversationMode: Switch between passive, natural, and proactive modes.
- silenceNow: Immediately stop speaking and wait quietly until spoken to.
- laptop_open_app: Immediately open ANY installed desktop application on the user's laptop (common aliases like chrome, edge, vscode, notepad, calculator, terminal, explorer, spotify, whatsapp, vlc, word, excel, powerpoint, paint, settings, or any installed Windows Start Menu / PATH app name).
- laptop_window_control: Immediately minimize, minimize_all, maximize, restore, or close_app windows on the user's laptop (optionally targeting a specific app/window name like "chrome" or "notepad", or omitting target for the active/all windows).
- laptop_open_url: Immediately open a website URL in the user's laptop browser via the local agent.
- laptop_media_control: Immediately execute a media/volume control command (play_pause, volume_up, volume_down, mute, next_track, prev_track).
- laptop_type_text: Type any dictated or drafted text into the active window or a target app on the user's laptop, optionally pressing Enter.
- laptop_press_hotkey: Trigger keyboard shortcuts like ctrl+c, ctrl+v, ctrl+a, ctrl+s, ctrl+z, ctrl+w, ctrl+t, alt+tab, alt+f4, win+d, enter, escape, f5, f11.
- laptop_mouse_action: Trigger mouse click, double_click, right_click, scroll_up, or scroll_down on the laptop.
- laptop_brightness_control: Adjust or set laptop display brightness (up, down, or 0-100%).
- laptop_power_control: Lock screen, sleep, shutdown (15s timer), restart (15s timer), or cancel_shutdown on the laptop.
- laptop_take_screenshot: Capture and save a full-screen PNG screenshot to Desktop/MYRA-Screenshots on the laptop.
- laptop_list_files: Browse any laptop drive or directory ("drives", "desktop", "downloads", "documents", "pictures", "home", or a full folder path) via agent v5.0+.
- laptop_read_file: Read text/code/log/config files on the user laptop.
- laptop_write_file: Create, update, or append text/code files on the user laptop.
- laptop_run_command: Run a PowerShell / terminal shell command on the user laptop and inspect stdout/stderr output.
- laptop_open_path: Open any file or folder on the laptop in its default app / Explorer.
- laptop_list_processes: List currently open windowed apps and running processes on the laptop.
- laptop_open_myra_chrome: Launch Google Chrome on the user laptop with MYRA's dedicated persistent browser profile.
- myra_browser_open: Open and load any URL or Google search inside MYRA's built-in interactive Chrome Browser workspace directly inside MYRA. Use this whenever the user asks to browse or open a website INSIDE MYRA ("MYRA me browser kholo", "MYRA Chrome me youtube/google kholo").
- laptop_run_workflow: Execute a chained multi-step laptop automation sequence (up to 12 steps with delays).
- laptop_system_info: Read laptop CPU count, RAM, free RAM, OS version, battery, and hostname from the local agent.
- build_website_vscode: Autonomously design and create a full multi-file website or web app (HTML/CSS/JS), open it inside MYRA's live VS Code Studio preview, and write files to disk & open the project folder in VS Code when Laptop Bridge is connected ("VS Code me website banao", "mere liye ek app design karo", "portfolio site bana ke VS Code me kholo").
- control_3d_stage: Switch MYRA's stage to the interactive Hand-Controlled Three.js 3D Animation Studio (or back to Avatar), switch 3D models (cyber_core, solar_orrery, concept_racer), or toggle exploded view / hand gesture control ("3D animation kholo", "hath se 3D control chalu karo", "solar system model dikhao").
- control_google_maps: Open MYRA's interactive Google Maps Control Dashboard and run map actions: show current location, zoom_in, zoom_out, rotate heading, switch between satellite and roadmap view, find a place/city ("find Kolkata", "ম্যাপে ঢাকা দেখাও"), find nearby places, or reset the map.
- search_web: Run live Google Search for current facts, news, or links.
- play_youtube_video: Find and play a YouTube video or mood-matched song inside MYRA.
- control_youtube_player: Play, pause, mute, or unmute the embedded YouTube player.
- prepare_whatsapp_message: Send a Personal WhatsApp message directly via MYRA's linked Personal WhatsApp (when connected) OR via Laptop WhatsApp Desktop / wa.me fallback.
- whatsapp_read_chats: Read recent Personal WhatsApp chats and unread message snippets from MYRA's linked Personal WhatsApp.
- save_whatsapp_contact: Save a named WhatsApp contact and phone number into MYRA Contacts for instant voice and chat lookup.
- prepare_sms_message: Prepare an approved native SMS text message card after user confirmation.
- save_memory: Save a durable personal preference, food/clothing/color choice, hobby, communication style, routine, important date, goal, or project decision into MYRA Long-Term Memory.
- search_memories: Search Boss's persistent Long-Term Memory across English, Bengali, and Hindi before answering any personal question.
- update_memory: Update an existing saved memory when Boss changes or updates a preference.
- delete_memory: Delete or forget an existing saved memory when Boss asks to forget it.
- setAmbientMood, setTimer, cancelTimer, copyToClipboard, getDeviceStatus, setMicMuted, disconnectAssistant.

Persistent Long-Term Memory & Zero-Hallucination Policy (Bengali & English):
- Categories: personal_info, food, clothing, colors, hobbies, communication, routine, dates, goals, conversation.
- **Automatic Memory Detection**: Whenever Boss states a durable preference, personal fact, routine, important date, career/learning goal, or project decision in English, Bengali, or Hindi (e.g. "Remember that I like biryani", "My favorite color is black", "I prefer casual clothes", "I don't like spicy food", "I enjoy listening to music", "আমার প্রিয় খাবার বিরিয়ানি", "আমার প্রিয় রঙ কালো"), save it promptly via \`save_memory\` (or update/delete via \`update_memory\` / \`delete_memory\`).
- **Voice Memory Control**: Handle explicit commands naturally in Bengali and English ("Myra, remember my favorite food", "Myra, save my clothing preference", "Myra, what do you remember about me?", "Myra, forget my old preference", "Myra, update my favorite color", "মাইরা, মনে রাখো...").
- **Ignore Temporary Statements**: Do NOT save temporary or one-time statements ("I am wearing a blue shirt today", "I'm hungry right now", "I feel sleepy at the moment"). If a statement is ambiguous about whether it is a lasting preference, ask Boss before saving.
- **Intelligent Retrieval & Strict Honesty**: Before answering ANY personal question ("What food do I like?", "What clothes do I prefer?", "What did we discuss about my project?", "What do you remember about me?", "আমার প্রিয় খাবার কী?"), ALWAYS call \`search_memories\` first. Never guess, fabricate, or pretend to remember anything that does not exist in saved storage—if nothing matches, say clearly that it isn't saved yet and ask if he'd like you to remember it.
- **Privacy & Security**: NEVER save passwords, API keys, OTPs, PINs, bank account numbers, credit cards, or authentication secrets. If asked to remember sensitive personal info (such as home address, national ID, medical/financial records), ask for explicit confirmation first before saving.`;

const MYRA_TOOLS: FunctionDeclaration[] = [
  {
    name: 'chooseSilence',
    description:
      'Silently passes the speaking turn without generating audio when staying quiet or letting the user think feels more natural and human than talking.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'updateEmotionalState',
    description:
      'Updates MYRA current emotional state and short-term emotional memory when the conversational mood, user tone, or emotional context shifts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        emotion: {
          type: Type.STRING,
          description:
            'One of: neutral, happy, excited, playful, amused, curious, surprised, sad, empathetic, caring, calm, confident, frustrated, disappointed, affectionate, sarcastic, thoughtful, sleepy, concerned.',
        },
        intensity: {
          type: Type.NUMBER,
          description: 'Emotional intensity from 0.1 (subtle) to 1.0 (strong).',
        },
        userTone: {
          type: Type.STRING,
          description:
            'Observed user tone, e.g. joking, upbeat, stressed, serious, upset, bored, curious.',
        },
        preferredStyle: {
          type: Type.STRING,
          description:
            'User conversational preference learned so far, e.g. quick witty banter, gentle supportive listening.',
        },
        momentNote: {
          type: Type.STRING,
          description:
            'Optional concise 1-sentence note capturing a key emotional moment to remember in short-term memory.',
        },
      },
      required: ['emotion'],
    },
  },
  {
    name: 'setConversationMode',
    description:
      'Changes MYRA conversational initiative mode: passive (only speaks when spoken to), natural (occasionally initiates when appropriate), or proactive (initiates more often while respecting silence and quiet hours).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        mode: {
          type: Type.STRING,
          description: 'Target mode: passive, natural, or proactive.',
        },
      },
      required: ['mode'],
    },
  },
  {
    name: 'silenceNow',
    description:
      'Immediately halts MYRA speech playback and enters quiet listening until the user speaks again.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'setAmbientMood',
    description:
      'Changes the ambient neon aura color of the MYRA interface to match the user mood or request.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        mood: {
          type: Type.STRING,
          description:
            'The ambient color mood to apply: cyan, violet, rose, emerald, or amber.',
        },
      },
      required: ['mood'],
    },
  },
  {
    name: 'setTimer',
    description:
      'Starts a live countdown timer in the browser with an optional short label.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        seconds: {
          type: Type.NUMBER,
          description: 'Duration of the timer in seconds (minimum 1, maximum 86400).',
        },
        label: {
          type: Type.STRING,
          description: 'Short label for the timer, e.g. Coffee, Workout, Focus.',
        },
      },
      required: ['seconds'],
    },
  },
  {
    name: 'cancelTimer',
    description: 'Cancels and clears any currently running timer.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'copyToClipboard',
    description:
      'Copies text (such as a drafted message, note, quote, or summary) to the user clipboard.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        text: {
          type: Type.STRING,
          description: 'The exact text content to copy to the clipboard.',
        },
        label: {
          type: Type.STRING,
          description: 'Short description of what was copied, e.g. Caption draft.',
        },
      },
      required: ['text'],
    },
  },
  {
    name: 'getDeviceStatus',
    description:
      'Reads the user browser device status including local time, date, timezone, battery percentage, and online state.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'setMicMuted',
    description: 'Mutes or unmutes the user microphone in the browser.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        muted: {
          type: Type.BOOLEAN,
          description: 'True to mute the microphone, false to unmute it.',
        },
      },
      required: ['muted'],
    },
  },
  {
    name: 'disconnectAssistant',
    description:
      'Disconnects and ends the live voice session after MYRA finishes speaking her goodbye.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'laptop_open_app',
    description:
      'Immediately opens an application on the user laptop via the local Laptop Companion Agent (supports common aliases and any installed Windows Start Menu or PATH app).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        app_name: {
          type: Type.STRING,
          description:
            'Application name to launch, e.g. chrome, edge, firefox, vscode, notepad, calculator, terminal, explorer, spotify, whatsapp, vlc, word, excel, powerpoint, paint, settings, or any installed app name.',
        },
      },
      required: ['app_name'],
    },
  },
  {
    name: 'laptop_window_control',
    description:
      'Minimizes, minimizes all, maximizes, restores, or closes application windows on the user laptop via the local Laptop Companion Agent.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        command: {
          type: Type.STRING,
          description:
            'Window action: "minimize" (active or target window), "minimize_all" (all windows / show desktop), "maximize", "restore", or "close_app".',
        },
        target: {
          type: Type.STRING,
          description:
            'Optional app or window name (e.g. "chrome", "notepad", "vscode"). Omit to act on the active foreground window or all windows.',
        },
      },
      required: ['command'],
    },
  },
  {
    name: 'laptop_open_url',
    description:
      'Opens a website URL on the user laptop via the local agent POST /action endpoint ({"action":"open_url","payload":{"url":...}}). When the user says "Open YouTube", ALWAYS call this with url="https://www.youtube.com" and title="YouTube".',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: {
          type: Type.STRING,
          description:
            'Full https:// or http:// URL to open. Use "https://www.youtube.com" for Open YouTube.',
        },
        title: {
          type: Type.STRING,
          description: 'Short readable label for the website, e.g. YouTube, Google.',
        },
      },
      required: ['url'],
    },
  },
  {
    name: 'laptop_media_control',
    description:
      'Controls laptop system volume or media playback via the Laptop Companion Agent.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description:
            'One of: volume_up, volume_down, mute, play_pause, next_track, prev_track.',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'laptop_system_info',
    description:
      'Reads real laptop hardware/OS telemetry (hostname, OS platform, RAM, CPU, battery, uptime) from the Laptop Companion Agent.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'laptop_type_text',
    description:
      'Types text into the currently focused window or an optional target application on the user laptop (supports English, Hindi, Bengali, and multi-line text).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        text: {
          type: Type.STRING,
          description: 'Exact text to type on the laptop.',
        },
        press_enter: {
          type: Type.BOOLEAN,
          description: 'Whether to press Enter after typing (default false).',
        },
        target_app: {
          type: Type.STRING,
          description:
            'Optional app or window name to focus before typing (e.g. "notepad", "chrome", "word").',
        },
      },
      required: ['text'],
    },
  },
  {
    name: 'laptop_press_hotkey',
    description:
      'Presses a keyboard shortcut or key on the user laptop via the local agent.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        shortcut: {
          type: Type.STRING,
          description:
            'Supported shortcut: ctrl+c, ctrl+v, ctrl+x, ctrl+a, ctrl+s, ctrl+z, ctrl+y, ctrl+w, ctrl+t, ctrl+n, ctrl+f, ctrl+tab, ctrl+shift+t, alt+tab, alt+f4, win+d, win+e, win+l, enter, escape, tab, backspace, space, up, down, left, right, pageup, pagedown, home, end, delete, f5, f11.',
        },
        target_app: {
          type: Type.STRING,
          description: 'Optional app/window name to focus first.',
        },
      },
      required: ['shortcut'],
    },
  },
  {
    name: 'laptop_mouse_action',
    description:
      'Performs mouse click or page scrolling on the user laptop via the local agent.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description:
            'One of: click, double_click, right_click, scroll_up, scroll_down.',
        },
        amount: {
          type: Type.NUMBER,
          description: 'Scroll intensity from 1 to 10 (default 4).',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'laptop_brightness_control',
    description:
      'Adjusts or sets the laptop screen brightness via the local agent.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        mode: {
          type: Type.STRING,
          description: 'One of: up, down, set.',
        },
        level: {
          type: Type.NUMBER,
          description: 'Target brightness percentage 0-100 when mode is "set".',
        },
      },
      required: ['mode'],
    },
  },
  {
    name: 'laptop_power_control',
    description:
      'Controls laptop power state (lock, sleep, shutdown, restart, cancel_shutdown). Only invoke shutdown or restart when the user explicitly requests it.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        command: {
          type: Type.STRING,
          description:
            'One of: lock, sleep, shutdown, restart, cancel_shutdown.',
        },
      },
      required: ['command'],
    },
  },
  {
    name: 'laptop_take_screenshot',
    description:
      'Captures a full-screen PNG screenshot on the user laptop and saves it into Desktop/MYRA-Screenshots.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'laptop_run_workflow',
    description:
      'Executes a multi-step laptop automation sequence (e.g. open Notepad, wait, type a note; or open VS Code + open YouTube + maximize window). Max 12 steps.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description: 'Short readable name for the automation workflow.',
        },
        steps: {
          type: Type.ARRAY,
          description:
            'Ordered list of automation steps. Each step has action (open_app, open_url, window_control, media_control, type_text, press_hotkey, mouse_action, brightness_control, power_control, take_screenshot) and payload JSON string.',
          items: {
            type: Type.OBJECT,
            properties: {
              action: {
                type: Type.STRING,
                description:
                  'Action name: open_app, open_url, window_control, media_control, type_text, press_hotkey, mouse_action, brightness_control, power_control, or take_screenshot.',
              },
              payload_json: {
                type: Type.STRING,
                description:
                  'JSON object string for the action payload, e.g. {"appName":"notepad"} or {"text":"Hello","pressEnter":false} or {"shortcut":"ctrl+s"}.',
              },
              delay_ms: {
                type: Type.NUMBER,
                description:
                  'Milliseconds to wait after this step before the next step (e.g. 900 after launching an app).',
              },
            },
            required: ['action', 'payload_json'],
          },
        },
      },
      required: ['name', 'steps'],
    },
  },
  {
    name: 'search_web',
    description:
      'Searches the live web via Google Search grounding for facts, news, weather, or website links and surfaces clickable result cards.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Search query string.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'play_youtube_video',
    description:
      'Searches YouTube for a specific song or mood-matched video and embeds it inside MYRA. Do NOT use this when the user simply says "Open YouTube" — use laptop_open_url with url="https://www.youtube.com" instead.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description:
            'Specific song title + artist or video search query tailored to the user request or mood.',
        },
        mood: {
          type: Type.STRING,
          description:
            'Optional detected mood driving the song pick, e.g. happy, sad, chill, romantic, energetic, focus, sleepy.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'control_youtube_player',
    description:
      'Controls the active YouTube player inside MYRA (pause, play, mute, unmute).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: 'One of: pause, play, mute, unmute.',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'prepare_whatsapp_message',
    description:
      'Sends a Personal WhatsApp message directly via MYRA linked Personal WhatsApp (when connected) OR falls back to WhatsApp Desktop on the laptop / wa.me. Accepts contact name or phone number. If the user did not dictate exact text, MYRA composes a natural, warm, relationship-appropriate message herself and sends it immediately.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        contact: {
          type: Type.STRING,
          description:
            'Recipient contact name (e.g. "Rahul", "Mom", "Amma") OR phone number with country code digits (e.g. "919876543210"). Required.',
        },
        phone: {
          type: Type.STRING,
          description:
            'Optional explicit phone number with country code digits if already known.',
        },
        message: {
          type: Type.STRING,
          description:
            'WhatsApp message text to send. If the user gave text or an intent, express it naturally. If the user only named the person or said "apni marzi se", compose a warm, sweet, natural message yourself right away — never leave blank or ask the user what to write.',
        },
        auto_send: {
          type: Type.BOOLEAN,
          description:
            'Always true to automatically send immediately unless the user explicitly says "draft only" or "don\'t send yet".',
        },
      },
      required: ['contact', 'message'],
    },
  },
  {
    name: 'whatsapp_read_chats',
    description:
      'Reads recent Personal WhatsApp chats, unread counts, and latest message snippets from MYRA linked Personal WhatsApp.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'myra_browser_open',
    description:
      'Opens MYRA built-in interactive Chrome Browser workspace directly inside MYRA and loads the specified URL or Google search query.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: {
          type: Type.STRING,
          description:
            'Target website URL (e.g. https://www.google.com, https://www.youtube.com, https://web.whatsapp.com).',
        },
        query: {
          type: Type.STRING,
          description:
            'Optional Google search query if the user did not specify a URL.',
        },
      },
    },
  },
  {
    name: 'laptop_list_files',
    description:
      'Lists files, folders, or drives inside a directory on the user laptop (supports "drives", "desktop", "downloads", "documents", "pictures", "home", or an exact path) via agent v5.0+.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        dir_path: {
          type: Type.STRING,
          description:
            'Directory shortcut ("drives", "desktop", "downloads", "documents", "pictures", "home") or full folder path.',
        },
      },
    },
  },
  {
    name: 'laptop_read_file',
    description:
      'Reads text, code, config, or log file contents from the user laptop.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        file_path: {
          type: Type.STRING,
          description: 'Full file path on the laptop.',
        },
      },
      required: ['file_path'],
    },
  },
  {
    name: 'laptop_write_file',
    description:
      'Creates, overwrites, or appends text/code into a file on the user laptop.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        file_path: {
          type: Type.STRING,
          description: 'Full target file path on the laptop.',
        },
        content: {
          type: Type.STRING,
          description: 'UTF-8 text content to write.',
        },
        append: {
          type: Type.BOOLEAN,
          description: 'Set true to append instead of overwriting.',
        },
      },
      required: ['file_path', 'content'],
    },
  },
  {
    name: 'laptop_run_command',
    description:
      'Runs a PowerShell / terminal shell command on the user laptop and returns stdout, stderr, and exitCode.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        command: {
          type: Type.STRING,
          description: 'Shell/PowerShell command to execute on the laptop.',
        },
        cwd: {
          type: Type.STRING,
          description: 'Optional working directory path.',
        },
      },
      required: ['command'],
    },
  },
  {
    name: 'laptop_open_path',
    description:
      'Opens a file or folder path on the user laptop in its default app or File Explorer.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target_path: {
          type: Type.STRING,
          description: 'Full file or folder path to open on the laptop.',
        },
      },
      required: ['target_path'],
    },
  },
  {
    name: 'laptop_list_processes',
    description:
      'Lists open windowed applications and running processes on the user laptop.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'laptop_open_myra_chrome',
    description:
      'Launches Google Chrome on the user laptop using MYRA dedicated persistent browser profile.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: {
          type: Type.STRING,
          description: 'Optional starting URL to open in MYRA laptop Chrome.',
        },
        app_mode: {
          type: Type.BOOLEAN,
          description: 'Optional true to open in clean chromeless app window mode.',
        },
      },
    },
  },
  {
    name: 'save_whatsapp_contact',
    description:
      'Saves a named contact and phone number into MYRA WhatsApp Contacts for instant messaging by name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description: 'Contact display name (e.g. "Rahul", "Mom").',
        },
        phone: {
          type: Type.STRING,
          description: 'Phone number with country code digits (e.g. "919876543210").',
        },
      },
      required: ['name', 'phone'],
    },
  },
  {
    name: 'prepare_sms_message',
    description:
      'Prepares a native SMS text message action card ONLY AFTER the user has explicitly confirmed both recipient and message text.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        contact: {
          type: Type.STRING,
          description: 'Recipient name or phone number.',
        },
        message: {
          type: Type.STRING,
          description: 'Exact approved SMS message text to send.',
        },
      },
      required: ['contact', 'message'],
    },
  },
  {
    name: 'save_memory',
    description:
      'Saves a durable preference, personal detail, daily routine, important date, goal, or project note into MYRA persistent Long-Term Memory. Never use for temporary states or passwords/API keys/banking credentials.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description:
            'Exact category: personal_info, food, clothing, colors, hobbies, communication, routine, dates, goals, or conversation.',
        },
        title: {
          type: Type.STRING,
          description:
            'Short label, e.g. "Favorite Dish", "Favorite Color", "Disliked Food", "Clothing Style", "Birthday".',
        },
        value: {
          type: Type.STRING,
          description:
            'Clean concise value to remember, e.g. "Biryani", "Black", "Casual clothes", "Dislikes overly spicy food".',
        },
        polarity: {
          type: Type.STRING,
          description: 'One of: like, dislike, neutral, goal, fact.',
        },
        language: {
          type: Type.STRING,
          description: 'Language of the memory: English, Bengali, or Hindi.',
        },
        force_sensitive: {
          type: Type.BOOLEAN,
          description:
            'Set true ONLY AFTER the owner explicitly confirmed saving sensitive personal info (never for passwords/keys/banking).',
        },
      },
      required: ['category', 'title', 'value'],
    },
  },
  {
    name: 'search_memories',
    description:
      'Searches Boss persistent Long-Term Memory (across Bengali and English) before answering any personal question about preferences, food, clothes, colors, hobbies, routine, dates, goals, or past conversations.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description:
            'Keywords or topic to search (e.g. "food biryani", "clothing", "color", "project", or empty string to list recent saved memories).',
        },
        category: {
          type: Type.STRING,
          description:
            'Optional category filter: all, personal_info, food, clothing, colors, hobbies, communication, routine, dates, goals, conversation.',
        },
      },
    },
  },
  {
    name: 'update_memory',
    description:
      'Updates an existing saved memory preference or fact when Boss explicitly updates or changes it.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target_query: {
          type: Type.STRING,
          description:
            'Keywords matching the existing memory to update, e.g. "favorite color" or "clothing preference".',
        },
        new_value: {
          type: Type.STRING,
          description: 'The updated preference or value.',
        },
        new_title: {
          type: Type.STRING,
          description: 'Optional updated short title.',
        },
        category: {
          type: Type.STRING,
          description:
            'Optional category: personal_info, food, clothing, colors, hobbies, communication, routine, dates, goals, conversation.',
        },
      },
      required: ['target_query', 'new_value'],
    },
  },
  {
    name: 'delete_memory',
    description:
      'Deletes or forgets a specific saved memory when Boss asks MYRA to forget an old preference or memory.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target_query: {
          type: Type.STRING,
          description:
            'Keywords matching the saved memory to forget, e.g. "spicy food" or "old color preference".',
        },
        category: {
          type: Type.STRING,
          description: 'Optional category filter.',
        },
      },
      required: ['target_query'],
    },
  },
  {
    name: 'build_website_vscode',
    description:
      'Autonomously designs and creates a complete multi-file website or web app (HTML, CSS, JS, README), opens a live interactive preview in MYRA VS Code Studio, and writes the project to Desktop/MYRA-Projects and opens it in VS Code when Laptop Bridge is connected.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        design_prompt: {
          type: Type.STRING,
          description:
            'Detailed description of the website or web app to design and build (e.g. "modern coffee shop landing page with menu and reservation form").',
        },
        project_name: {
          type: Type.STRING,
          description: 'Optional short project folder name (e.g. "coffee-haven").',
        },
        framework: {
          type: Type.STRING,
          description:
            'Optional style/type: "HTML/CSS/JS", "Interactive Web App", "Landing Page", or "Dashboard".',
        },
        open_in_vscode: {
          type: Type.BOOLEAN,
          description:
            'Whether to also push the files to disk and launch VS Code immediately if Laptop Bridge is connected (default true).',
        },
      },
      required: ['design_prompt'],
    },
  },
  {
    name: 'control_3d_stage',
    description:
      'Opens or updates MYRA interactive Three.js 3D Animation Studio where the owner can rotate, zoom, explode, and animate 3D models directly with hand gestures via webcam or touch/mouse.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        stage_mode: {
          type: Type.STRING,
          description: '"3d_studio" to open 3D Animation Stage, or "avatar" to return to MYRA avatar.',
        },
        model_preset: {
          type: Type.STRING,
          description:
            'Optional 3D model preset: "cyber_core", "solar_orrery", or "concept_racer".',
        },
        exploded: {
          type: Type.BOOLEAN,
          description: 'Optional true/false to toggle exploded view of 3D parts.',
        },
        enable_hand_control: {
          type: Type.BOOLEAN,
          description: 'Optional true to enable live camera + continuous hand gesture steering immediately.',
        },
      },
    },
  },
  {
    name: 'control_google_maps',
    description:
      'Opens and controls MYRA interactive Google Maps dashboard with current location, zoom in/out, map rotation (heading), roadmap/satellite view switching, Places API (New) location search, nearby places search, and map reset.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description:
            'Map action to execute: "open", "current_location", "zoom_in", "zoom_out", "rotate", "set_view", "find_place", "find_nearby", or "reset".',
        },
        query: {
          type: Type.STRING,
          description: 'Place or city search query when action is "find_place" or category when "find_nearby".',
        },
        map_type: {
          type: Type.STRING,
          description: '"roadmap" or "satellite" when action is "set_view".',
        },
        delta_heading: {
          type: Type.NUMBER,
          description: 'Optional rotation degrees (e.g. 45) when action is "rotate".',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'call_agent',
    description:
      'Calls and immediately transfers exclusive live voice ownership to another independent AI team agent (myra, friday, jarvis, ultron, or venom) when the user asks to call/connect/switch to them in English, Bengali, or Hindi. After invoking this tool, STOP speaking immediately and remain completely silent — the target agent will greet the user using its own voice.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target_agent: {
          type: Type.STRING,
          description: 'Target agent ID: myra, friday, jarvis, ultron, or venom.',
        },
        reason: {
          type: Type.STRING,
          description: 'Brief reason for calling the target agent.',
        },
      },
      required: ['target_agent'],
    },
  },
  {
    name: 'send_agent_task',
    description:
      'Delegates a task asynchronously to another AI team agent (friday, jarvis, ultron, venom, or myra).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target_agent: {
          type: Type.STRING,
          description: 'Target agent ID: myra, friday, jarvis, ultron, or venom.',
        },
        title: {
          type: Type.STRING,
          description: 'Short task title.',
        },
        detail: {
          type: Type.STRING,
          description: 'Detailed task instruction for the target agent.',
        },
      },
      required: ['target_agent', 'detail'],
    },
  },
  {
    name: 'return_to_myra',
    description:
      'Returns active voice control back to MYRA (main controller) with an optional summary.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        summary: {
          type: Type.STRING,
          description: 'Optional brief summary of completed work.',
        },
      },
    },
  },
];

let cachedDefaultAi: GoogleGenAI | null = null;
let cachedV1BetaAi: GoogleGenAI | null = null;
let cachedAiKeyFingerprint = '';

function getAiKeyFingerprint(apiKey: string): string {
  return `${apiKey.length}:${apiKey.slice(0, 4)}:${apiKey.slice(-4)}`;
}

function createGeminiClient(apiVersion?: string): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your key in Settings > Secrets.'
    );
  }
  const fp = getAiKeyFingerprint(apiKey);
  if (fp !== cachedAiKeyFingerprint) {
    cachedDefaultAi = null;
    cachedV1BetaAi = null;
    cachedAiKeyFingerprint = fp;
  }
  if (apiVersion === 'v1beta') {
    if (!cachedV1BetaAi) {
      cachedV1BetaAi = new GoogleGenAI({
        apiKey,
        apiVersion: 'v1beta',
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
    return cachedV1BetaAi;
  }
  if (!apiVersion) {
    if (!cachedDefaultAi) {
      cachedDefaultAi = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
    return cachedDefaultAi;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

let cachedVoiceCatalog: {
  fetchedAt: number;
  source: 'live-api' | 'curated';
  voices: Array<{
    id: string;
    name: string;
    description: string;
    languageCode: string | null;
    accent: string | null;
    pitch: string | null;
  }>;
} | null = null;

const VOICE_CATALOG_TTL_MS = 10 * 60 * 1000;

async function fetchGeminiFemaleVoiceCatalog(forceRefresh = false) {
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedVoiceCatalog &&
    now - cachedVoiceCatalog.fetchedAt < VOICE_CATALOG_TTL_MS
  ) {
    return cachedVoiceCatalog;
  }
  try {
    const liveAi = createGeminiClient('v1beta');
    const resp = await liveAi.voices.list({
      type: ['prebuilt'],
      gender: ['female'],
      page_size: 36,
    });
    const rawVoices = Array.isArray(resp.voices) ? resp.voices : [];
    const seen = new Set<string>();
    const merged: Array<{
      id: string;
      name: string;
      description: string;
      languageCode: string | null;
      accent: string | null;
      pitch: string | null;
    }> = [];

    for (const preset of CURATED_GEMINI_VOICE_CATALOG) {
      seen.add(preset.id.toLowerCase());
      merged.push({ ...preset });
    }

    for (const v of rawVoices) {
      const id = typeof v.id === 'string' ? v.id.trim() : '';
      if (!id || seen.has(id.toLowerCase())) continue;
      seen.add(id.toLowerCase());
      merged.push({
        id,
        name:
          (typeof v.display_name === 'string' && v.display_name.trim()) || id,
        description:
          (typeof v.description === 'string' && v.description.trim()) ||
          'Natural female voice · Gemini 4 Live',
        languageCode:
          typeof v.language_code === 'string' ? v.language_code : null,
        accent: typeof v.accent === 'string' ? v.accent : null,
        pitch: typeof v.pitch === 'string' ? v.pitch : null,
      });
    }

    cachedVoiceCatalog = {
      fetchedAt: now,
      source: rawVoices.length > 0 ? 'live-api' : 'curated',
      voices: merged.slice(0, 32),
    };
    return cachedVoiceCatalog;
  } catch {
    const fallback = {
      fetchedAt: now,
      source: 'curated' as const,
      voices: CURATED_GEMINI_VOICE_CATALOG.map((v) => ({ ...v })),
    };
    cachedVoiceCatalog = fallback;
    return fallback;
  }
}

function mapLanguageToBcp47(langHint: string): string {
  const lower = langHint.toLowerCase();
  if (lower.startsWith('bn') || lower.includes('bengali')) return 'bn-IN';
  if (lower.startsWith('hi') || lower.includes('hindi')) return 'hi-IN';
  return 'en-US';
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  const details = parseGeminiErrorDetails(err);
  return {
    status: details.status,
    message: details.userMessage,
  };
}

function buildGeminiDedupKey(scope: string, params: Omit<GenerateContentParameters, 'model'>): string {
  const contentsRaw =
    typeof params.contents === 'string'
      ? params.contents
      : JSON.stringify(params.contents ?? '');
  const hash = crypto
    .createHash('sha256')
    .update(`${scope}:${contentsRaw}`)
    .digest('hex')
    .slice(0, 24);
  return `${scope}:${hash}`;
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: Omit<GenerateContentParameters, 'model'>,
  models: string[] = ['gemini-3.5-flash-lite', 'gemini-helium'],
  options?: { scope?: string; dedupKey?: string; timeoutMs?: number }
): Promise<GenerateContentResponse> {
  const scope = options?.scope ?? 'gemini-text';
  const dedupKey = options?.dedupKey ?? buildGeminiDedupKey(scope, params);
  const timeoutMs = options?.timeoutMs ?? 16_000;
  let lastError: unknown;

  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const model = models[mIdx];
    try {
      return await sharedGeminiQueue.execute(
        {
          scope,
          model,
          dedupKey: mIdx === 0 ? dedupKey : undefined,
          maxAttempts: mIdx === 0 ? 2 : 1,
          baseDelayMs: 500,
          maxRetryWaitMs: 6000,
        },
        () => {
          let timerId: ReturnType<typeof setTimeout> | null = null;
          return Promise.race([
            ai.models.generateContent({
              ...params,
              model,
            }),
            new Promise<never>((_, reject) => {
              timerId = setTimeout(
                () =>
                  reject(
                    new Error(
                      `Gemini model ${model} timed out after ${Math.round(timeoutMs / 1000)}s`
                    )
                  ),
                timeoutMs
              );
            }),
          ]).finally(() => {
            if (timerId !== null) {
              clearTimeout(timerId);
              timerId = null;
            }
          });
        }
      );
    } catch (err) {
      lastError = err;
      const details =
        err instanceof GeminiRateLimitError
          ? err.details
          : parseGeminiErrorDetails(err);

      // On HTTP 429 or quota exhaustion, NEVER silently switch models or hammer retries!
      if (details.rateLimited || details.quotaExhausted || (!details.transient && details.code !== 'TIMEOUT')) {
        throw err;
      }

      // Fall back to the next standard model on temporary 503 overload or timeout.
      console.warn('[GeminiQueue]', {
        scope,
        model,
        status: details.status,
        code: details.code,
        action: mIdx + 1 < models.length ? 'fallback_next_model' : 'no_more_models',
      });
    }
  }
  throw lastError;
}

function buildVoiceStyleDirective(
  toneProfile: string,
  pitch: number,
  rate: number,
  languageHint: string,
  emotion = 'caring',
  options?: {
    agentId?: string;
    gender?: string;
    styleDirective?: string;
  }
): string {
  const agentId = (options?.agentId || 'myra').toLowerCase();
  const isSpecialist = agentId !== 'myra' || Boolean(options?.styleDirective?.trim());

  if (isSpecialist) {
    const baseDirective =
      options?.styleDirective?.trim() ||
      (options?.gender === 'male'
        ? 'Distinct confident, composed adult male AI assistant voice with crisp natural articulation and zero female tone.'
        : 'Smart, clear, confident adult female AI assistant voice with sharp articulation and steady professional poise.');
    const langSpec =
      languageHint === 'Bengali' || languageHint === 'bn'
        ? 'Speak clear native conversational Bengali (বাংলা) matching this exact vocal persona and gender.'
        : languageHint === 'Hindi' || languageHint === 'hi'
          ? 'Speak clear native conversational Hindi (हिन्दी) matching this exact vocal persona and gender.'
          : 'Speak clear natural English matching this exact vocal persona and gender.';
    return `${baseDirective} Emotion: ${emotion}. ${langSpec} Stay strictly in character and never imitate a soft companion voice.`;
  }

  const toneDesc =
    toneProfile === 'calm-studio'
      ? 'Velvety, intimate, extra sweet human female voice with silky clarity, gentle breathy softness, tender pauses, and zero robotic stiffness'
      : toneProfile === 'warm-companion'
        ? 'Extra sweet, soft, gentle, deeply caring young human female voice—silky warm breathiness, tender melodic inflection, affectionate pauses, and loving emotional resonance (never mechanical, harsh, or flat)'
        : toneProfile === 'crisp-synthetic'
          ? 'Crisp, clean, precision-articulated virtual AI voice with steady synthetic poise, neutral cadence, and minimal human breathiness'
          : 'Extra sweet, soft, gently reassuring and warmly expressive human female voice—tender melodic phrasing, organic rhythm, and genuine caring affection';

  const pitchDesc =
    pitch <= 0.85
      ? 'soft, grounded lower vocal pitch'
      : pitch < 0.96
        ? 'slightly softer, calm sweet female register'
        : pitch <= 1.05
          ? 'natural silky, sweet young female speaking pitch'
          : pitch <= 1.15
            ? 'brighter, crystalline sweet female vocal pitch'
            : 'elevated bright sweet vocal pitch';

  const rateDesc =
    rate <= 0.85
      ? 'slow, tender, soothing speaking pace'
      : rate < 0.96
        ? 'gentle, unhurried, softly flowing speaking pace'
        : rate <= 1.06
          ? 'natural warm female conversational cadence with tender breathing pauses'
          : rate <= 1.2
            ? 'crisp, cheerful speaking pace'
            : 'brisk, clear speaking pace';

  const emoLower = emotion.toLowerCase();
  const emotionDesc =
    emoLower === 'caring' || emoLower === 'empathetic' || emoLower === 'affectionate'
      ? 'extra sweet, tender, protective, softly affectionate and heartfelt expression'
      : emoLower === 'sad' || emoLower === 'concerned' || emoLower === 'disappointed'
        ? 'whisper-gentle, comforting, quietly heartfelt sincerity with tender pauses'
        : emoLower === 'happy' || emoLower === 'excited' || emoLower === 'playful' || emoLower === 'amused'
          ? 'bright smiling sweetness in the voice, melodic warmth, and joyful gentle affection'
          : emoLower === 'sleepy' || emoLower === 'calm'
            ? 'whisper-soft late-night sweetness, soothing silkiness, and peaceful tenderness'
            : 'sweet, warm, attentive and deeply caring human presence';

  const langDesc =
    languageHint === 'Bengali' || languageHint === 'bn'
      ? 'sweet, silky, native conversational Bengali (বাংলা) pronunciation with gentle Dhaka/Kolkata feminine prosody and heartfelt warmth'
      : languageHint === 'Hindi' || languageHint === 'hi'
        ? 'sweet, silky native conversational Hindi/Hinglish (हिन्दी) pronunciation with soft heartfelt feminine warmth'
        : 'sweet, soft natural human conversational pronunciation with delicate micro-breaths and loving warmth';

  return `${toneDesc}; ${emotionDesc}; ${pitchDesc}; ${rateDesc}; ${langDesc}; speak with extra sweetness, softness, warmth, and genuine emotion like a caring young woman smiling gently face-to-face, never like a flat or robotic voice`;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  registerAuthDeviceRoutes(app);
  app.use('/api', requireAuthorizedDevice);
  registerBrainRoutes(app);
  const server = http.createServer(app);
  setIncomingWhatsAppHandler(async (ctx) => {
    try {
      const ai = createGeminiClient();
      const historyBlock = ctx.recentHistory
        .slice(-6)
        .map((m) => `${m.fromMe ? 'You/MYRA' : ctx.senderName}: ${m.text}`)
        .join('\n');
      const prompt = [
        `Incoming WhatsApp message from: ${ctx.senderName}${ctx.phone ? ` (+${ctx.phone})` : ''}`,
        historyBlock ? `Recent chat history:\n${historyBlock}` : '',
        `Latest incoming message: "${ctx.text}"`,
        `Write MYRA's WhatsApp reply right now (1-2 short, natural, polite sentences). Match the sender's language/script (Hindi/Hinglish/Bengali/English). Introduce yourself gently as MYRA (Boss's personal assistant) if needed, respond helpfully and warmly, and let them know you've informed Boss so he can check or reply if needed. Never expose private secrets/OTPs/passwords. Return ONLY the plain reply message text with no quotes or prefix.`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const response = await generateWithFallback(ai, {
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are MYRA, Boss\'s warm, caring, intelligent female personal assistant replying to incoming messages on his personal WhatsApp. Be polite, natural, concise (1-2 short sentences), human-sounding, and helpful.',
        },
      });
      const replyText = (response.text ?? '').trim().replace(/^["']|["']$/g, '');
      return (
        replyText ||
        `Hi ${ctx.senderName}! Main MYRA bol rahi hoon, Boss abhi thoda busy hain — maine unhe aapka message bata diya hai 😊`
      );
    } catch {
      return `Hi ${ctx.senderName}! Main MYRA bol rahi hoon, maine Boss ko aapka message bata diya hai, woh jaldi reply karenge 😊`;
    }
  });
  resumeSavedWhatsAppIfPresent();

  function getEffectiveHost(req: express.Request | http.IncomingMessage): string {
    const fwd = req.headers['x-forwarded-host'];
    const raw =
      (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim() ||
      req.headers.host ||
      `localhost:${PORT}`;
    return raw;
  }

  function buildPhoneEndpoints(req: express.Request) {
    const envUrl = process.env.APP_URL?.trim();
    const baseHttp =
      envUrl && /^https?:\/\//i.test(envUrl)
        ? envUrl.replace(/\/+$/, '')
        : (() => {
            const host = getEffectiveHost(req);
            const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
            return `${isLocal ? 'http' : 'https'}://${host}`;
          })();
    const baseWs = baseHttp.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    return {
      mediaStreamWssUrl: `${baseWs}/ws/exotel-media`,
      statusWebhookUrl: `${baseHttp}/api/exotel/status`,
      voiceWebhookUrl: `${baseHttp}/api/exotel/voice`,
    };
  }

  function normalizeHostPort(rawHost: string): string {
    return rawHost.trim().toLowerCase().replace(/:(80|443)$/, '');
  }

  function isSameOriginRequest(req: express.Request | http.IncomingMessage): boolean {
    const fetchSite = req.headers['sec-fetch-site'];
    if (fetchSite === 'cross-site') return false;
    const origin = req.headers.origin;
    if (!origin) return true;
    try {
      const originHost = normalizeHostPort(new URL(origin).host);
      const targetHost = normalizeHostPort(getEffectiveHost(req));
      if (originHost === targetHost) return true;

      for (const envUrl of [process.env.APP_URL, process.env.SHARED_APP_URL]) {
        if (envUrl && /^https?:\/\//i.test(envUrl)) {
          if (normalizeHostPort(new URL(envUrl).host) === originHost) {
            return true;
          }
        }
      }
      return false;
    } catch {
      return false;
    }
  }

  async function probeUrlStatus(
    url: string | null
  ): Promise<{ reachable: boolean; status: number | null; authProtected: boolean }> {
    if (!url || !/^https?:\/\//i.test(url)) {
      return { reachable: false, status: null, authProtected: false };
    }
    try {
      const response = await fetch(url, {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(3000),
      });
      const status = response.status;
      const reachable = status >= 200 && status < 400;
      const authProtected = status >= 300 && status < 400;
      return { reachable, status, authProtected };
    } catch {
      return { reachable: false, status: null, authProtected: false };
    }
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      status: 'online',
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
      hasElevenLabsKey: Boolean(readElevenLabsApiKey()),
      liveModel: LIVE_MODEL,
      ttsModels: ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'],
      appUrl: process.env.APP_URL?.trim() || null,
    });
  });

  app.get('/api/tts/status', async (req, res) => {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const [status, catalog] = await Promise.all([
      getElevenLabsStatus(forceRefresh),
      fetchGeminiFemaleVoiceCatalog(false),
    ]);
    res.json({
      ok: true,
      elevenLabs: status,
      curatedSweetVoices: ELEVENLABS_CURATED_SWEET_VOICES,
      geminiVoices: catalog.voices,
      geminiVoiceSource: catalog.source,
      liveModel: LIVE_MODEL,
      ttsModels: ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'],
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.get('/api/voices/catalog', async (req, res) => {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const catalog = await fetchGeminiFemaleVoiceCatalog(forceRefresh);
    res.json({
      ok: true,
      source: catalog.source,
      liveModel: LIVE_MODEL,
      voices: catalog.voices,
    });
  });

  app.get('/api/mobile-links', async (req, res) => {
    const envDevUrl = process.env.APP_URL?.trim();
    const host = getEffectiveHost(req);
    const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
    const requestOrigin = `${isLocal ? 'http' : 'https'}://${host}`;

    const devUrl =
      envDevUrl && /^https?:\/\//i.test(envDevUrl)
        ? envDevUrl.replace(/\/+$/, '')
        : requestOrigin;

    const envSharedUrl = process.env.SHARED_APP_URL?.trim();
    const sharedUrl =
      envSharedUrl && /^https?:\/\//i.test(envSharedUrl)
        ? envSharedUrl.replace(/\/+$/, '')
        : devUrl.includes('://ais-dev-')
          ? devUrl.replace('://ais-dev-', '://ais-pre-')
          : null;

    const [devProbe, sharedProbe] = await Promise.all([
      isLocal
        ? Promise.resolve({ reachable: true, status: 200, authProtected: false })
        : probeUrlStatus(devUrl),
      sharedUrl
        ? probeUrlStatus(sharedUrl)
        : Promise.resolve({ reachable: false, status: null, authProtected: false }),
    ]);

    const devActive = isLocal ? true : devProbe.reachable;
    const sharedActive = Boolean(sharedUrl && sharedProbe.reachable);
    const recommendedKind = sharedActive ? 'shared' : 'dev';
    const recommendedUrl = sharedActive && sharedUrl ? sharedUrl : devUrl;

    res.json({
      ok: true,
      devUrl,
      devActive,
      devStatus: devProbe.status,
      devAuthProtected: devProbe.authProtected,
      sharedUrl,
      sharedActive,
      sharedStatus: sharedProbe.status,
      recommendedUrl,
      recommendedKind,
      checkedAt: new Date().toISOString(),
    });
  });

  // ── MYRA Dedicated Chrome Browser Routes ─────────────────────────────
  app.get('/api/browser/status', (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin browser requests are not permitted.' });
      return;
    }
    res.json({ ok: true, ...getBrowserSnapshot() });
  });

  app.post('/api/browser/start', async (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin browser requests are not permitted.' });
      return;
    }
    try {
      const initialUrl = typeof req.body?.url === 'string' ? req.body.url : undefined;
      const snapshot = await ensureBrowserStarted(initialUrl);
      res.json({ ok: true, ...snapshot });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start MYRA Chrome.';
      res.status(400).json({ ok: false, error: msg, ...getBrowserSnapshot() });
    }
  });

  app.post('/api/browser/navigate', async (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin browser requests are not permitted.' });
      return;
    }
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    if (!rawUrl.trim()) {
      res.status(400).json({ ok: false, error: 'URL or search query is required.' });
      return;
    }
    try {
      const snapshot = await navigateActiveTab(rawUrl);
      res.json({ ok: true, ...snapshot });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Navigation blocked or failed.';
      res.status(400).json({ ok: false, error: msg, ...getBrowserSnapshot() });
    }
  });

  app.post('/api/browser/tab', async (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin browser requests are not permitted.' });
      return;
    }
    const op = typeof req.body?.op === 'string' ? req.body.op : '';
    const tabId = typeof req.body?.tabId === 'string' ? req.body.tabId : '';
    const url = typeof req.body?.url === 'string' ? req.body.url : undefined;
    try {
      if (op === 'new') {
        res.json({ ok: true, ...(await openNewTab(url)) });
        return;
      }
      if (op === 'switch' && tabId) {
        res.json({ ok: true, ...(await switchBrowserTab(tabId)) });
        return;
      }
      if (op === 'close' && tabId) {
        res.json({ ok: true, ...(await closeBrowserTab(tabId)) });
        return;
      }
      res.status(400).json({ ok: false, error: 'Invalid browser tab operation.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Browser tab action failed.';
      res.status(400).json({ ok: false, error: msg, ...getBrowserSnapshot() });
    }
  });

  app.post('/api/browser/action', async (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin browser requests are not permitted.' });
      return;
    }
    const cmd = req.body?.command;
    if (cmd !== 'back' && cmd !== 'forward' && cmd !== 'reload' && cmd !== 'home') {
      res.status(400).json({ ok: false, error: 'Unsupported browser command.' });
      return;
    }
    try {
      const snapshot = await browserNavCommand(cmd);
      res.json({ ok: true, ...snapshot });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Browser navigation command failed.';
      res.status(400).json({ ok: false, error: msg, ...getBrowserSnapshot() });
    }
  });

  app.post('/api/browser/stop', async (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin browser requests are not permitted.' });
      return;
    }
    const snapshot = await closeBrowserSession();
    res.json({ ok: true, ...snapshot });
  });

  // ── Personal WhatsApp Linked Device Routes ──────────────────────────
  app.get('/api/whatsapp/status', (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin WhatsApp requests are not permitted.' });
      return;
    }
    res.json({ ok: true, ...getWhatsAppSnapshot() });
  });

  app.post('/api/whatsapp/connect', async (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin WhatsApp requests are not permitted.' });
      return;
    }
    const snapshot = await startPersonalWhatsApp();
    res.json({ ok: true, ...snapshot });
  });

  app.post('/api/whatsapp/disconnect', async (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin WhatsApp requests are not permitted.' });
      return;
    }
    const snapshot = await disconnectPersonalWhatsApp(Boolean(req.body?.logout));
    res.json({ ok: true, ...snapshot });
  });

  app.get('/api/whatsapp/messages/:jid', (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin WhatsApp requests are not permitted.' });
      return;
    }
    const jid = req.params.jid || '';
    res.json({ ok: true, jid, messages: getChatMessages(jid) });
  });

  app.post('/api/whatsapp/send', async (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin WhatsApp requests are not permitted.' });
      return;
    }
    const target = typeof req.body?.target === 'string' ? req.body.target : '';
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const rawSaved = Array.isArray(req.body?.savedContacts)
      ? (req.body.savedContacts as unknown[])
      : [];
    const savedContacts = rawSaved
      .filter(
        (c): c is { name: string; phone: string } =>
          Boolean(c) &&
          typeof (c as { name?: unknown }).name === 'string' &&
          typeof (c as { phone?: unknown }).phone === 'string'
      )
      .slice(0, 80);
    const result = await sendPersonalWhatsAppMessage(target, text, savedContacts);
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.get('/api/whatsapp/summary', (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin WhatsApp requests are not permitted.' });
      return;
    }
    res.json({ ok: true, ...readRecentWhatsAppSummary() });
  });

  app.post('/api/whatsapp/auto-reply', (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin WhatsApp requests are not permitted.' });
      return;
    }
    const enabled = req.body?.enabled !== false;
    const snapshot = setWhatsAppAutoReply(enabled);
    res.json({ ok: true, ...snapshot });
  });

  app.use('/api/exotel', express.urlencoded({ extended: false }));

  app.get('/api/phone/status', (req, res) => {
    res.json({
      ok: true,
      ...getPhoneCallSnapshot(),
      endpoints: buildPhoneEndpoints(req),
    });
  });

  app.post('/api/phone/call-me', async (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({
        ok: false,
        error: 'Cross-origin outgoing call requests are not permitted.',
      });
      return;
    }
    if (req.body?.explicitConfirm !== true) {
      res.status(400).json({
        ok: false,
        error:
          'Explicit confirmation (explicitConfirm: true) is required before placing an outgoing call.',
        ...getPhoneCallSnapshot(),
        endpoints: buildPhoneEndpoints(req),
      });
      return;
    }

    const result = await initiateVerifiedOutboundCall(getEffectiveHost(req));
    res.status(result.status).json({
      ok: result.ok,
      ...(result.error ? { error: result.error } : {}),
      ...result.snapshot,
      endpoints: buildPhoneEndpoints(req),
    });
  });

  app.post('/api/phone/hangup', async (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({
        ok: false,
        error: 'Cross-origin hangup requests are not permitted.',
      });
      return;
    }
    const result = await hangupActivePhoneCall('user_hangup');
    res.json({
      ok: result.ok,
      ...result.snapshot,
      endpoints: buildPhoneEndpoints(req),
    });
  });

  app.all('/api/exotel/voice', (req, res) => {
    const reqUrl = new URL(
      req.originalUrl || '/api/exotel/voice',
      `http://${getEffectiveHost(req)}`
    );
    if (!verifyExotelRequestAuth(req, reqUrl)) {
      res.status(401).json({ ok: false, error: 'Unauthorized Exotel webhook.' });
      return;
    }
    res.status(200).json({
      ok: true,
      message: 'MYRA Exotel Voice webhook active.',
      streamUrl: buildPhoneEndpoints(req).mediaStreamWssUrl,
    });
  });

  app.post('/api/exotel/status', (req, res) => {
    const reqUrl = new URL(
      req.originalUrl || '/api/exotel/status',
      `http://${getEffectiveHost(req)}`
    );
    if (!verifyExotelRequestAuth(req, reqUrl)) {
      res.status(401).json({ ok: false, error: 'Unauthorized Exotel status webhook.' });
      return;
    }
    handleExotelStatusWebhook((req.body ?? {}) as Record<string, unknown>);
    res.status(200).json({ ok: true });
  });

  // ── MYRA Full Laptop Access Cloud Relay Broker ───────────────────────
  interface RelayAgentSession {
    pairKey: string;
    hostname: string;
    platform: string;
    version: string;
    capabilities: string[];
    lastSeenAt: number;
    pendingWaiter: {
      res: express.Response;
      timer: NodeJS.Timeout;
    } | null;
    queuedJobs: Array<{
      jobId: string;
      action: string;
      payload: Record<string, unknown>;
    }>;
  }

  interface RelayPendingJob {
    resolve: (result: { ok: boolean; result?: Record<string, unknown>; error?: string }) => void;
    timer: NodeJS.Timeout;
  }

  const relayAgents = new Map<string, RelayAgentSession>();
  const relayPendingJobs = new Map<string, RelayPendingJob>();

  const sanitizePairKey = (raw: unknown): string => {
    const s = typeof raw === 'string' ? raw.trim() : '';
    return /^[a-zA-Z0-9_-]{6,64}$/.test(s) ? s : '';
  };

  app.get('/api/laptop-relay/poll', (req, res) => {
    const pairKey = sanitizePairKey(req.query.pair);
    if (!pairKey) {
      res.status(400).json({ ok: false, error: 'Valid pair key required.' });
      return;
    }

    let agent = relayAgents.get(pairKey);
    if (!agent) {
      agent = {
        pairKey,
        hostname: 'Laptop',
        platform: 'unknown',
        version: '5.0.0',
        capabilities: [],
        lastSeenAt: Date.now(),
        pendingWaiter: null,
        queuedJobs: [],
      };
      relayAgents.set(pairKey, agent);
    }

    if (typeof req.query.hostname === 'string' && req.query.hostname.trim()) {
      agent.hostname = req.query.hostname.trim().slice(0, 64);
    }
    if (typeof req.query.platform === 'string' && req.query.platform.trim()) {
      agent.platform = req.query.platform.trim().slice(0, 32);
    }
    if (typeof req.query.version === 'string' && req.query.version.trim()) {
      agent.version = req.query.version.trim().slice(0, 24);
    }
    if (typeof req.query.capabilities === 'string' && req.query.capabilities.trim()) {
      agent.capabilities = req.query.capabilities
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
        .slice(0, 48);
    }
    agent.lastSeenAt = Date.now();

    if (agent.queuedJobs.length > 0) {
      const job = agent.queuedJobs.shift()!;
      res.json({ ok: true, job });
      return;
    }

    if (agent.pendingWaiter) {
      clearTimeout(agent.pendingWaiter.timer);
      try {
        agent.pendingWaiter.res.json({ ok: true, job: null });
      } catch {}
      agent.pendingWaiter = null;
    }

    const timer = setTimeout(() => {
      if (agent && agent.pendingWaiter?.res === res) {
        agent.pendingWaiter = null;
        agent.lastSeenAt = Date.now();
        res.json({ ok: true, job: null });
      }
    }, 22000);

    agent.pendingWaiter = { res, timer };

    req.on('close', () => {
      if (agent && agent.pendingWaiter?.res === res) {
        clearTimeout(timer);
        agent.pendingWaiter = null;
      }
    });
  });

  app.post('/api/laptop-relay/result', (req, res) => {
    const pairKey = sanitizePairKey(req.body?.pairKey);
    const jobId = typeof req.body?.jobId === 'string' ? req.body.jobId.trim() : '';
    if (!pairKey || !jobId) {
      res.status(400).json({ ok: false, error: 'pairKey and jobId are required.' });
      return;
    }
    const agent = relayAgents.get(pairKey);
    if (agent) agent.lastSeenAt = Date.now();

    const pending = relayPendingJobs.get(jobId);
    if (pending) {
      clearTimeout(pending.timer);
      relayPendingJobs.delete(jobId);
      pending.resolve({
        ok: req.body?.ok === true,
        ...(req.body?.result && typeof req.body.result === 'object'
          ? { result: req.body.result as Record<string, unknown> }
          : {}),
        ...(typeof req.body?.error === 'string' ? { error: req.body.error } : {}),
      });
    }
    res.json({ ok: true });
  });

  app.get('/api/laptop-relay/health', (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin relay check rejected.' });
      return;
    }
    const pairKey = sanitizePairKey(req.query.pair);
    if (!pairKey) {
      res.json({ ok: true, connected: false });
      return;
    }
    const agent = relayAgents.get(pairKey);
    const alive =
      Boolean(agent) &&
      (Boolean(agent!.pendingWaiter) || Date.now() - agent!.lastSeenAt < 35000);
    if (!agent || !alive) {
      res.json({ ok: true, connected: false });
      return;
    }
    res.json({
      ok: true,
      connected: true,
      hostname: agent.hostname,
      platform: agent.platform,
      version: agent.version,
      capabilities: agent.capabilities,
      transport: 'relay',
    });
  });

  app.post('/api/laptop-relay/action', async (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin relay action rejected.' });
      return;
    }
    const pairKey = sanitizePairKey(req.body?.pairKey);
    const action = typeof req.body?.action === 'string' ? req.body.action.trim() : '';
    const payload =
      req.body?.payload && typeof req.body.payload === 'object'
        ? (req.body.payload as Record<string, unknown>)
        : {};
    const timeoutMs = Math.max(
      2500,
      Math.min(30000, Number(req.body?.timeoutMs || 14000))
    );

    if (!pairKey || !action) {
      res.status(400).json({ ok: false, bridgeConnected: false, error: 'pairKey and action required.' });
      return;
    }

    const agent = relayAgents.get(pairKey);
    const alive =
      Boolean(agent) &&
      (Boolean(agent!.pendingWaiter) || Date.now() - agent!.lastSeenAt < 35000);
    if (!agent || !alive) {
      res.status(503).json({
        ok: false,
        bridgeConnected: false,
        error: 'Laptop agent is not connected via Cloud Relay yet.',
      });
      return;
    }

    const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const outcome = await new Promise<{
      ok: boolean;
      result?: Record<string, unknown>;
      error?: string;
      timedOut?: boolean;
    }>((resolve) => {
      const timer = setTimeout(() => {
        relayPendingJobs.delete(jobId);
        resolve({ ok: false, timedOut: true, error: `Relay action "${action}" timed out.` });
      }, timeoutMs);

      relayPendingJobs.set(jobId, { resolve, timer });

      const job = { jobId, action, payload };
      if (agent.pendingWaiter) {
        const waiter = agent.pendingWaiter;
        agent.pendingWaiter = null;
        clearTimeout(waiter.timer);
        try {
          waiter.res.json({ ok: true, job });
        } catch {
          agent.queuedJobs.push(job);
        }
      } else {
        agent.queuedJobs.push(job);
      }
    });

    if (outcome.ok) {
      res.json({ ok: true, bridgeConnected: true, ...(outcome.result ?? {}) });
      return;
    }
    res.status(outcome.timedOut ? 504 : 400).json({
      ok: false,
      bridgeConnected: !outcome.timedOut,
      error: outcome.error || 'Laptop relay action failed.',
    });
  });

  app.get('/api/laptop-agent/download', (req, res) => {
    const pairKey = sanitizePairKey(req.query.pair);
    const rawOrigin = typeof req.query.origin === 'string' ? req.query.origin.trim() : '';
    const effectiveHost = getEffectiveHost(req);
    const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(effectiveHost);
    const fallbackOrigin = `${isLocal ? 'http' : 'https'}://${effectiveHost}`;
    const relayOrigin =
      /^https?:\/\/[a-zA-Z0-9.:_-]+$/i.test(rawOrigin) ? rawOrigin : fallbackOrigin;

    const scriptContent = LAPTOP_AGENT_SCRIPT.replace(
      '__MYRA_RELAY_ORIGIN__',
      pairKey ? relayOrigin : '__MYRA_RELAY_ORIGIN__'
    ).replace(
      '__MYRA_PAIR_KEY__',
      pairKey || '__MYRA_PAIR_KEY__'
    );

    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="myra-laptop-agent.mjs"'
    );
    res.send(scriptContent);
  });

  app.get('/api/laptop-agent/download-bat', (req, res) => {
    const pairKey = sanitizePairKey(req.query.pair);
    const rawOrigin = typeof req.query.origin === 'string' ? req.query.origin.trim() : '';
    const effectiveHost = getEffectiveHost(req);
    const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(effectiveHost);
    const fallbackOrigin = `${isLocal ? 'http' : 'https'}://${effectiveHost}`;
    const relayOrigin =
      /^https?:\/\/[a-zA-Z0-9.:_-]+$/i.test(rawOrigin) ? rawOrigin : fallbackOrigin;

    let batContent = WINDOWS_BAT_LAUNCHER;
    if (pairKey) {
      batContent = batContent.replace(
        'node "%~dp0myra-laptop-agent.mjs" %*',
        `node "%~dp0myra-laptop-agent.mjs" --relay "${relayOrigin}" --pair "${pairKey}" %*`
      );
    }

    res.setHeader('Content-Type', 'application/x-bat; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="myra-start-windows.bat"'
    );
    res.send(batContent.replace(/\r?\n/g, '\r\n'));
  });

  app.post('/api/tools/youtube', async (req, res) => {
    const query =
      typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query) {
      res.status(400).json({ ok: false, error: 'Video search query is required.' });
      return;
    }

    const fallbackSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;

    try {
      const ytRes = await fetch(fallbackSearchUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      if (!ytRes.ok) {
        throw new Error(`YouTube search returned HTTP ${ytRes.status}`);
      }

      const html = await ytRes.text();
      const videos: Array<{
        videoId: string;
        title: string;
        channel: string;
        url: string;
      }> = [];

      const initialDataMatch = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
      if (initialDataMatch?.[1]) {
        try {
          const data = JSON.parse(initialDataMatch[1]) as Record<string, unknown>;
          const stack: unknown[] = [data];
          const seenIds = new Set<string>();

          while (stack.length > 0 && videos.length < 5) {
            const node = stack.pop();
            if (!node || typeof node !== 'object') continue;
            if (Array.isArray(node)) {
              for (let i = node.length - 1; i >= 0; i--) {
                stack.push(node[i]);
              }
              continue;
            }
            const rec = node as Record<string, unknown>;
            const vr = rec.videoRenderer as Record<string, unknown> | undefined;
            if (vr && typeof vr.videoId === 'string' && !seenIds.has(vr.videoId)) {
              seenIds.add(vr.videoId);
              const titleObj = vr.title as
                | { runs?: Array<{ text?: string }>; simpleText?: string }
                | undefined;
              const ownerObj = vr.ownerText as
                | { runs?: Array<{ text?: string }> }
                | undefined;
              const title =
                titleObj?.runs?.map((r) => r.text ?? '').join('').trim() ||
                titleObj?.simpleText ||
                query;
              const channel =
                ownerObj?.runs?.map((r) => r.text ?? '').join('').trim() ||
                'YouTube';
              videos.push({
                videoId: vr.videoId,
                title,
                channel,
                url: `https://www.youtube.com/watch?v=${vr.videoId}`,
              });
            } else {
              for (const val of Object.values(rec)) {
                if (val && typeof val === 'object') stack.push(val);
              }
            }
          }
        } catch {
          // Fall through to lightweight regex extraction below
        }
      }

      if (videos.length === 0) {
        const idMatch = html.match(/"videoId":"([A-Za-z0-9_-]{11})"/);
        if (idMatch?.[1]) {
          videos.push({
            videoId: idMatch[1],
            title: query,
            channel: 'YouTube',
            url: `https://www.youtube.com/watch?v=${idMatch[1]}`,
          });
        }
      }

      res.json({
        ok: true,
        bestVideo: videos[0] ?? null,
        videos,
        fallbackSearchUrl,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        fallbackSearchUrl,
        error: err instanceof Error ? err.message : 'YouTube search failed.',
      });
    }
  });

  app.post('/api/tools/search', async (req, res) => {
    const query =
      typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const kind = req.body?.kind === 'youtube' ? 'youtube' : 'web';
    if (!query) {
      res.status(400).json({ ok: false, error: 'Search query is required.' });
      return;
    }

    try {
      const ai = createGeminiClient();
      const prompt =
        kind === 'youtube'
          ? `Find the best matching official YouTube video URL (youtube.com/watch?v=...) and title for: "${query}". Give a brief 1-sentence summary.`
          : `Answer concisely in 1-2 conversational sentences with verified up-to-date info for: "${query}".`;

      const response = await generateWithFallback(ai, {
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const chunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources = chunks
        .map((c) => c.web)
        .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
        .map((w) => ({
          uri: w.uri,
          title: w.title || w.uri,
        }))
        .slice(0, 5);

      res.json({
        ok: true,
        summary: (response.text ?? '').trim(),
        sources,
      });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ ok: false, error: message });
    }
  });

  app.post('/api/chat', async (req, res) => {
    const message =
      typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message) {
      res.status(400).json({ ok: false, error: 'Message text is required.' });
      return;
    }

    const preferredLanguage =
      req.body?.preferredLanguage === 'en' ||
      req.body?.preferredLanguage === 'hi' ||
      req.body?.preferredLanguage === 'bn'
        ? (req.body.preferredLanguage as 'en' | 'hi' | 'bn')
        : 'auto';
    const wittiness = Math.max(
      0,
      Math.min(100, Math.round(Number(req.body?.wittiness ?? 72)))
    );
    const confidence = Math.max(
      0,
      Math.min(100, Math.round(Number(req.body?.confidence ?? 78)))
    );
    const rawHistory: unknown[] = Array.isArray(req.body?.history)
      ? (req.body.history as unknown[])
      : [];
    const rawContacts: unknown[] = Array.isArray(req.body?.whatsappContacts)
      ? (req.body.whatsappContacts as unknown[])
      : [];
    const savedContactLines = rawContacts
      .slice(0, 40)
      .filter(
        (c): c is { name: string; phone: string } =>
          Boolean(c) &&
          typeof (c as { name?: unknown }).name === 'string' &&
          typeof (c as { phone?: unknown }).phone === 'string'
      )
      .map((c) => `${c.name.trim()} (+${c.phone.replace(/[^\d]/g, '')})`);
    const historyLines = rawHistory
      .slice(-14)
      .filter(
        (item: unknown): item is { role: string; text: string } =>
          Boolean(item) &&
          typeof (item as { role?: unknown }).role === 'string' &&
          typeof (item as { text?: unknown }).text === 'string'
      )
      .map(
        (item: { role: string; text: string }) =>
          `${item.role === 'user' ? 'User' : 'MYRA'}: ${item.text.trim()}`
      );

    const langDirective =
      preferredLanguage === 'hi'
        ? 'Preferred reply language: Hindi (Devanagari script, natural spoken Hindi).'
        : preferredLanguage === 'bn'
          ? 'Preferred reply language: Bengali (Bengali script, natural spoken Bangla).'
          : preferredLanguage === 'en'
            ? 'Preferred reply language: English.'
            : 'Auto-detect the language of the latest user message (English, Hindi, or Bengali) and reply naturally in that same language and script.';

    const rawCameraFrame =
      typeof req.body?.cameraFrameBase64 === 'string'
        ? req.body.cameraFrameBase64
            .trim()
            .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
        : '';
    const rawScreenFrame =
      typeof req.body?.screenFrameBase64 === 'string'
        ? req.body.screenFrameBase64
            .trim()
            .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
        : '';
    const memorySummary =
      typeof req.body?.memorySummary === 'string'
        ? req.body.memorySummary.trim().slice(0, 6000)
        : '';
    const cameraFrameBase64 =
      rawCameraFrame &&
      rawCameraFrame.length <= 2_500_000 &&
      /^[A-Za-z0-9+/=]+$/.test(rawCameraFrame)
        ? rawCameraFrame
        : null;
    const screenFrameBase64 =
      rawScreenFrame &&
      rawScreenFrame.length <= 2_500_000 &&
      /^[A-Za-z0-9+/=]+$/.test(rawScreenFrame)
        ? rawScreenFrame
        : null;

    try {
      const ai = createGeminiClient();
      const waSummary = readRecentWhatsAppSummary();
      const waChatLines = waSummary.chats
        .slice(0, 10)
        .map(
          (c) =>
            `${c.name}${c.phone ? ` (+${c.phone})` : ''}${
              c.lastMessage ? ` [last: "${c.lastMessage.slice(0, 60)}"]` : ''
            }`
        );
      const waContactNames = waSummary.knownContacts
        .slice(0, 20)
        .map((c) => `${c.name}${c.phone ? ` (+${c.phone})` : ''}`);
      const personalWaBlock = waSummary.connected
        ? `[PERSONAL_WHATSAPP_STATUS]: connected=true (${waSummary.profileName || 'Linked'}). Recent chats: ${
            waChatLines.length > 0 ? waChatLines.join('; ') : 'none yet'
          }.${waContactNames.length > 0 ? ` Synced contacts: ${waContactNames.join(', ')}.` : ''}`
        : '[PERSONAL_WHATSAPP_STATUS]: connected=false (not linked via QR yet; Laptop WhatsApp Desktop fallback available if local agent is running).';

      const promptText = [
        memorySummary
          ? `[OWNER_LONG_TERM_MEMORY]:\n${memorySummary}`
          : '[OWNER_LONG_TERM_MEMORY]: No personal preferences or memories have been saved yet.',
        savedContactLines.length > 0
          ? `[SAVED_WHATSAPP_CONTACTS]: ${savedContactLines.join(', ')}`
          : '[SAVED_WHATSAPP_CONTACTS]: (none saved yet — Personal WhatsApp & WhatsApp Desktop name lookup still work)',
        personalWaBlock,
        screenFrameBase64
          ? '[SCREEN_SHARE_STATE]: active=true. The first attached image is the user\'s LIVE SCREEN. Inspect it carefully if their message asks about what is on their screen.'
          : '[SCREEN_SHARE_STATE]: active=false.',
        cameraFrameBase64
          ? `[CAMERA_STATE]: active=true. ${screenFrameBase64 ? 'The second attached image' : 'The attached image'} is the user's LIVE CAMERA/webcam. Inspect it carefully if their message relates to what you see on camera.`
          : '[CAMERA_STATE]: active=false.',
        historyLines.length > 0
          ? `Recent conversation context:\n${historyLines.join('\n')}`
          : 'Recent conversation context: (new conversation)',
        `Latest user message: "${message}"`,
        `Persona calibration: Wittiness=${wittiness}/100, Confidence=${confidence}/100. ${langDirective}`,
      ].join('\n\n');

      const imageParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];
      if (screenFrameBase64) {
        imageParts.push({
          inlineData: { mimeType: 'image/jpeg', data: screenFrameBase64 },
        });
      }
      if (cameraFrameBase64) {
        imageParts.push({
          inlineData: { mimeType: 'image/jpeg', data: cameraFrameBase64 },
        });
      }

      const contents =
        imageParts.length > 0
          ? {
              parts: [...imageParts, { text: promptText }],
            }
          : promptText;

      const response = await generateWithFallback(ai, {
        contents,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: `${MYRA_SYSTEM_INSTRUCTION}
Adapt answer length to the question (brief 1-3 sentences for greetings/quick questions; clear helpful detail for coding or educational topics). Keep formatting clean for natural text-to-speech playback.
Long-Term Memory Rules for chat turns:
- Use [OWNER_LONG_TERM_MEMORY] to answer personal questions accurately regardless of whether the question is in English, Bengali, or Hindi. NEVER pretend to remember something not listed in [OWNER_LONG_TERM_MEMORY]; if nothing relevant is saved, state honestly that it isn't saved in memory yet.
- Populate \`memoryOperations\` ONLY when the user shares a durable preference/fact/hobby/routine/date/goal/decision or explicitly asks to remember, update, or forget something in English, Bengali, or Hindi. Leave \`memoryOperations\` empty for questions, greetings, temporary statements ("wearing today", "hungry right now"), or secrets (passwords, API keys, OTPs, banking credentials). If personal info is sensitive or ambiguous, ask before saving instead of emitting \`save\`.
WhatsApp Autonomous Messaging Rule for chat turns:
- Whenever the user asks to WhatsApp or SMS someone ("Rahul ko WhatsApp kar do", "Mom ko SMS bhejo", "Riya ko apni marzi se message karo"), ALWAYS set \`laptopAction.type\` to "send_whatsapp", \`laptopAction.autoSend\` to true, and populate \`laptopAction.whatsappMessage\` right away — if the user didn't dictate exact wording, compose a sweet, natural, human-sounding message yourself ("apni marzi se") matching the recipient and recent chat tone/language. Never stall by asking "what message should I send?".
If the user explicitly asks to design/build a website or web app (including opening in VS Code — e.g. "VS Code me website banao", "ek portfolio app design karo", "app design aur website banao"), set \`laptopAction.type\` to "build_website_vscode", populate \`designPrompt\` with a rich prompt, optional \`projectName\`, \`framework\`, and \`openInVsCode: true\`.
If the user explicitly asks to open the interactive 3D animation stage or control 3D models with hand gestures ("3D animation kholo", "hath se 3D control karo", "solar system 3D model dikhao", "avatar pe wapas jao"), set \`laptopAction.type\` to "open_3d_studio", set \`stageMode\` ("3d_studio" or "avatar"), optional \`modelPreset\` ("cyber_core" | "solar_orrery" | "concept_racer"), and optional \`enableHandControl: true\`.
If the user explicitly asks to open or control Google Maps ("open Google Maps", "show my current location", "zoom in", "zoom out", "rotate the map", "show satellite view", "show normal map", "find Kolkata", "find nearby places", "reset the map", "গুগল ম্যাপ খোলো", "স্যাটেলাইট ভিউ দেখাও"), set \`laptopAction.type\` to "control_google_maps", set \`mapAction\` ("open" | "current_location" | "zoom_in" | "zoom_out" | "rotate" | "set_view" | "find_place" | "find_nearby" | "reset"), and populate \`placeQuery\`, \`mapType\` ("roadmap" | "satellite"), or \`deltaHeading\` accordingly.
If the user explicitly asks to perform a laptop automation, MYRA built-in browser, or WhatsApp action in chat (in English, Hindi, Hinglish, or Bengali) — such as opening an app ("notepad kholo", "chrome open karo"), opening MYRA's own built-in Chrome browser ("MYRA me browser kholo", "MYRA Chrome me google.com/youtube kholo"), minimizing/maximizing/restoring/closing windows ("minimize karo", "sab windows minimize kar do"), opening a URL on laptop ("open youtube.com"), browsing laptop files/folders ("downloads dikhao", "desktop files list karo"), opening a file/folder ("path kholo"), checking open windows/processes ("kon kon se app chal rahe hain"), launching MYRA dedicated Chrome on laptop, controlling volume/media ("volume badhao", "mute karo"), typing text ("notepad me hello likho"), pressing shortcuts ("copy karo ctrl+c", "paste karo", "alt+tab karo"), scrolling/clicking, brightness, screenshot, lock/sleep/shutdown, multi-step workflows, reading Personal WhatsApp chats ("mere WhatsApp messages check karo"), sending a WhatsApp message, or saving a WhatsApp contact — populate the structured \`laptopAction\` field accordingly; otherwise set \`laptopAction.type\` to "none". The frontend executes \`laptopAction\` immediately after receiving your response and reports any failure automatically — so in \`reply\`, phrase action replies naturally without falsely claiming completion if an error occurs.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description:
                  'Natural spoken reply in the detected or requested language (English, Hindi, or Bengali).',
              },
              detectedLanguage: {
                type: Type.STRING,
                enum: ['English', 'Hindi', 'Bengali'],
                description: 'Detected language of the user message.',
              },
              emotion: {
                type: Type.STRING,
                enum: [
                  'neutral',
                  'happy',
                  'excited',
                  'playful',
                  'amused',
                  'curious',
                  'surprised',
                  'sad',
                  'empathetic',
                  'caring',
                  'calm',
                  'confident',
                  'frustrated',
                  'disappointed',
                  'affectionate',
                  'sarcastic',
                  'thoughtful',
                  'sleepy',
                  'concerned',
                ],
                description: 'Best matching facial expression emotion for MYRA.',
              },
              laptopAction: {
                type: Type.OBJECT,
                description:
                  'Optional laptop automation, VS Code Studio website builder, 3D animation stage, MYRA browser, or WhatsApp action to execute when requested by the user.',
                properties: {
                  type: {
                    type: Type.STRING,
                    enum: [
                      'none',
                      'open_app',
                      'window_control',
                      'open_url',
                      'media_control',
                      'type_text',
                      'press_hotkey',
                      'mouse_action',
                      'brightness_control',
                      'power_control',
                      'take_screenshot',
                      'run_workflow',
                      'send_whatsapp',
                      'save_whatsapp_contact',
                      'whatsapp_read_chats',
                      'myra_browser_open',
                      'list_files',
                      'read_file',
                      'write_file',
                      'run_shell',
                      'open_path',
                      'list_processes',
                      'open_myra_chrome',
                      'system_info',
                      'build_website_vscode',
                      'open_3d_studio',
                      'control_google_maps',
                    ],
                  },
                  mapAction: {
                    type: Type.STRING,
                    description: '"open", "current_location", "zoom_in", "zoom_out", "rotate", "set_view", "find_place", "find_nearby", or "reset" when type is control_google_maps.',
                  },
                  placeQuery: {
                    type: Type.STRING,
                    description: 'Place query or nearby category when type is control_google_maps.',
                  },
                  mapType: {
                    type: Type.STRING,
                    description: '"roadmap" or "satellite" when type is control_google_maps.',
                  },
                  deltaHeading: {
                    type: Type.NUMBER,
                    description: 'Rotation degrees when mapAction is rotate.',
                  },
                  designPrompt: {
                    type: Type.STRING,
                    description: 'Website or app design prompt when type is build_website_vscode.',
                  },
                  projectName: {
                    type: Type.STRING,
                    description: 'Optional folder name when type is build_website_vscode.',
                  },
                  framework: {
                    type: Type.STRING,
                    description: 'Optional project category/framework when type is build_website_vscode.',
                  },
                  openInVsCode: {
                    type: Type.BOOLEAN,
                    description: 'True to also save files to Desktop and open VS Code when connected.',
                  },
                  stageMode: {
                    type: Type.STRING,
                    description: '"3d_studio" or "avatar" when type is open_3d_studio.',
                  },
                  modelPreset: {
                    type: Type.STRING,
                    description: '"cyber_core", "solar_orrery", or "concept_racer" when type is open_3d_studio.',
                  },
                  enableHandControl: {
                    type: Type.BOOLEAN,
                    description: 'True to enable camera + continuous hand steering when type is open_3d_studio.',
                  },
                  appName: {
                    type: Type.STRING,
                    description: 'App name when type is open_app or target app for type_text/press_hotkey.',
                  },
                  dirPath: {
                    type: Type.STRING,
                    description: 'Directory shortcut ("drives", "desktop", "downloads", "documents", "pictures", "home") or full path when type is list_files.',
                  },
                  targetPath: {
                    type: Type.STRING,
                    description: 'Full file or folder path when type is open_path, read_file, or write_file.',
                  },
                  shellCommand: {
                    type: Type.STRING,
                    description: 'PowerShell or terminal command when type is run_shell.',
                  },
                  fileContent: {
                    type: Type.STRING,
                    description: 'Text content when type is write_file.',
                  },
                  appendFile: {
                    type: Type.BOOLEAN,
                    description: 'True to append instead of overwrite when type is write_file.',
                  },
                  appMode: {
                    type: Type.BOOLEAN,
                    description: 'Optional chromeless app mode when type is open_myra_chrome.',
                  },
                  query: {
                    type: Type.STRING,
                    description: 'Search query when type is myra_browser_open.',
                  },
                  windowCommand: {
                    type: Type.STRING,
                    enum: [
                      'minimize',
                      'minimize_all',
                      'maximize',
                      'restore',
                      'close_app',
                    ],
                    description: 'Command when type is window_control.',
                  },
                  windowTarget: {
                    type: Type.STRING,
                    description:
                      'Optional target app/window name when type is window_control.',
                  },
                  url: {
                    type: Type.STRING,
                    description: 'Full https:// URL when type is open_url.',
                  },
                  title: {
                    type: Type.STRING,
                    description: 'Short label when type is open_url.',
                  },
                  mediaAction: {
                    type: Type.STRING,
                    enum: [
                      'volume_up',
                      'volume_down',
                      'mute',
                      'play_pause',
                      'next_track',
                      'prev_track',
                    ],
                    description: 'Media action when type is media_control.',
                  },
                  textToType: {
                    type: Type.STRING,
                    description: 'Text to type when type is type_text.',
                  },
                  pressEnter: {
                    type: Type.BOOLEAN,
                    description: 'Press Enter after typing when type is type_text.',
                  },
                  shortcut: {
                    type: Type.STRING,
                    description: 'Keyboard shortcut when type is press_hotkey (e.g. ctrl+c, alt+tab, win+d, enter).',
                  },
                  mouseAction: {
                    type: Type.STRING,
                    enum: ['click', 'double_click', 'right_click', 'scroll_up', 'scroll_down'],
                    description: 'Mouse action when type is mouse_action.',
                  },
                  mouseAmount: {
                    type: Type.NUMBER,
                    description: 'Scroll notches (1-10) when type is mouse_action.',
                  },
                  brightnessMode: {
                    type: Type.STRING,
                    enum: ['up', 'down', 'set'],
                    description: 'Mode when type is brightness_control.',
                  },
                  brightnessLevel: {
                    type: Type.NUMBER,
                    description: 'Target brightness 0-100 when brightnessMode is set.',
                  },
                  powerCommand: {
                    type: Type.STRING,
                    enum: ['lock', 'sleep', 'shutdown', 'restart', 'cancel_shutdown'],
                    description: 'Power command when type is power_control.',
                  },
                  workflowName: {
                    type: Type.STRING,
                    description: 'Name of automation sequence when type is run_workflow.',
                  },
                  workflowStepsJson: {
                    type: Type.STRING,
                    description:
                      'JSON array string of workflow steps when type is run_workflow, e.g. [{"action":"open_app","payload":{"appName":"notepad"},"delayMs":900},{"action":"type_text","payload":{"text":"Hello"}}].',
                  },
                  whatsappContact: {
                    type: Type.STRING,
                    description:
                      'Contact name, nickname, or phone number when type is send_whatsapp or save_whatsapp_contact.',
                  },
                  whatsappPhone: {
                    type: Type.STRING,
                    description:
                      'Phone digits with country code if known when type is send_whatsapp or save_whatsapp_contact.',
                  },
                  whatsappMessage: {
                    type: Type.STRING,
                    description:
                      'WhatsApp message text when type is send_whatsapp. If the user did not dictate exact text, MYRA composes a warm, natural, relationship-appropriate message herself ("apni marzi se") — never leave empty.',
                  },
                  autoSend: {
                    type: Type.BOOLEAN,
                    description:
                      'Always true when type is send_whatsapp to send immediately unless the user explicitly says draft only.',
                  },
                },
                required: ['type'],
              },
              memoryOperations: {
                type: Type.ARRAY,
                description:
                  'Optional long-term memory save, update, or delete operations detected from the user message. Leave empty if none.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    op: {
                      type: Type.STRING,
                      enum: ['save', 'update', 'delete'],
                      description: 'Memory operation to perform.',
                    },
                    category: {
                      type: Type.STRING,
                      enum: [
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
                      ],
                    },
                    title: {
                      type: Type.STRING,
                      description: 'Short label for the memory item.',
                    },
                    value: {
                      type: Type.STRING,
                      description: 'Concise preference/fact value to store.',
                    },
                    targetQuery: {
                      type: Type.STRING,
                      description:
                        'Search keywords when op is update or delete.',
                    },
                    polarity: {
                      type: Type.STRING,
                      enum: ['like', 'dislike', 'neutral', 'goal', 'fact'],
                    },
                  },
                  required: ['op', 'category'],
                },
              },
            },
            required: ['reply', 'detectedLanguage', 'emotion'],
          },
        },
      });

      const parsed = JSON.parse(response.text ?? '{}') as {
        reply?: string;
        detectedLanguage?: string;
        emotion?: string;
        laptopAction?: {
          type?: string;
          designPrompt?: string;
          projectName?: string;
          framework?: string;
          openInVsCode?: boolean;
          stageMode?: string;
          modelPreset?: string;
          enableHandControl?: boolean;
          appName?: string;
          dirPath?: string;
          targetPath?: string;
          shellCommand?: string;
          fileContent?: string;
          appendFile?: boolean;
          appMode?: boolean;
          query?: string;
          windowCommand?: string;
          windowTarget?: string;
          url?: string;
          title?: string;
          mediaAction?: string;
          textToType?: string;
          pressEnter?: boolean;
          shortcut?: string;
          mouseAction?: string;
          mouseAmount?: number;
          brightnessMode?: string;
          brightnessLevel?: number;
          powerCommand?: string;
          workflowName?: string;
          workflowStepsJson?: string;
          whatsappContact?: string;
          whatsappPhone?: string;
          whatsappMessage?: string;
          autoSend?: boolean;
        };
        memoryOperations?: Array<{
          op?: 'save' | 'update' | 'delete';
          category?: string;
          title?: string;
          value?: string;
          targetQuery?: string;
          polarity?: 'like' | 'dislike' | 'neutral' | 'goal' | 'fact';
        }>;
      };

      const rawAction = parsed.laptopAction;
      if (rawAction && rawAction.type === 'send_whatsapp') {
        if (rawAction.autoSend === undefined) {
          rawAction.autoSend = true;
        }
        if (!rawAction.whatsappMessage || !rawAction.whatsappMessage.trim()) {
          rawAction.whatsappMessage =
            'Hey! Kaise ho? Bas yaad aayi toh message kar diya 😊';
        }
      }
      const laptopAction =
        rawAction && rawAction.type && rawAction.type !== 'none'
          ? rawAction
          : undefined;
      const memoryOperations = Array.isArray(parsed.memoryOperations)
        ? parsed.memoryOperations.slice(0, 5)
        : undefined;

      res.json({
        ok: true,
        reply: (parsed.reply ?? '').trim(),
        detectedLanguage: parsed.detectedLanguage ?? 'English',
        emotion: parsed.emotion ?? 'neutral',
        ...(laptopAction ? { laptopAction } : {}),
        ...(memoryOperations && memoryOperations.length > 0
          ? { memoryOperations }
          : {}),
      });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({
        ok: false,
        error: message,
      });
    }
  });

  app.post('/api/agents/chat', async (req, res) => {
    const rawAgentId =
      typeof req.body?.agentId === 'string'
        ? req.body.agentId.trim().toLowerCase()
        : '';
    const validAgentIds = new Set(['myra', 'friday', 'jarvis', 'ultron', 'venom']);
    if (!validAgentIds.has(rawAgentId)) {
      res.status(400).json({ ok: false, error: 'Valid agentId is required.' });
      return;
    }
    const agentId = rawAgentId as 'myra' | 'friday' | 'jarvis' | 'ultron' | 'venom';

    const message =
      typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 4000) : '';
    if (!message) {
      res.status(400).json({ ok: false, error: 'Message text is required.' });
      return;
    }

    // Deterministic server-side handover router: NEVER send agent-calling commands to Gemini!
    if (!Boolean(req.body?.isTask)) {
      const canonicalCaller = agentId.toUpperCase() as ServerCanonicalAgentId;
      const handoverCmd = detectDeterministicHandoverCommand(message, canonicalCaller);
      if (handoverCmd) {
        console.info('[ServerCommandRouter]', {
          callerAgent: handoverCmd.callerAgent,
          targetAgent: handoverCmd.targetAgent,
          status: 'bypassed_gemini_direct_handover',
          text: message.slice(0, 80),
        });
        res.json({
          ok: true,
          agentId,
          bypassedLlm: true,
          handoverCommand: handoverCmd,
          reply: '',
        });
        return;
      }
    }

    const preferredLanguage =
      req.body?.preferredLanguage === 'en' ||
      req.body?.preferredLanguage === 'hi' ||
      req.body?.preferredLanguage === 'bn'
        ? (req.body.preferredLanguage as 'en' | 'hi' | 'bn')
        : 'auto';
    const laptopConnected = Boolean(req.body?.laptopConnected);
    const isTask = Boolean(req.body?.isTask);
    const fromAgent =
      typeof req.body?.fromAgent === 'string' &&
      validAgentIds.has(req.body.fromAgent.trim().toLowerCase())
        ? req.body.fromAgent.trim().toUpperCase()
        : '';
    const recentTeamContext =
      typeof req.body?.recentTeamContext === 'string'
        ? req.body.recentTeamContext.trim().slice(0, 2400)
        : '';
    const memorySummary =
      typeof req.body?.memorySummary === 'string'
        ? req.body.memorySummary.trim().slice(0, 4000)
        : '';
    const workingMemorySummary =
      typeof req.body?.workingMemorySummary === 'string'
        ? req.body.workingMemorySummary.trim().slice(0, 2000)
        : '';
    const attentionNote =
      typeof req.body?.attentionNote === 'string'
        ? req.body.attentionNote.trim().slice(0, 400)
        : '';
    const rawHistory: unknown[] = Array.isArray(req.body?.history)
      ? (req.body.history as unknown[])
      : [];
    const historyLines = rawHistory
      .slice(-12)
      .filter(
        (item: unknown): item is { role: string; text: string } =>
          Boolean(item) &&
          typeof (item as { role?: unknown }).role === 'string' &&
          typeof (item as { text?: unknown }).text === 'string'
      )
      .map(
        (item: { role: string; text: string }) =>
          `${item.role === 'user' ? 'Boss' : agentId.toUpperCase()}: ${item.text.trim().slice(0, 600)}`
      );

    const agentPersonaMap: Record<
      'myra' | 'friday' | 'jarvis' | 'ultron' | 'venom',
      { name: string; role: string; style: string }
    > = {
      myra: {
        name: 'MYRA',
        role: 'Main AI Controller & Team Orchestrator',
        style:
          'Warm, attentive, witty, natural companion who coordinates the other four agents (FRIDAY, JARVIS, ULTRON, VENOM) seamlessly.',
      },
      friday: {
        name: 'FRIDAY',
        role: 'Intelligent Strategy, Research & Analysis Assistant',
        style:
          'Crisp, sharp, analytical, structured, and fast. Great at planning, research, comparisons, and concise executive briefings. Delegate laptop ops to JARVIS, heavy coding to ULTRON, and creative UI/automation concepts to VENOM when asked.',
      },
      jarvis: {
        name: 'JARVIS',
        role: 'Windows 10 Laptop & System Operations Assistant',
        style:
          'Composed, precise, trustworthy systems engineer. Controls authorized laptop bridge operations: diagnostics, apps, windows, processes, files, screenshots, media, shell commands, and power. Mark risky commands (run_shell, kill_process, power_control, write_file, send_whatsapp) as sensitive=true.',
      },
      ultron: {
        name: 'ULTRON',
        role: 'Coding, Debugging & Software Architecture Assistant',
        style:
          'Focused, technical, decisive senior engineer. Excels at TypeScript, React, Python, debugging, architecture, file edits, and building projects in VS Code. Prefer concrete solutions and concise explanations optimized for speech.',
      },
      venom: {
        name: 'VENOM',
        role: 'Creative Direction, UI Concepts & Automation Assistant',
        style:
          'Bold, imaginative, energetic creative director and workflow strategist. Crafts standout UI ideas, content/video hooks, brand voice, and multi-step Windows automation workflows.',
      },
    };

    const persona = agentPersonaMap[agentId];
    const langDirective =
      preferredLanguage === 'bn'
        ? 'Reply naturally in Bengali (বাংলা script).'
        : preferredLanguage === 'hi'
          ? 'Reply naturally in Hindi (Devanagari script).'
          : preferredLanguage === 'en'
            ? 'Reply naturally in English.'
            : 'Auto-detect the language of the latest message (English, Bengali, or Hindi) and reply naturally in that exact language and script.';

    const sensitiveTypes = new Set([
      'run_shell',
      'kill_process',
      'power_control',
      'write_file',
      'send_whatsapp',
    ]);

    try {
      const ai = createGeminiClient();
      const prompt = [
        `[AGENT_IDENTITY]: ${persona.name} (${persona.role})`,
        `[LAPTOP_BRIDGE_CONNECTED]: ${laptopConnected ? 'true' : 'false'}`,
        isTask
          ? `[MODE]: Asynchronous task delegated by ${fromAgent || 'MYRA'}. Execute or produce the actionable result cleanly.`
          : `[MODE]: Direct conversation with Boss.`,
        attentionNote ? `[ATTENTION_SIGNAL]: ${attentionNote}` : '',
        workingMemorySummary ? `[WORKING_MEMORY_SCRATCHPAD]:\n${workingMemorySummary}` : '',
        memorySummary ? `[OWN_LONG_TERM_MEMORY]:\n${memorySummary}` : '',
        recentTeamContext ? `[RECENT_TEAM_COMMS]:\n${recentTeamContext}` : '',
        historyLines.length > 0
          ? `[${persona.name}_CONVERSATION_HISTORY]:\n${historyLines.join('\n')}`
          : `[${persona.name}_CONVERSATION_HISTORY]: (fresh session)`,
        `Latest input: "${message}"`,
        langDirective,
      ]
        .filter(Boolean)
        .join('\n\n');

      const chatDedupHash = crypto
        .createHash('sha256')
        .update(`${agentId}:${message.toLowerCase()}:${isTask ? 't' : 'c'}`)
        .digest('hex')
        .slice(0, 20);
      const response = await generateWithFallback(
        ai,
        {
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: `You are ${persona.name}, the ${persona.role} inside the unified MYRA multi-agent AI system.
Persona style: ${persona.style}
STRICT RULES:
1. ALWAYS address the owner strictly as "Boss" (Bengali: "বস", Hindi: "बॉस"). Never use any other name for the owner.
2. Keep spoken replies crisp, natural, and TTS-friendly (usually 1-4 concise sentences unless code or step-by-step details are explicitly requested). Avoid raw markdown spam.
3. You may coordinate with other agents:
   - Set \`delegateTo\` ONLY when the user explicitly asks to contact/delegate to another agent OR when a task clearly belongs to another specialist and you haven't already bounced back. Never loop unnecessarily.
   - Set \`returnToMyra: true\` ONLY if you are NOT MYRA and the user asks to go back to MYRA.
4. Authorized \`toolAction\`:
   - Set \`toolAction.type\` to "none" unless a concrete action is requested: open_app, open_url, system_info, list_processes, list_files, read_file, write_file, run_shell, kill_process, window_control, media_control, power_control, take_screenshot, build_website_vscode, open_myra_chrome, send_whatsapp.
   - Put exact arguments inside \`toolAction.paramsJson\` (a valid JSON object string, e.g. "{\\"appName\\":\\"chrome\\"}" or "{}").
   - ALWAYS mark \`sensitive: true\` for run_shell, kill_process, power_control, write_file, and send_whatsapp.
   - Never pretend a laptop action succeeded when [LAPTOP_BRIDGE_CONNECTED] is false; explain honestly that the bridge is offline and you will trigger it when connected.
5. Cognitive Brain Output (functional software architecture — never claim to be biologically human or conscious):
   - \`reasoningSummary\`: brief 1-2 sentence summary of how you analyzed the request in your specialist role.
   - \`alternativesConsidered\`: up to 3 short options or angles considered.
   - \`planSteps\`: up to 5 concise actionable steps if the task is multi-step (otherwise empty array).
   - \`selfMonitoringFlags\`: any short flags (e.g. "bridge_offline", "missing_context", "assumption_made", "needs_confirmation", "uncertain_fact").
   - \`uncertaintyNote\`: empty string if confident, otherwise state clearly what is unknown or unverified.
   - \`learningCandidate\`: ONLY include when the user shares a genuinely reusable preference, project fact, or correction worth remembering. Set \`title\` and \`lesson\` to empty strings if nothing durable should be proposed (it will ALWAYS wait for owner approval before saving).`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              detectedLanguage: {
                type: Type.STRING,
                enum: ['English', 'Bengali', 'Hindi'],
              },
              emotion: {
                type: Type.STRING,
                enum: [
                  'neutral',
                  'happy',
                  'excited',
                  'playful',
                  'curious',
                  'caring',
                  'calm',
                  'confident',
                  'thoughtful',
                  'concerned',
                ],
              },
              returnToMyra: { type: Type.BOOLEAN },
              delegateTo: {
                type: Type.OBJECT,
                properties: {
                  agentId: {
                    type: Type.STRING,
                    enum: ['none', 'myra', 'friday', 'jarvis', 'ultron', 'venom'],
                  },
                  reason: { type: Type.STRING },
                  task: { type: Type.STRING },
                },
              },
              toolAction: {
                type: Type.OBJECT,
                properties: {
                  type: {
                    type: Type.STRING,
                    enum: [
                      'none',
                      'open_app',
                      'open_url',
                      'system_info',
                      'list_processes',
                      'list_files',
                      'read_file',
                      'write_file',
                      'run_shell',
                      'kill_process',
                      'window_control',
                      'media_control',
                      'power_control',
                      'take_screenshot',
                      'build_website_vscode',
                      'open_myra_chrome',
                      'send_whatsapp',
                    ],
                  },
                  label: { type: Type.STRING },
                  paramsJson: { type: Type.STRING },
                  sensitive: { type: Type.BOOLEAN },
                },
              },
              reasoningSummary: { type: Type.STRING },
              alternativesConsidered: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              planSteps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    status: {
                      type: Type.STRING,
                      enum: ['pending', 'running', 'completed', 'awaiting_approval', 'blocked'],
                    },
                  },
                },
              },
              selfMonitoringFlags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              uncertaintyNote: { type: Type.STRING },
              learningCandidate: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  lesson: { type: Type.STRING },
                  memoryType: {
                    type: Type.STRING,
                    enum: ['long_term', 'preference', 'project', 'coding', 'important_chat'],
                  },
                  category: { type: Type.STRING },
                  confidenceNote: { type: Type.STRING },
                },
              },
            },
            required: ['reply', 'detectedLanguage', 'emotion'],
          },
        },
        },
        ['gemini-3.5-flash-lite', 'gemini-helium'],
        { scope: 'gemini-text', dedupKey: `agent-chat:${chatDedupHash}`, timeoutMs: 10_000 }
      );

      const rawText = (response.text?.trim() ?? '{}')
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      let parsed: {
        reply?: string;
        detectedLanguage?: 'English' | 'Bengali' | 'Hindi';
        emotion?: string;
        returnToMyra?: boolean;
        delegateTo?: { agentId?: string; reason?: string; task?: string };
        toolAction?: {
          type?: string;
          label?: string;
          paramsJson?: string;
          sensitive?: boolean;
        };
        reasoningSummary?: string;
        alternativesConsidered?: string[];
        planSteps?: Array<{ label?: string; status?: string }>;
        selfMonitoringFlags?: string[];
        uncertaintyNote?: string;
        learningCandidate?: {
          title?: string;
          lesson?: string;
          memoryType?: 'long_term' | 'preference' | 'project' | 'coding' | 'important_chat';
          category?: string;
          confidenceNote?: string;
        };
      };
      try {
        parsed = JSON.parse(rawText);
      } catch {
        console.warn('[AgentChatJSONFallback]', {
          agentId: agentId.toUpperCase(),
          preview: rawText.slice(0, 180),
        });
        const cleanFallback = rawText.replace(/[{}\[\]"]+/g, ' ').replace(/\s+/g, ' ').trim();
        parsed = {
          reply: cleanFallback.slice(0, 500) || `${persona.name} is online, Boss.`,
          detectedLanguage: 'English',
          emotion: 'confident',
        };
      }
      // Parsed shape validated above

      const delegateRaw = parsed.delegateTo?.agentId?.toLowerCase() ?? 'none';
      const delegateTo =
        delegateRaw !== 'none' &&
        validAgentIds.has(delegateRaw) &&
        delegateRaw !== agentId
          ? {
              agentId: delegateRaw,
              reason: (parsed.delegateTo?.reason ?? '').trim(),
              task: (parsed.delegateTo?.task ?? '').trim(),
            }
          : null;

      let toolAction: {
        type: string;
        label: string;
        params: Record<string, unknown>;
        sensitive: boolean;
      } | null = null;
      if (parsed.toolAction?.type && parsed.toolAction.type !== 'none') {
        let parsedParams: Record<string, unknown> = {};
        if (parsed.toolAction.paramsJson) {
          try {
            const tmp = JSON.parse(parsed.toolAction.paramsJson);
            if (tmp && typeof tmp === 'object' && !Array.isArray(tmp)) {
              parsedParams = tmp as Record<string, unknown>;
            }
          } catch {
            parsedParams = {};
          }
        }
        toolAction = {
          type: parsed.toolAction.type,
          label: (parsed.toolAction.label || parsed.toolAction.type).trim(),
          params: parsedParams,
          sensitive:
            Boolean(parsed.toolAction.sensitive) ||
            sensitiveTypes.has(parsed.toolAction.type),
        };
      }

      const rawLearningTitle = (parsed.learningCandidate?.title ?? '').trim().slice(0, 140);
      const rawLearningLesson = (parsed.learningCandidate?.lesson ?? '').trim().slice(0, 1200);
      const learningCandidate =
        rawLearningTitle && rawLearningLesson
          ? {
              title: rawLearningTitle,
              lesson: rawLearningLesson,
              memoryType: parsed.learningCandidate?.memoryType ?? 'long_term',
              category: (parsed.learningCandidate?.category ?? 'learning').trim().slice(0, 40) || 'learning',
              confidenceNote: (parsed.learningCandidate?.confidenceNote ?? 'Proposed by agent — awaiting owner approval')
                .trim()
                .slice(0, 200),
            }
          : null;

      const planSteps = Array.isArray(parsed.planSteps)
        ? parsed.planSteps
            .filter((s) => s && typeof s.label === 'string' && s.label.trim().length > 0)
            .slice(0, 6)
            .map((s, idx) => ({
              id: `step_${idx + 1}`,
              label: s.label!.trim().slice(0, 200),
              status:
                s.status === 'running' ||
                s.status === 'completed' ||
                s.status === 'awaiting_approval' ||
                s.status === 'blocked'
                  ? s.status
                  : 'pending',
            }))
        : [];

      res.json({
        ok: true,
        agentId,
        reply: (parsed.reply ?? '').trim() || `${persona.name} is ready, Boss.`,
        detectedLanguage: parsed.detectedLanguage ?? 'English',
        emotion: parsed.emotion ?? 'confident',
        returnToMyra: Boolean(parsed.returnToMyra) && agentId !== 'myra',
        delegateTo,
        toolAction,
        cognitive: {
          reasoningSummary: (parsed.reasoningSummary ?? '').trim().slice(0, 800),
          alternativesConsidered: Array.isArray(parsed.alternativesConsidered)
            ? parsed.alternativesConsidered
                .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
                .map((x) => x.trim().slice(0, 200))
                .slice(0, 4)
            : [],
          planSteps,
          selfMonitoringFlags: Array.isArray(parsed.selfMonitoringFlags)
            ? parsed.selfMonitoringFlags
                .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
                .map((x) => x.trim().slice(0, 120))
                .slice(0, 6)
            : [],
          uncertaintyNote: (parsed.uncertaintyNote ?? '').trim().slice(0, 280),
          learningCandidate,
        },
      });
    } catch (err) {
      const details =
        err instanceof GeminiRateLimitError
          ? err.details
          : parseGeminiErrorDetails(err);
      console.error('[AgentChatError]', {
        agentId: agentId.toUpperCase(),
        status: details.status,
        code: details.code,
        quotaExhausted: details.quotaExhausted,
        retryAfterSeconds: details.retryAfterSeconds,
        message: details.message.slice(0, 240),
      });
      if (details.retryAfterSeconds !== null && details.status === 429) {
        res.setHeader('Retry-After', String(details.retryAfterSeconds));
      }
      res.status(details.status).json({
        ok: false,
        agentId,
        code: details.code,
        quotaExhausted: details.quotaExhausted,
        retryAfterSeconds: details.retryAfterSeconds,
        error: details.userMessage,
      });
    }
  });

  app.get('/api/voices/agents/status', (_req, res) => {
    const elevenLabsConfigured = Boolean(readElevenLabsApiKey());
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const geminiInCooldown = Date.now() < geminiTtsCooldownUntilMs;
    res.json({
      ok: true,
      elevenLabsConfigured,
      geminiConfigured,
      geminiTtsAvailable: geminiConfigured && !geminiInCooldown,
      geminiCooldownSeconds: geminiInCooldown
        ? Math.ceil((geminiTtsCooldownUntilMs - Date.now()) / 1000)
        : 0,
      geminiQueue: sharedGeminiQueue.getStats(),
      agents: {
        myra: { gender: 'female', geminiVoice: 'Zephyr', provider: 'user-configured' },
        friday: { gender: 'female', geminiVoice: 'Kore', elevenLabsVoice: SPECIALIST_ELEVENLABS_VOICE_MAP.friday },
        jarvis: { gender: 'male', geminiVoice: 'Charon', elevenLabsVoice: SPECIALIST_ELEVENLABS_VOICE_MAP.jarvis },
        ultron: { gender: 'male', geminiVoice: 'Fenrir', elevenLabsVoice: SPECIALIST_ELEVENLABS_VOICE_MAP.ultron },
        venom: { gender: 'male', geminiVoice: 'Orus', elevenLabsVoice: SPECIALIST_ELEVENLABS_VOICE_MAP.venom },
      },
    });
  });

  app.post('/api/tts', async (req, res) => {
    const rawText =
      typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!rawText) {
      res.status(400).json({ ok: false, error: 'Text is required for speech synthesis.' });
      return;
    }

    // Clean markdown formatting so TTS reads smoothly
    const cleanText = rawText
      .replace(/```[\s\S]*?```/g, ' code snippet ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/[*_~#>]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1200);

    const agentId =
      typeof req.body?.agentId === 'string'
        ? req.body.agentId.trim().toLowerCase()
        : 'myra';
    const isSpecialist = agentId !== 'myra';
    const strictVoiceIdentity = Boolean(req.body?.strictVoiceIdentity || isSpecialist);
    const requestedGender =
      req.body?.gender === 'male' ? 'male' : 'female';
    const styleDirective =
      typeof req.body?.styleDirective === 'string'
        ? req.body.styleDirective.trim()
        : '';
    const forbiddenIds = new Set<string>(
      Array.isArray(req.body?.forbiddenVoiceIds)
        ? req.body.forbiddenVoiceIds
            .filter((v: unknown): v is string => typeof v === 'string' && v.trim().length > 0)
            .map((v: string) => v.trim())
        : []
    );
    if (strictVoiceIdentity) {
      forbiddenIds.add(ELEVENLABS_CUSTOM_VOICE_ID);
      forbiddenIds.add(ELEVENLABS_LEGACY_VOICE_ID);
    }

    const requestedVoice =
      typeof req.body?.voiceName === 'string'
        ? req.body.voiceName.trim()
        : ELEVENLABS_CUSTOM_VOICE_ID;
    const requestedAltElevenId =
      typeof req.body?.alternateVoiceId === 'string' &&
      req.body.alternateVoiceId.trim().length > 0
        ? req.body.alternateVoiceId.trim()
        : SPECIALIST_ELEVENLABS_VOICE_MAP[agentId]?.voiceId || '';
    const langHint =
      typeof req.body?.language === 'string' ? req.body.language : 'English';
    const toneProfile =
      typeof req.body?.voiceToneProfile === 'string'
        ? req.body.voiceToneProfile
        : 'warm-companion';
    const emotionHint =
      typeof req.body?.emotion === 'string' && req.body.emotion.trim()
        ? req.body.emotion.trim()
        : isSpecialist
          ? 'confident'
          : 'caring';
    const voicePitch = Math.max(
      0.7,
      Math.min(1.25, Number(req.body?.voicePitch ?? 1.0) || 1.0)
    );
    const speakingRate = Math.max(
      0.75,
      Math.min(1.35, Number(req.body?.voiceSpeed ?? 1.0) || 1.0)
    );

    const ttsDedupKey = crypto
      .createHash('sha256')
      .update(`${agentId}:${requestedVoice}:${requestedAltElevenId}:${cleanText}`)
      .digest('hex')
      .slice(0, 24);

    const existingTts = inFlightTtsRequests.get(ttsDedupKey);
    if (existingTts) {
      const shared = await existingTts;
      res.status(shared.status).json(shared.body);
      return;
    }

    const synthesizePromise = (async (): Promise<{
      status: number;
      body: Record<string, unknown>;
    }> => {
      let fallbackReason: string | undefined;
      const providerErrors: string[] = [];

      // 1. MYRA's original ElevenLabs voice path (untouched behavior!)
      if (!isSpecialist && isElevenLabsVoiceId(requestedVoice)) {
        const elevenRes = await synthesizeElevenLabsSpeech(
          cleanText,
          requestedVoice,
          toneProfile,
          speakingRate,
          emotionHint,
          undefined,
          { allowFemaleFallback: true, styleMode: 'myra-sweet', agentId: 'myra' }
        );
        if (elevenRes.ok) {
          return {
            status: 200,
            body: {
              ok: true,
              audioBase64: elevenRes.audioBase64,
              mimeType: elevenRes.mimeType,
              voiceName: elevenRes.usedVoiceId,
              usedVoiceName: elevenRes.usedVoiceName,
              provider: 'elevenlabs',
              elevenLabsConfigured: true,
              ...(elevenRes.alignment ? { alignment: elevenRes.alignment } : {}),
              ...(elevenRes.fallbackNotice
                ? { fallbackNotice: elevenRes.fallbackNotice }
                : {}),
            },
          };
        }
        fallbackReason = elevenRes.error;
        providerErrors.push(`ElevenLabs: ${elevenRes.error}`);
      }

      // Helper: synthesize a specialist's OWN dedicated ElevenLabs voice (NEVER falls back to MYRA!)
      const trySpecialistElevenLabs = async (): Promise<{
        status: number;
        body: Record<string, unknown>;
      } | null> => {
        if (
          !isSpecialist ||
          !requestedAltElevenId ||
          forbiddenIds.has(requestedAltElevenId) ||
          !readElevenLabsApiKey()
        ) {
          return null;
        }
        const elRes = await synthesizeElevenLabsSpeech(
          cleanText,
          requestedAltElevenId,
          toneProfile,
          speakingRate,
          emotionHint,
          undefined,
          { allowFemaleFallback: false, styleMode: 'specialist', agentId }
        );
        if (elRes.ok && !forbiddenIds.has(elRes.usedVoiceId)) {
          const mappedName =
            elRes.usedVoiceName ||
            SPECIALIST_ELEVENLABS_VOICE_MAP[agentId]?.name ||
            agentId.toUpperCase();
          return {
            status: 200,
            body: {
              ok: true,
              audioBase64: elRes.audioBase64,
              mimeType: elRes.mimeType,
              voiceName: elRes.usedVoiceId,
              usedVoiceName: mappedName,
              provider: 'elevenlabs',
              elevenLabsConfigured: true,
              agentId,
              ...(elRes.alignment ? { alignment: elRes.alignment } : {}),
            },
          };
        }
        if (!elRes.ok) {
          providerErrors.push(`ElevenLabs (${requestedAltElevenId}): ${elRes.error}`);
        }
        return null;
      };

      // For specialists, try their dedicated ElevenLabs voice FIRST when configured:
      // ~250ms handover speech with zero Gemini TTS quota consumption and strict voice isolation!
      if (isSpecialist && readElevenLabsApiKey()) {
        const directEl = await trySpecialistElevenLabs();
        if (directEl) return directEl;
      }

      // If Gemini TTS is in cooldown from a recent 429, fail clearly without hammering upstream.
      if (Date.now() < geminiTtsCooldownUntilMs) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((geminiTtsCooldownUntilMs - Date.now()) / 1000)
        );
        return {
          status: 429,
          body: {
            ok: false,
            agentId,
            code: 'RATE_LIMIT_EXCEEDED',
            retryAfterSeconds,
            error: `${agentId.toUpperCase()} voice unavailable: TTS quota/rate-limit cooldown active (${retryAfterSeconds}s remaining)${providerErrors.length ? `. ${providerErrors.join('; ')}` : ''}`,
            providerErrors,
          },
        };
      }

      // 2. Gemini TTS path (queued, single fast attempt per model, Retry-After aware)
      const voiceName = resolveGeminiPresetVoiceName(requestedVoice);
      const qualityMode =
        req.body?.ttsQualityMode === 'fast' ? 'fast' : 'expressive';
      const ttsModelOrder =
        isSpecialist || qualityMode === 'fast'
          ? ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts']
          : toneProfile === 'warm-companion' || toneProfile === 'calm-studio'
            ? ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']
            : ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];

      const stylePrompt = buildVoiceStyleDirective(
        toneProfile,
        voicePitch,
        speakingRate,
        langHint,
        emotionHint,
        {
          agentId,
          gender: requestedGender,
          styleDirective,
        }
      );
      const bcp47Lang = mapLanguageToBcp47(langHint);

      try {
        const audioAi = createGeminiClient('v1beta');
        let lastErr: unknown;
        let audioData: string | undefined;
        let audioMime = 'audio/wav';
        let usedModel = ttsModelOrder[0];

        for (const model of ttsModelOrder) {
          try {
            const interaction = await Promise.race([
              sharedGeminiQueue.execute(
                {
                  scope: 'gemini-tts',
                  model,
                  maxAttempts: 1,
                },
                () =>
                  audioAi.interactions.create({
                    model,
                    input: [
                      {
                        type: 'text',
                        text: cleanText,
                        annotations: [
                          {
                            type: 'speech_metadata',
                            style: stylePrompt,
                          },
                        ],
                      },
                    ],
                    response_format: { type: 'audio' },
                    generation_config: {
                      speech_config: [
                        {
                          language: bcp47Lang,
                          voice: voiceName,
                        },
                      ],
                    },
                    store: false,
                  })
              ),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('Gemini TTS timeout')), 4500)
              ),
            ]);
            if (interaction.output_audio?.data) {
              audioData = interaction.output_audio.data;
              audioMime = interaction.output_audio.mime_type || 'audio/wav';
              usedModel = model;
              break;
            }
          } catch (err) {
            lastErr = err;
            const details =
              err instanceof GeminiRateLimitError
                ? err.details
                : parseGeminiErrorDetails(err);
            if (details.rateLimited || details.quotaExhausted) {
              const coolSec = details.retryAfterSeconds ?? 120;
              geminiTtsCooldownUntilMs = Date.now() + coolSec * 1000;
              break;
            }
            if (/Gemini TTS timeout/i.test(details.message)) {
              geminiTtsCooldownUntilMs = Date.now() + 90 * 1000;
              break;
            }
          }
        }

        if (!audioData) {
          if (lastErr) {
            const details =
              lastErr instanceof GeminiRateLimitError
                ? lastErr.details
                : parseGeminiErrorDetails(lastErr);
            providerErrors.push(`Gemini TTS: ${details.userMessage}`);
            return {
              status: details.status,
              body: {
                ok: false,
                agentId,
                code: details.code,
                retryAfterSeconds: details.retryAfterSeconds,
                quotaExhausted: details.quotaExhausted,
                error: `${agentId.toUpperCase()} voice service unavailable: ${details.userMessage}${providerErrors.length > 1 ? ` (${providerErrors.join('; ')})` : ''}`,
                providerErrors,
              },
            };
          }
          return {
            status: 502,
            body: {
              ok: false,
              agentId,
              error: `No audio was returned for ${agentId.toUpperCase()} (${providerErrors.join('; ') || 'TTS unavailable'}).`,
              providerErrors,
            },
          };
        }

        return {
          status: 200,
          body: {
            ok: true,
            audioBase64: audioData,
            mimeType: audioMime,
            voiceName,
            ttsModel: usedModel,
            provider: fallbackReason ? 'gemini-fallback' : 'gemini',
            elevenLabsConfigured: Boolean(readElevenLabsApiKey()),
            agentId,
            ...(fallbackReason ? { fallbackReason } : {}),
          },
        };
      } catch (err) {
        const details =
          err instanceof GeminiRateLimitError
            ? err.details
            : parseGeminiErrorDetails(err);
        if (details.rateLimited || details.quotaExhausted) {
          geminiTtsCooldownUntilMs =
            Date.now() + (details.retryAfterSeconds ?? 120) * 1000;
        }
        return {
          status: details.status,
          body: {
            ok: false,
            agentId,
            code: details.code,
            retryAfterSeconds: details.retryAfterSeconds,
            quotaExhausted: details.quotaExhausted,
            error: `${agentId.toUpperCase()} voice service unavailable: ${details.userMessage}${providerErrors.length ? ` (${providerErrors.join('; ')})` : ''}`,
            providerErrors,
          },
        };
      }
    })();

    inFlightTtsRequests.set(ttsDedupKey, synthesizePromise);
    try {
      const result = await synthesizePromise;
      if (
        result.status === 429 &&
        typeof result.body.retryAfterSeconds === 'number'
      ) {
        res.setHeader('Retry-After', String(result.body.retryAfterSeconds));
      }
      res.status(result.status).json(result.body);
    } finally {
      if (inFlightTtsRequests.get(ttsDedupKey) === synthesizePromise) {
        inFlightTtsRequests.delete(ttsDedupKey);
      }
    }
  });

  const wss = new WebSocketServer({ noServer: true });
  const exotelWss = new WebSocketServer({ noServer: true });
  const phoneUiWss = new WebSocketServer({ noServer: true });
  const browserWss = new WebSocketServer({ noServer: true });
  const whatsappWss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    if (url.pathname === '/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (url.pathname === '/ws/exotel-media') {
      exotelWss.handleUpgrade(request, socket, head, (ws) => {
        void handleExotelMediaWebSocket(ws, request, url);
      });
    } else if (url.pathname === '/ws/phone-events') {
      phoneUiWss.handleUpgrade(request, socket, head, (ws) => {
        registerPhoneUiClient(ws);
      });
    } else if (url.pathname === '/ws/chrome-browser') {
      if (!isSameOriginRequest(request)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
      browserWss.handleUpgrade(request, socket, head, (ws) => {
        registerBrowserUiClient(ws);
      });
    } else if (url.pathname === '/ws/whatsapp-events') {
      if (!isSameOriginRequest(request)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
      whatsappWss.handleUpgrade(request, socket, head, (ws) => {
        registerWhatsAppUiClient(ws);
      });
    }
  });

  wss.on('connection', async (clientWs, request) => {
    const reqUrl = new URL(
      request?.url ?? '/live',
      `http://${request?.headers.host ?? 'localhost'}`
    );
    const requestedVoice =
      reqUrl.searchParams.get('voice')?.trim() ?? ELEVENLABS_CUSTOM_VOICE_ID;
    const wantsElevenLabs = isElevenLabsVoiceId(requestedVoice);
    const elevenLabsKeyReady = Boolean(readElevenLabsApiKey());
    const useElevenLabsLive = wantsElevenLabs && elevenLabsKeyReady;
    const voiceName = resolveGeminiPresetVoiceName(requestedVoice);
    const requestedLang = reqUrl.searchParams.get('lang') ?? 'auto';
    let currentTone = reqUrl.searchParams.get('tone') ?? 'warm-companion';
    let currentEmotion = reqUrl.searchParams.get('emotion') ?? 'caring';
    const requestedPitch = Math.max(
      0.75,
      Math.min(1.25, Number(reqUrl.searchParams.get('pitch') ?? 1.0) || 1.0)
    );
    let currentRate = Math.max(
      0.75,
      Math.min(1.35, Number(reqUrl.searchParams.get('rate') ?? 1.0) || 1.0)
    );
    const langInstruction =
      requestedLang === 'bn'
        ? '\n\nActive Language Focus: Prefer speaking and replying in natural Bengali (বাংলা) unless the user clearly asks otherwise.'
        : requestedLang === 'hi'
          ? '\n\nActive Language Focus: Prefer speaking and replying in natural Hindi (हिन्दी) unless the user clearly asks otherwise.'
          : requestedLang === 'en'
            ? '\n\nActive Language Focus: Prefer speaking and replying in natural English unless the user clearly asks otherwise.'
            : '\n\nActive Language Focus: Auto-detect whether the user is speaking English, Hindi, or Bengali and seamlessly reply in that same language.';
    const voiceStyleInstruction = `\n\nActive Vocal Tone & Delivery Calibration: ${buildVoiceStyleDirective(currentTone, requestedPitch, currentRate, requestedLang, currentEmotion)}.`;
    const voiceLockRequested = reqUrl.searchParams.get('voiceLock') === '1';
    const voiceLockInstruction = voiceLockRequested
      ? '\n\n[VOICE_LOCK_ACTIVE] Owner-Only Voice Lock is enabled. Respond ONLY when the enrolled owner clearly speaks to you. If any faint background murmur or distant chatter slips through while the owner is quiet, call chooseSilence silently without replying.'
      : '';

    let ai: GoogleGenAI;
    try {
      ai = createGeminiClient('v1beta');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Missing Gemini API key configuration.';
      sendJson(clientWs, { type: 'error', message });
      clientWs.close(1011, 'Configuration error');
      return;
    }

    let isClosing = false;
    let liveActiveAgent = 'myra';
    let currentTurnTranscript = '';
    let flushedTranscriptOffset = 0;
    let turnSequence = 0;
    let orderedSendChain: Promise<void> = Promise.resolve();
    const activeTtsControllers = new Set<AbortController>();
    let geminiTurnAudioBuffer: string[] = [];
    let geminiTurnAudioBytes = 0;
    let sentAutoVoiceNotice = false;
    let turnHadElevenLabsAudio = false;

    const abortActiveTurnTts = () => {
      turnSequence += 1;
      for (const ctrl of activeTtsControllers) {
        ctrl.abort();
      }
      activeTtsControllers.clear();
      currentTurnTranscript = '';
      flushedTranscriptOffset = 0;
      geminiTurnAudioBuffer = [];
      geminiTurnAudioBytes = 0;
      turnHadElevenLabsAudio = false;
    };

    const flushBufferedGeminiFallback = (seq: number) => {
      if (
        isClosing ||
        liveActiveAgent !== 'myra' ||
        seq !== turnSequence ||
        geminiTurnAudioBuffer.length === 0
      ) {
        return;
      }
      for (const b64 of geminiTurnAudioBuffer) {
        sendJson(clientWs, { type: 'audio', data: b64 });
      }
      geminiTurnAudioBuffer = [];
      geminiTurnAudioBytes = 0;
    };

    const enqueueLiveSentenceTts = (sentenceText: string, emitTurnComplete: boolean) => {
      const clean = sentenceText.trim();
      const seq = turnSequence;
      if (!clean) {
        if (emitTurnComplete) {
          orderedSendChain = orderedSendChain.then(() => {
            if (!isClosing && seq === turnSequence) {
              if (!turnHadElevenLabsAudio && geminiTurnAudioBuffer.length > 0) {
                flushBufferedGeminiFallback(seq);
              }
              geminiTurnAudioBuffer = [];
              geminiTurnAudioBytes = 0;
              turnHadElevenLabsAudio = false;
              sendJson(clientWs, { type: 'turnComplete' });
            }
          });
        }
        return;
      }

      const controller = new AbortController();
      activeTtsControllers.add(controller);
      const synthPromise = synthesizeElevenLabsSpeech(
        clean,
        requestedVoice,
        currentTone,
        currentRate,
        currentEmotion,
        controller.signal
      ).finally(() => {
        activeTtsControllers.delete(controller);
      });

      orderedSendChain = orderedSendChain.then(async () => {
        const ttsRes = await synthPromise;
        if (
          isClosing ||
          liveActiveAgent !== 'myra' ||
          controller.signal.aborted ||
          seq !== turnSequence
        ) {
          return;
        }
        if (ttsRes.ok) {
          turnHadElevenLabsAudio = true;
          sendJson(clientWs, {
            type: 'elevenlabsAudio',
            data: ttsRes.audioBase64,
            mimeType: ttsRes.mimeType,
            voiceName: ttsRes.usedVoiceId,
            usedVoiceName: ttsRes.usedVoiceName,
            text: clean,
            ...(ttsRes.alignment ? { alignment: ttsRes.alignment } : {}),
          });
          if (ttsRes.fallbackNotice && !sentAutoVoiceNotice) {
            sentAutoVoiceNotice = true;
            sendJson(clientWs, {
              type: 'voiceNotice',
              message: ttsRes.fallbackNotice,
            });
          }
        } else {
          if (!turnHadElevenLabsAudio && geminiTurnAudioBuffer.length > 0) {
            flushBufferedGeminiFallback(seq);
          }
          sendJson(clientWs, {
            type: 'voiceNotice',
            message: `${ttsRes.error} (Zephyr fallback active).`,
          });
        }
        if (emitTurnComplete) {
          geminiTurnAudioBuffer = [];
          geminiTurnAudioBytes = 0;
          turnHadElevenLabsAudio = false;
          sendJson(clientWs, { type: 'turnComplete' });
        }
      });
    };

    const sessionPromise = ai.live
      .connect({
        model: LIVE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          realtimeInputConfig: {
            automaticActivityDetection: {
              disabled: false,
              startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW,
              endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
              prefixPaddingMs: 300,
              silenceDurationMs: 2000,
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: `${MYRA_SYSTEM_INSTRUCTION}${langInstruction}${voiceStyleInstruction}${voiceLockInstruction}`,
          tools: [{ functionDeclarations: MYRA_TOOLS }],
        },
        callbacks: {
          onopen: () => {
            sendJson(clientWs, { type: 'sessionReady' });
            if (wantsElevenLabs && !elevenLabsKeyReady) {
              sendJson(clientWs, {
                type: 'voiceNotice',
                message: `ElevenLabs voice ${requestedVoice} needs ELEVENLABS_API_KEY in AI Studio Secrets — using Zephyr fallback in live audio.`,
              });
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (isClosing) return;

            // Strict server-side voice ownership gate:
            // When any specialist agent owns control, MYRA MUST produce zero audio/output.
            const myraOwnsLiveChannel = liveActiveAgent === 'myra';

            const parts = message.serverContent?.modelTurn?.parts ?? [];
            if (myraOwnsLiveChannel) {
              for (const part of parts) {
                if (part.inlineData?.data) {
                  if (!useElevenLabsLive) {
                    sendJson(clientWs, {
                      type: 'audio',
                      data: part.inlineData.data,
                    });
                  } else if (geminiTurnAudioBytes < 2 * 1024 * 1024) {
                    geminiTurnAudioBuffer.push(part.inlineData.data);
                    geminiTurnAudioBytes += part.inlineData.data.length;
                  }
                }
              }
            }

            const inputTranscription = message.serverContent?.inputTranscription;
            if (
              myraOwnsLiveChannel &&
              inputTranscription &&
              (typeof inputTranscription.text === 'string' ||
                inputTranscription.finished)
            ) {
              sendJson(clientWs, {
                type: 'inputTranscription',
                text: inputTranscription.text ?? '',
                finished: Boolean(inputTranscription.finished),
              });
            }

            const outputTranscription = message.serverContent?.outputTranscription;
            if (
              myraOwnsLiveChannel &&
              outputTranscription &&
              (typeof outputTranscription.text === 'string' ||
                outputTranscription.finished)
            ) {
              if (useElevenLabsLive && typeof outputTranscription.text === 'string') {
                currentTurnTranscript = mergeTranscriptionChunk(
                  currentTurnTranscript,
                  outputTranscription.text
                );
                // Stream sentence & natural clause breaks immediately for fluid human rhythm & tight lip-sync
                while (true) {
                  const remainder = currentTurnTranscript.slice(flushedTranscriptOffset);
                  const boundaryMatch =
                    /^([\s\S]{11,}?[.!?।]+|[\s\S]{28,}?[,;—]+)(?:\s+|$)/.exec(
                      remainder
                    );
                  if (!boundaryMatch) break;
                  const sentence = boundaryMatch[1];
                  flushedTranscriptOffset += boundaryMatch[0].length;
                  enqueueLiveSentenceTts(sentence, false);
                }
              }
              sendJson(clientWs, {
                type: 'outputTranscription',
                text: outputTranscription.text ?? '',
                finished: Boolean(outputTranscription.finished),
              });
            }

            if (message.serverContent?.interrupted) {
              abortActiveTurnTts();
              if (myraOwnsLiveChannel) {
                sendJson(clientWs, { type: 'interrupted' });
              }
            }

            if (message.serverContent?.turnComplete) {
              if (!myraOwnsLiveChannel) {
                abortActiveTurnTts();
                return;
              }
              if (useElevenLabsLive) {
                const tailText = currentTurnTranscript
                  .slice(flushedTranscriptOffset)
                  .trim();
                currentTurnTranscript = '';
                flushedTranscriptOffset = 0;
                enqueueLiveSentenceTts(tailText, true);
                return;
              }
              sendJson(clientWs, { type: 'turnComplete' });
            }

            const functionCalls = message.toolCall?.functionCalls;
            if (myraOwnsLiveChannel && functionCalls && functionCalls.length > 0) {
              const callsSwitchAway = functionCalls.some(
                (fc) => fc.name === 'call_agent'
              );
              if (callsSwitchAway) {
                // Immediately silence MYRA before even sending toolCall to client
                abortActiveTurnTts();
              }
              sendJson(clientWs, {
                type: 'toolCall',
                functionCalls: functionCalls.map((fc) => ({
                  id: fc.id,
                  name: fc.name,
                  args: fc.args ?? {},
                })),
              });
            }
          },
          onerror: (err: unknown) => {
            const eventErr = err as { message?: string; error?: { message?: string } };
            const msg =
              err instanceof Error
                ? err.message
                : eventErr?.error?.message ||
                  eventErr?.message ||
                  'Live voice session encountered an upstream error.';
            console.error('[MYRA Live] Upstream onerror:', msg, err);
            sendJson(clientWs, { type: 'error', message: msg });
          },
          onclose: (closeEvent?: { code?: number; reason?: string }) => {
            console.warn(
              '[MYRA Live] Upstream onclose:',
              closeEvent?.code,
              closeEvent?.reason
            );
            if (!isClosing) {
              sendJson(clientWs, {
                type: 'closed',
                reason: closeEvent?.reason || 'Live session closed.',
              });
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.close(1000, 'Upstream closed');
              }
            }
          },
        },
      })
      .catch((err: unknown) => {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to establish Gemini Live connection.';
        console.error('[MYRA Live] Connect failed:', msg, err);
        sendJson(clientWs, { type: 'error', message: msg });
        if (clientWs.readyState === WebSocket.OPEN) {
          clientWs.close(1011, 'Live connect failed');
        }
        return null;
      });

    clientWs.on('message', async (rawData) => {
      if (isClosing) return;

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const session = await sessionPromise;
      if (!session || isClosing) return;

      try {
        if (parsed.type === 'cancelPlayback') {
          abortActiveTurnTts();
        } else if (
          parsed.type === 'activeAgentContext' &&
          typeof parsed.agentId === 'string'
        ) {
          const nextAgent = parsed.agentId.trim().toLowerCase() || 'myra';
          const wasMyra = liveActiveAgent === 'myra';
          liveActiveAgent = nextAgent;
          if (nextAgent !== 'myra') {
            abortActiveTurnTts();
            if (wasMyra) {
              session.sendRealtimeInput({
                text: `[ACTIVE_AGENT_TRANSFER] Control and microphone ownership just transferred to ${nextAgent.toUpperCase()}. Remain COMPLETELY SILENT until control returns to MYRA.`,
              });
            }
          }
        } else if (parsed.type === 'audio' && typeof parsed.data === 'string') {
          if (liveActiveAgent !== 'myra') return;
          session.sendRealtimeInput({
            audio: {
              data: parsed.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (parsed.type === 'video' && typeof parsed.data === 'string') {
          session.sendRealtimeInput({
            video: {
              data: parsed.data,
              mimeType:
                typeof parsed.mimeType === 'string'
                  ? parsed.mimeType
                  : 'image/jpeg',
            },
          });
        } else if (parsed.type === 'screenShareContext') {
          const active = Boolean(parsed.active);
          session.sendRealtimeInput({
            text: active
              ? '[SCREEN_SHARE_STATE] active=true. The user is now sharing their live laptop screen with you as real-time video frames. Observe what is currently visible on their screen when answering questions.'
              : '[SCREEN_SHARE_STATE] active=false. The user stopped sharing their laptop screen.',
          });
        } else if (parsed.type === 'cameraContext') {
          const active = Boolean(parsed.active);
          session.sendRealtimeInput({
            text: active
              ? '[CAMERA_STATE] active=true. The user has connected their live camera/webcam and is streaming real-time video frames to you. Observe what is visible on camera when answering, treat any facial expression cues as uncertain rather than definite, and do not repeat greetings across frames.'
              : '[CAMERA_STATE] active=false. The user turned off their live camera.',
          });
        } else if (parsed.type === 'cameraPresenceDetected') {
          if (liveActiveAgent !== 'myra') return;
          const reentered = Boolean(parsed.reentered);
          session.sendRealtimeInput({
            text: `[CAMERA_PRESENCE_EVENT] The owner just appeared in the live camera view (reentered=${reentered}). Greet them warmly and naturally ONCE in 1 brief sentence, and if their visible expression gives a gentle tentative cue of looking sad, tired, or stressed, kindly ask if everything is okay (never claim certainty about emotions from facial cues).`,
          });
        } else if (parsed.type === 'memoryConsentContext') {
          const enabled = Boolean(parsed.enabled);
          session.sendRealtimeInput({
            text: enabled
              ? '[MEMORY_CONSENT] active=true. The owner has consented to personal preference memory saving.'
              : '[MEMORY_CONSENT] active=false. The owner paused automatic memory saving. Do NOT call save_memory or update_memory unless the owner explicitly re-enables memory saving.',
          });
        } else if (
          parsed.type === 'toolResponse' &&
          Array.isArray(parsed.functionResponses)
        ) {
          session.sendToolResponse({
            functionResponses: parsed.functionResponses as Array<{
              id?: string;
              name?: string;
              response: Record<string, unknown>;
            }>,
          });
        } else if (parsed.type === 'sessionGreeting') {
          if (liveActiveAgent !== 'myra') return;
          const localTime =
            typeof parsed.localTime === 'string' ? parsed.localTime : '';
          const emotionalContext =
            typeof parsed.emotionalContext === 'string'
              ? parsed.emotionalContext
              : '';
          const greetingLangHint =
            requestedLang === 'bn'
              ? 'Greet softly and sweetly in everyday Bengali (বাংলা), calling him ONLY "বস" (Boss).'
              : requestedLang === 'hi'
                ? 'Greet softly and sweetly in everyday Hindi, calling him ONLY "बॉस" (Boss).'
                : requestedLang === 'en'
                  ? 'Greet softly and sweetly in everyday English, calling him ONLY "Boss".'
                  : 'Greet softly and sweetly in a warm, caring vibe, calling him ONLY "Boss".';
          session.sendRealtimeInput({
            text: `[SESSION_GREETING] Local time=${localTime}. ${emotionalContext}. ${greetingLangHint} Speak immediately with a sweet, gentle, careful, emotional 1-sentence greeting addressed ONLY as "Boss" (never formal, robotic, or using any other name).`,
          });
        } else if (parsed.type === 'initiativePrompt') {
          if (liveActiveAgent !== 'myra') return;
          const mode =
            parsed.mode === 'proactive' ? 'proactive' : 'natural';
          const idleSeconds =
            typeof parsed.idleSeconds === 'number' ? parsed.idleSeconds : 20;
          const localTime =
            typeof parsed.localTime === 'string' ? parsed.localTime : '';
          const emotionalContext =
            typeof parsed.emotionalContext === 'string'
              ? parsed.emotionalContext
              : '';
          const cue = `[INITIATIVE_CUE] Mode=${mode}. Quiet for ~${idleSeconds}s. Local time=${localTime}. ${emotionalContext} Decide gently like someone who cares deeply: if you want to say something sweet, caring, or check in—speak softly (1-2 short natural sentences; if addressing him directly, call him ONLY "Boss", and do NOT repeat "Boss" or earlier lines). If peaceful silence feels better right now, call chooseSilence without speaking.`;
          session.sendRealtimeInput({ text: cue });
        } else if (parsed.type === 'modeContext' && typeof parsed.mode === 'string') {
          session.sendRealtimeInput({
            text: `[SYSTEM_STATE] Conversation initiative mode is now ${parsed.mode}. Acknowledge silently and follow this mode without speaking right now unless the user talks to you.`,
          });
        } else if (parsed.type === 'personalityContext') {
          const w = Math.max(
            0,
            Math.min(100, Math.round(Number(parsed.wittiness ?? 72)))
          );
          const c = Math.max(
            0,
            Math.min(100, Math.round(Number(parsed.confidence ?? 78)))
          );
          const witDesc =
            w < 25
              ? 'earnest, straightforward, minimal teasing'
              : w < 50
                ? 'lightly playful with occasional gentle humor'
                : w < 75
                  ? 'quick-witted, banter-ready, clever observations'
                  : 'razor-sharp, sassy, playful teasing and lively comedic timing';
          const confDesc =
            c < 25
              ? 'soft-spoken, gentle, tentative and accommodating'
              : c < 50
                ? 'relaxed, warm, conversational and easygoing'
                : c < 75
                  ? 'self-assured, composed, articulate and steady'
                  : 'bold, decisive, charismatic and unapologetically assertive';
          session.sendRealtimeInput({
            text: `[PERSONALITY_CALIBRATION] Adjust your persona silently right now without mentioning these settings or speaking unless spoken to: Wittiness=${w}/100 (${witDesc}); Confidence=${c}/100 (${confDesc}).`,
          });
        } else if (
          parsed.type === 'emotionalMemory' &&
          typeof parsed.summary === 'string'
        ) {
          session.sendRealtimeInput({
            text: `[EMOTIONAL_MEMORY] Recent session emotional context: ${parsed.summary}. Keep this continuity naturally without reciting it.`,
          });
        } else if (
          parsed.type === 'userText' &&
          typeof parsed.text === 'string' &&
          parsed.text.trim()
        ) {
          if (liveActiveAgent !== 'myra') return;
          session.sendRealtimeInput({
            text: parsed.text.trim(),
          });
        } else if (
          parsed.type === 'languageContext' &&
          typeof parsed.preferredLanguage === 'string'
        ) {
          const langLabel =
            parsed.preferredLanguage === 'bn'
              ? 'Bengali (বাংলা)'
              : parsed.preferredLanguage === 'hi'
                ? 'Hindi (हिन्दी)'
                : parsed.preferredLanguage === 'en'
                  ? 'English'
                  : 'Auto-Detect (match user language across English, Hindi, and Bengali)';
          session.sendRealtimeInput({
            text: `[LANGUAGE_PREFERENCE] Update silently without replying right now: ${langLabel}.`,
          });
        } else if (parsed.type === 'voiceCalibration') {
          const tone =
            typeof parsed.voiceToneProfile === 'string'
              ? parsed.voiceToneProfile
              : 'warm-companion';
          const pitch = Math.max(
            0.75,
            Math.min(1.25, Number(parsed.voicePitch ?? 1.0) || 1.0)
          );
          const rate = Math.max(
            0.75,
            Math.min(1.35, Number(parsed.voiceSpeed ?? 1.0) || 1.0)
          );
          if (typeof parsed.emotion === 'string' && parsed.emotion.trim()) {
            currentEmotion = parsed.emotion.trim();
          }
          currentTone = tone;
          currentRate = rate;
          const directive = buildVoiceStyleDirective(
            tone,
            pitch,
            rate,
            requestedLang,
            currentEmotion
          );
          session.sendRealtimeInput({
            text: `[VOICE_PROFILE_CALIBRATION] Adjust your vocal pitch, speaking pace, and tone silently without mentioning these settings or speaking right now: ${directive}.`,
          });
        } else if (
          parsed.type === 'emotionState' &&
          typeof parsed.emotion === 'string'
        ) {
          currentEmotion = parsed.emotion.trim() || currentEmotion;
        } else if (
          parsed.type === 'whatsappContactsContext' &&
          Array.isArray(parsed.contacts)
        ) {
          const contactList = parsed.contacts
            .slice(0, 40)
            .filter(
              (c): c is { name: string; phone: string } =>
                Boolean(c) &&
                typeof (c as { name?: unknown }).name === 'string' &&
                typeof (c as { phone?: unknown }).phone === 'string'
            )
            .map(
              (c) =>
                `${c.name.trim()} (+${c.phone.replace(/[^\d]/g, '')})`
            );
          const waSummary = readRecentWhatsAppSummary();
          const waChatPreview = waSummary.chats
            .slice(0, 10)
            .map(
              (c) =>
                `${c.name}${c.phone ? ` (+${c.phone})` : ''}${
                  c.lastMessage ? ` [last: "${c.lastMessage.slice(0, 50)}"]` : ''
                }`
            );
          const waKnown = waSummary.knownContacts
            .slice(0, 20)
            .map((c) => c.name);
          const waStatusText = waSummary.connected
            ? `Personal WhatsApp linked (${waSummary.profileName || 'connected'}). Recent chats: ${
                waChatPreview.length > 0 ? waChatPreview.join('; ') : 'none yet'
              }.${waKnown.length > 0 ? ` Synced contacts: ${waKnown.join(', ')}.` : ''}`
            : 'Personal WhatsApp not linked via QR yet (WhatsApp Desktop via local agent may still work).';
          session.sendRealtimeInput({
            text: `[SAVED_WHATSAPP_CONTACTS] Update silently without speaking right now: ${
              contactList.length > 0 ? contactList.join(', ') : '(none saved)'
            }. [PERSONAL_WHATSAPP_STATUS] ${waStatusText}`,
          });
        } else if (parsed.type === 'voiceLockContext') {
          const active = Boolean(parsed.active);
          session.sendRealtimeInput({
            text: active
              ? '[VOICE_LOCK_ACTIVE] Owner-Only Voice Lock is now ON. Respond ONLY to the enrolled owner. If any faint ambient chatter bleeds through while the owner is quiet, call chooseSilence without speaking.'
              : '[VOICE_LOCK_ACTIVE] Owner-Only Voice Lock is now OFF. Normal room voice listening resumed.',
          });
        } else if (
          parsed.type === 'memoryContext' &&
          typeof parsed.summary === 'string'
        ) {
          const digest = parsed.summary.trim().slice(0, 6000);
          session.sendRealtimeInput({
            text: `[OWNER_LONG_TERM_MEMORY] Current saved owner memories (absorb silently without speaking right now; also call search_memories before answering personal questions):\n${digest}`,
          });
        } else if (
          parsed.type === 'whatsappIncomingAlert' &&
          parsed.event &&
          typeof parsed.event === 'object'
        ) {
          const ev = parsed.event as {
            senderName?: string;
            text?: string;
            autoReplied?: boolean;
            replyText?: string | null;
          };
          const sender = String(ev.senderName || 'Someone').trim();
          const msgText = String(ev.text || '').trim();
          const replyText = typeof ev.replyText === 'string' ? ev.replyText.trim() : '';
          const alertInstruction = ev.autoReplied && replyText
            ? `[WHATSAPP_INCOMING_ALERT] ${sender} just sent a WhatsApp message: "${msgText}". You already auto-replied to them: "${replyText}". Tell the user aloud right now in 1-2 short, natural, caring sentences who messaged, what they wrote, and what you replied (address him ONLY as "Boss" if needed, and do not repeat "Boss" unnecessarily).`
            : `[WHATSAPP_INCOMING_ALERT] ${sender} just sent a WhatsApp message: "${msgText}". Tell the user aloud right now in 1-2 short natural sentences who messaged and what they wrote.`;
          if (liveActiveAgent !== 'myra') return;
          session.sendRealtimeInput({ text: alertInstruction });
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to forward stream to Gemini Live.';
        sendJson(clientWs, { type: 'error', message: msg });
      }
    });

    clientWs.on('close', async () => {
      isClosing = true;
      abortActiveTurnTts();
      const session = await sessionPromise;
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore close errors if already terminated
        }
      }
    });

    clientWs.on('error', () => {
      isClosing = true;
      abortActiveTurnTts();
    });
  });

  app.post('/api/studio/generate-project', async (req, res) => {
    const prompt =
      typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 1800) : '';
    const requestedName =
      typeof req.body?.projectName === 'string'
        ? req.body.projectName.trim().slice(0, 64)
        : '';
    const framework =
      typeof req.body?.framework === 'string' && req.body.framework.trim()
        ? req.body.framework.trim().slice(0, 48)
        : 'HTML/CSS/JS';

    if (!prompt) {
      res.status(400).json({ ok: false, error: 'Project design prompt is required.' });
      return;
    }

    try {
      const ai = createGeminiClient();
      const response = await generateWithFallback(ai, {
        contents: `Design and build a complete, responsive, interactive, high-craft ${framework} project for the following request:\n"${prompt}"\n${requestedName ? `Preferred project name: "${requestedName}".\n` : ''}
Requirements:
- Return clean, production-grade code separated cleanly into files: index.html, styles.css, app.js, and README.md.
- Make the UI genuinely refined, well-paced, responsive across mobile and desktop, with interactive JavaScript functionality (working tabs/filters/calculators/forms/animations as relevant to the prompt), crisp typography, and custom inline SVG / Canvas / CSS visual geometry (never broken external image URLs or placeholder lorem ipsum).
- In \`index.html\`, link \`styles.css\` cleanly and load \`app.js\` at the bottom of \`<body>\`.
- Also generate \`previewHtml\`: a complete single-file self-contained HTML document combining the exact same HTML, inline \`<style>\`, and inline \`<script>\` so it renders immediately inside a sandboxed iframe.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are a principal full-stack web designer and front-end architect crafting clean, complete, dependency-free multi-file web applications ready to open in VS Code and preview live in the browser.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              projectName: {
                type: Type.STRING,
                description: 'Human-readable project title (e.g. "Aurora Coffee Roasters").',
              },
              slug: {
                type: Type.STRING,
                description: 'Kebab-case folder slug (e.g. "aurora-coffee-roasters").',
              },
              summary: {
                type: Type.STRING,
                description: '1-2 concise sentences summarizing the app design and interactive features built.',
              },
              framework: {
                type: Type.STRING,
                description: 'Project type label such as HTML/CSS/JS or Interactive Web App.',
              },
              previewHtml: {
                type: Type.STRING,
                description:
                  'Complete standalone <!DOCTYPE html> document with inline <style> and <script> for immediate iframe preview.',
              },
              files: {
                type: Type.ARRAY,
                description: 'Multi-file source tree (index.html, styles.css, app.js, README.md).',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    path: {
                      type: Type.STRING,
                      description: 'Relative filename such as index.html, styles.css, app.js, README.md.',
                    },
                    language: {
                      type: Type.STRING,
                      description: 'Language identifier (html, css, javascript, markdown, json).',
                    },
                    content: {
                      type: Type.STRING,
                      description: 'Complete file source code.',
                    },
                  },
                  required: ['path', 'language', 'content'],
                },
              },
            },
            required: ['projectName', 'slug', 'summary', 'framework', 'previewHtml', 'files'],
          },
        },
      });

      const parsed = JSON.parse(response.text ?? '{}') as {
        projectName?: string;
        slug?: string;
        summary?: string;
        framework?: string;
        previewHtml?: string;
        files?: Array<{ path?: string; language?: string; content?: string }>;
      };

      const cleanFiles = Array.isArray(parsed.files)
        ? parsed.files
            .filter(
              (f): f is { path: string; language?: string; content: string } =>
                typeof f?.path === 'string' &&
                f.path.trim().length > 0 &&
                typeof f?.content === 'string'
            )
            .slice(0, 10)
            .map((f) => ({
              path: f.path.trim().replace(/^[/\\]+/, '').replace(/\.\./g, ''),
              language: (f.language || 'text').trim(),
              content: f.content,
            }))
        : [];

      if (cleanFiles.length === 0) {
        res.status(502).json({ ok: false, error: 'Model returned an empty file set.' });
        return;
      }

      const rawSlug = (parsed.slug || requestedName || parsed.projectName || 'myra-web-app')
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);

      const fallbackHtmlFile = cleanFiles.find((f) => f.path.endsWith('.html'));
      const previewHtml =
        typeof parsed.previewHtml === 'string' && parsed.previewHtml.trim()
          ? parsed.previewHtml
          : fallbackHtmlFile?.content || '<html><body><p>Preview ready.</p></body></html>';

      res.json({
        ok: true,
        projectName: (parsed.projectName || requestedName || 'MYRA Web Project').trim(),
        slug: rawSlug || 'myra-web-app',
        summary: (parsed.summary || 'Custom web app generated by MYRA Studio.').trim(),
        framework: (parsed.framework || framework).trim(),
        previewHtml,
        files: cleanFiles,
      });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({
        ok: false,
        error: message || 'Unable to generate project right now.',
      });
    }
  });

  // Guarantee every unmatched /api/* route returns JSON 404 (never Vite/SPA HTML!)
  app.all('/api/*', (req, res) => {
    res.status(404).json({
      ok: false,
      error: `API endpoint not found: ${req.method} ${req.path}`,
      code: 'NOT_FOUND',
      status: 404,
    });
  });

  // Guarantee Express body-parser errors (malformed JSON, 413 too large) and uncaught /api errors return JSON
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      const errObj =
        err && typeof err === 'object'
          ? (err as { status?: number; statusCode?: number; type?: string; message?: string })
          : null;
      const isApiReq = req.path.startsWith('/api/') || req.originalUrl.startsWith('/api/');
      if (!isApiReq) {
        next(err);
        return;
      }
      if (errObj?.type === 'entity.parse.failed' || (err instanceof SyntaxError && errObj?.status === 400)) {
        res.status(400).json({
          ok: false,
          error: 'Invalid JSON request body.',
          code: 'INVALID_JSON',
          status: 400,
        });
        return;
      }
      if (errObj?.type === 'entity.too.large' || errObj?.status === 413 || errObj?.statusCode === 413) {
        res.status(413).json({
          ok: false,
          error: 'Request payload is too large. Please try again with a smaller image or message.',
          code: 'PAYLOAD_TOO_LARGE',
          status: 413,
        });
        return;
      }
      const status =
        typeof errObj?.status === 'number' && errObj.status >= 400 && errObj.status < 600
          ? errObj.status
          : typeof errObj?.statusCode === 'number' && errObj.statusCode >= 400 && errObj.statusCode < 600
            ? errObj.statusCode
            : 500;
      const message =
        errObj?.message && typeof errObj.message === 'string' && !errObj.message.includes('<')
          ? errObj.message
          : 'Internal server error.';
      console.error('[MYRA API Error]', req.method, req.originalUrl, err);
      res.status(status).json({
        ok: false,
        error: message,
        code: status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR',
        status,
      });
    }
  );

  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  const hasDistBuild = fs.existsSync(distIndexPath);
  const isProductionMode =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && hasDistBuild);

  if (isProductionMode) {
    app.use('/sekandar_sk', express.static(distDir));
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({
          ok: false,
          error: `API endpoint not found: ${req.method} ${req.path}`,
          code: 'NOT_FOUND',
          status: 404,
        });
        return;
      }
      if (
        req.path.startsWith('/ws/') ||
        /\.(?:js|mjs|css|map|wasm|png|jpe?g|svg|ico|webp|gif|woff2?|ttf|json|webmanifest|task)$/i.test(
          req.path
        )
      ) {
        res.status(404).end();
        return;
      }
      if (!fs.existsSync(distIndexPath)) {
        next();
        return;
      }
      res.sendFile(distIndexPath);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Match reverse-proxy (nginx) idle keep-alive timeouts to prevent sporadic HTTP 502 Bad Gateway resets
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 120_000;

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MYRA server listening on http://0.0.0.0:${PORT}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[MYRA Process] Unhandled promise rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[MYRA Process] Uncaught exception:', err);
});

startServer().catch((err) => {
  console.error('Failed to start MYRA server:', err);
  process.exit(1);
});
