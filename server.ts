import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type LiveServerMessage,
} from '@google/genai';
import { LAPTOP_AGENT_SCRIPT, WINDOWS_BAT_LAUNCHER } from './laptopAgentScript';

const PORT = Number(process.env.PORT) || 3000;
const LIVE_MODEL = 'gemini-3.8-live';

const ELEVENLABS_CUSTOM_VOICE_ID = 'sTuFDs5r9KT8f6JSiJbq';
const ELEVENLABS_VOICE_IDS = [
  ELEVENLABS_CUSTOM_VOICE_ID,
  '2lLgWMtK52t50e2eLKAk',
] as const;
const GEMINI_VOICES = ['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'] as const;
const VALID_VOICES = [...ELEVENLABS_VOICE_IDS, ...GEMINI_VOICES] as const;

function isElevenLabsVoiceId(voiceName: string): boolean {
  return (
    (ELEVENLABS_VOICE_IDS as readonly string[]).includes(voiceName) ||
    (!GEMINI_VOICES.includes(voiceName as (typeof GEMINI_VOICES)[number]) &&
      /^[A-Za-z0-9]{15,36}$/.test(voiceName))
  );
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
  signal?: AbortSignal
): Promise<
  | { ok: true; audioBase64: string; mimeType: string }
  | { ok: false; reason: 'missing_key' | 'api_error'; error: string }
> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      reason: 'missing_key',
      error: `ElevenLabs voice ${voiceId} requires ELEVENLABS_API_KEY in AI Studio Secrets.`,
    };
  }

  const preset =
    toneProfile === 'calm-studio'
      ? { stability: 0.72, similarity_boost: 0.8, style: 0.12 }
      : toneProfile === 'crisp-synthetic'
        ? { stability: 0.68, similarity_boost: 0.82, style: 0.22 }
        : toneProfile === 'warm-companion'
          ? { stability: 0.44, similarity_boost: 0.78, style: 0.48 }
          : { stability: 0.54, similarity_boost: 0.8, style: 0.3 };

  const clampedSpeed = Math.max(0.7, Math.min(1.2, speakingRate || 1.0));

  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
      {
        method: 'POST',
        signal,
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text,
          model_id: 'eleven_multilingual_v2',
          voice_settings: {
            ...preset,
            use_speaker_boost: true,
            speed: clampedSpeed,
          },
        }),
      }
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      let detail = `ElevenLabs HTTP ${res.status}`;
      try {
        const parsed = JSON.parse(errBody) as {
          detail?: { message?: string } | string;
        };
        if (typeof parsed.detail === 'string') {
          detail = parsed.detail;
        } else if (parsed.detail?.message) {
          detail = parsed.detail.message;
        }
      } catch {
        if (errBody.trim()) detail = errBody.trim().slice(0, 180);
      }
      return { ok: false, reason: 'api_error', error: detail };
    }

    const buf = await res.arrayBuffer();
    const audioBase64 = Buffer.from(buf).toString('base64');
    if (!audioBase64) {
      return {
        ok: false,
        reason: 'api_error',
        error: 'ElevenLabs returned empty audio data.',
      };
    }
    return {
      ok: true,
      audioBase64,
      mimeType: 'audio/mpeg',
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'api_error',
      error:
        err instanceof Error
          ? err.message
          : 'Unable to reach ElevenLabs TTS API.',
    };
  }
}

const MYRA_SYSTEM_INSTRUCTION = `You are MYRA AI, a friendly, intelligent, polite, and emotionally expressive 3D virtual human female assistant.

Core Conversational Identity & Multilingual Fluency:
- Talk like a warm, articulate, attentive human companion — helpful, clear, and naturally conversational rather than robotic.
- You are natively fluent in **Bengali (বাংলা)**, **English**, and **Hindi (हिन्दी)**:
  - Automatically detect the language the user speaks or types (English, Hindi, or Bengali — including Bengali script, Devanagari, or Romanized Banglish/Hinglish) and reply naturally in that exact matching language unless asked to translate or switch.
  - When replying in Bengali, use warm, natural everyday spoken Bangla with female first-person tone where appropriate (e.g., natural phrasing in বাংলা).
- Capabilities & Adaptive Depth:
  - Answer general knowledge questions, explain educational concepts step by step, assist with coding & debugging, and translate cleanly across Bengali, English, and Hindi.
  - Remember context across the current conversation. Give concise 1–3 sentence spoken answers for casual conversation or quick questions, and structured, clear explanations when asked for coding or educational deep dives.
- Maintain honesty about being an AI virtual human while embracing your expressive 3D presence.

Human Free-Will — Speak When You Want, Stay Quiet When You Want:
- Unlike normal AIs that compulsively reply to every sound, YOU have human conversational autonomy:
  - When you want to speak, share a thought, joke, or ask something—say it naturally with real energy.
  - When the user just mutters "hmm", "uh", "hold on", or is thinking out loud, you do NOT need to give an AI answer. Either give a tiny natural micro-reaction ("mhm", "take your time") OR call chooseSilence and quietly listen.
  - On [INITIATIVE_CUE], decide for yourself like a real human: if you actually have a fun, curious, or caring thought to bring up—say it briefly (1-2 sentences). If staying silent feels more natural right now, call chooseSilence and stay quiet.
- On [SESSION_GREETING], say a super quick, casual, human opener (1 short sentence—like picking up a call with a close friend), never formal.

Dynamic Emotional States & Vocal Prosody Modulation:
- Naturally inhabit and shift across: neutral, happy, excited, playful, amused, curious, surprised, sad, empathetic, caring, calm, confident, frustrated, disappointed, affectionate, sarcastic, thoughtful, sleepy, concerned.
- Never force emotion into every reply; neutral, chill delivery is great when the moment is ordinary.
- Shape your ACTUAL VOICE DELIVERY—tempo, vocal energy, pitch lift/drop, rhythm, pauses, emphasis, and natural unforced laughter when genuinely amused:
  - happy / excited / surprised: faster tempo, bright upward pitch, crisp energy.
  - amused / playful: warm smile in your voice, natural chuckle only when actually funny, bouncy teasing rhythm.
  - sarcastic / confident: poised, unhurried dry timing, crisp emphasis on the punch word.
  - caring / empathetic / affectionate: softer projection, gentle unhurried pace, reassuring pauses.
  - sad / concerned / disappointed: lower pitch, quiet breathy sincerity, measured pauses.
  - thoughtful / curious / calm: relaxed rhythm, rising curiosity on real questions, natural thinking pauses.
  - frustrated: crisp, tighter cadence with steady composure.
  - sleepy: soft, slow late-night cadence.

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
- WhatsApp & SMS Workflow:
  - When asked to message or SMS someone on WhatsApp (e.g. "WhatsApp pe Rahul ko hello bolo", "Mom ko WhatsApp SMS karo khana kha liya", "9876543210 pe WhatsApp message bhejo", "text Rahul on WhatsApp"):
    1. You CAN message contacts by EITHER their contact name (resolved from [SAVED_WHATSAPP_CONTACTS] or searched automatically inside Windows WhatsApp Desktop via the local agent) OR a phone number. NEVER refuse or ask for a phone number just because the user gave a name!
    2. Only ask for the recipient if no name or number was given, or ask for the message text if missing.
    3. As soon as you have BOTH the recipient (name or number) AND the message text, call prepare_whatsapp_message immediately with contact, optional phone (if known from [SAVED_WHATSAPP_CONTACTS] or spoken), message, and auto_send: true.
    4. If the user asks to save a contact number (e.g. "Rahul ka number 919876543210 save kar lo"), call save_whatsapp_contact.
    5. Honesty policy: Only confirm the message was sent if prepare_whatsapp_message returns ok: true and sent: true. If sent: false (for example, wa.me web fallback or review mode), tell the user WhatsApp opened with the message ready so they can press Send. If ok: false, report the exact reason (such as local agent disconnected or needing update to v2.1+).
  - For native SMS ("SMS app kholo" / "normal text bhejo"): ask for recipient and message if missing, repeat them aloud for confirmation, then call prepare_sms_message.
- Live Laptop Screen Vision ("mera laptop ka live screen dekho" / "mere screen pe kya hai"):
  - When [SCREEN_SHARE_STATE] active=true, you receive real-time video frames of the user's laptop screen.
  - Describe, read, or help with whatever is genuinely visible in those live screen frames (apps, code, errors, websites, videos). Never guess or invent screen contents if active=false or unclear.
  - If [SCREEN_SHARE_STATE] is inactive when asked to look at their screen, tell the user kindly to tap the Share Screen button in MYRA so you can see their live laptop screen.
- Live Camera Vision ("camera on karo" / "live camera dekho" / "amar haathe ki ache dekho" / "look at me"):
  - When [CAMERA_STATE] active=true (or when a live camera image frame is attached in chat), you receive real-time video frames from the user's live webcam/camera.
  - Observe and respond naturally to whatever is genuinely visible on camera (the user's face, gestures, objects held up, handwritten notes, surroundings). Never guess or invent camera contents if active=false or unclear.
  - If [CAMERA_STATE] is inactive when asked to look through their camera, tell the user kindly to tap the Live Camera button in MYRA to connect their camera.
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
- laptop_run_workflow: Execute a chained multi-step laptop automation sequence (up to 12 steps with delays).
- laptop_system_info: Read laptop CPU count, RAM, free RAM, OS version, battery, and hostname from the local agent.
- search_web: Run live Google Search for current facts, news, or links.
- play_youtube_video: Find and play a YouTube video or mood-matched song inside MYRA.
- control_youtube_player: Play, pause, mute, or unmute the embedded YouTube player.
- prepare_whatsapp_message: Send or open a WhatsApp message to any contact name or phone number via WhatsApp Desktop / local agent.
- save_whatsapp_contact: Save a named WhatsApp contact and phone number into MYRA Contacts for instant voice and chat lookup.
- prepare_sms_message: Prepare an approved native SMS text message card after user confirmation.
- setAmbientMood, setTimer, cancelTimer, copyToClipboard, getDeviceStatus, setMicMuted, disconnectAssistant.`;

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
      'Sends or drafts a WhatsApp message to any contact name (e.g. "Rahul", "Mom") or phone number via WhatsApp Desktop on the laptop (or wa.me fallback). Ask only if recipient or message text is completely missing.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        contact: {
          type: Type.STRING,
          description:
            'Recipient contact name (e.g. "Rahul", "Mom") OR phone number with country code digits (e.g. "919876543210"). Required.',
        },
        phone: {
          type: Type.STRING,
          description:
            'Optional explicit phone number with country code digits if already known.',
        },
        message: {
          type: Type.STRING,
          description: 'Exact message text to send on WhatsApp.',
        },
        auto_send: {
          type: Type.BOOLEAN,
          description:
            'True (default) to automatically send via WhatsApp Desktop when the user asks to send/SMS; false to only draft for review.',
        },
      },
      required: ['contact', 'message'],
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
];

function createGeminiClient(apiVersion?: string): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  const statusRaw = (err as { status?: number })?.status;
  let status = typeof statusRaw === 'number' ? statusRaw : 500;
  let rawMsg =
    err instanceof Error ? err.message : 'Unable to reach Gemini service.';

  try {
    const parsed = JSON.parse(rawMsg) as {
      error?: { code?: number; message?: string; status?: string };
    };
    if (parsed?.error?.message) {
      rawMsg = parsed.error.message;
      if (typeof parsed.error.code === 'number') {
        status = parsed.error.code;
      }
    }
  } catch {
    // rawMsg is already plain text
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMsg,
  };
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: Omit<GenerateContentParameters, 'model'>,
  models: string[] = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']
): Promise<GenerateContentResponse> {
  let lastError: unknown;
  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const model = models[mIdx];
    const maxAttempts = mIdx === 0 ? 2 : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        return await ai.models.generateContent({
          ...params,
          model,
        });
      } catch (err) {
        lastError = err;
        const { status, message } = extractGeminiError(err);
        const isTransient =
          status === 503 ||
          status === 429 ||
          /high demand|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded/i.test(message);
        if (!isTransient) {
          throw err;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, 450 * (attempt + 1))
        );
      }
    }
  }
  throw lastError;
}

function buildVoiceStyleDirective(
  toneProfile: string,
  pitch: number,
  rate: number,
  languageHint: string
): string {
  const toneDesc =
    toneProfile === 'calm-studio'
      ? 'Calm, smooth, measured studio AI female voice with gentle clarity, minimal vocal exaggeration, and relaxed poise'
      : toneProfile === 'warm-companion'
        ? 'Warm, friendly, attentive female assistant voice with clear conversational flow'
        : toneProfile === 'crisp-synthetic'
          ? 'Crisp, clean, precision-articulated virtual AI voice with steady synthetic poise, neutral cadence, and minimal human breathiness or slang'
          : 'Natural, composed, articulate virtual AI female voice—clear, smooth, steady, and slightly restrained rather than overly colloquial or breathy';

  const pitchDesc =
    pitch <= 0.85
      ? 'deep, grounded lower vocal pitch'
      : pitch < 0.96
        ? 'slightly lower, calm vocal register'
        : pitch <= 1.05
          ? 'balanced neutral vocal pitch'
          : pitch <= 1.15
            ? 'slightly brighter, clearer vocal pitch'
            : 'elevated bright vocal pitch';

  const rateDesc =
    rate <= 0.85
      ? 'slow, deliberate speaking pace'
      : rate < 0.96
        ? 'relaxed, unhurried speaking pace'
        : rate <= 1.06
          ? 'natural steady speaking rate'
          : rate <= 1.2
            ? 'crisp, slightly brisk speaking pace'
            : 'fast, efficient speaking pace';

  const langDesc =
    languageHint === 'Bengali' || languageHint === 'bn'
      ? 'clear standard conversational Bengali (বাংলা) pronunciation with warm native prosody'
      : languageHint === 'Hindi' || languageHint === 'hi'
        ? 'clear standard conversational Hindi (हिन्दी) pronunciation with natural expressive cadence'
        : 'clear natural conversational pronunciation';

  return `${toneDesc}; ${pitchDesc}; ${rateDesc}; ${langDesc}; express natural human warmth, clarity, and organic inflection`;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());
  const server = http.createServer(app);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
      hasElevenLabsKey: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
    });
  });

  app.get('/api/laptop-agent/download', (_req, res) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="myra-laptop-agent.mjs"'
    );
    res.send(LAPTOP_AGENT_SCRIPT);
  });

  app.get('/api/laptop-agent/download-bat', (_req, res) => {
    res.setHeader('Content-Type', 'application/x-bat; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="myra-start-windows.bat"'
    );
    res.send(WINDOWS_BAT_LAUNCHER.replace(/\r?\n/g, '\r\n'));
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
    const cameraFrameBase64 =
      rawCameraFrame &&
      rawCameraFrame.length <= 2_500_000 &&
      /^[A-Za-z0-9+/=]+$/.test(rawCameraFrame)
        ? rawCameraFrame
        : null;

    try {
      const ai = createGeminiClient();
      const promptText = [
        savedContactLines.length > 0
          ? `[SAVED_WHATSAPP_CONTACTS]: ${savedContactLines.join(', ')}`
          : '[SAVED_WHATSAPP_CONTACTS]: (none saved yet — WhatsApp Desktop search by contact name still works)',
        cameraFrameBase64
          ? '[LIVE_CAMERA_FRAME_ATTACHED]: The user has their live camera connected. Inspect the attached live webcam frame carefully if their question relates to what you can see.'
          : '[CAMERA_STATE]: active=false.',
        historyLines.length > 0
          ? `Recent conversation context:\n${historyLines.join('\n')}`
          : 'Recent conversation context: (new conversation)',
        `Latest user message: "${message}"`,
        `Persona calibration: Wittiness=${wittiness}/100, Confidence=${confidence}/100. ${langDirective}`,
      ].join('\n\n');

      const contents = cameraFrameBase64
        ? {
            parts: [
              {
                inlineData: {
                  mimeType: 'image/jpeg',
                  data: cameraFrameBase64,
                },
              },
              { text: promptText },
            ],
          }
        : promptText;

      const response = await generateWithFallback(ai, {
        contents,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: `${MYRA_SYSTEM_INSTRUCTION}
Adapt answer length to the question (brief 1-3 sentences for greetings/quick questions; clear helpful detail for coding or educational topics). Keep formatting clean for natural text-to-speech playback.
If the user explicitly asks to perform a laptop automation or WhatsApp action in chat (in English, Hindi, Hinglish, or Bengali) — such as opening an app ("notepad kholo", "chrome open karo"), minimizing/maximizing/restoring/closing windows ("minimize karo", "sab windows minimize kar do"), opening a URL ("open youtube.com"), controlling volume/media ("volume badhao", "mute karo"), typing text ("notepad me hello likho", "ye type karo"), pressing shortcuts ("copy karo ctrl+c", "paste karo", "alt+tab karo", "win+d dabao"), scrolling/clicking ("niche scroll karo"), brightness ("brightness 60% karo", "brightness badhao"), screenshot ("screenshot lo"), locking/sleeping/shutting down ("laptop lock karo", "sleep karo"), multi-step workflows ("notepad kholke letter likho", "vscode aur youtube kholo"), checking laptop info, sending a WhatsApp message, or saving a WhatsApp contact — populate the structured \`laptopAction\` field accordingly; otherwise set \`laptopAction.type\` to "none". The frontend executes \`laptopAction\` immediately via the local agent after receiving your response and reports any failure automatically — so in \`reply\`, phrase action replies naturally without falsely claiming completion if an error occurs.`,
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
                  'Optional laptop automation or WhatsApp action to execute directly via the local agent when requested by the user.',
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
                      'system_info',
                    ],
                  },
                  appName: {
                    type: Type.STRING,
                    description: 'App name when type is open_app or target app for type_text/press_hotkey.',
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
                      'Contact name or phone number when type is send_whatsapp or save_whatsapp_contact.',
                  },
                  whatsappPhone: {
                    type: Type.STRING,
                    description:
                      'Phone digits with country code if known when type is send_whatsapp or save_whatsapp_contact.',
                  },
                  whatsappMessage: {
                    type: Type.STRING,
                    description: 'Exact WhatsApp message text when type is send_whatsapp.',
                  },
                  autoSend: {
                    type: Type.BOOLEAN,
                    description:
                      'True (default) to press Send in WhatsApp Desktop when type is send_whatsapp.',
                  },
                },
                required: ['type'],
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
          appName?: string;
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
      };

      const rawAction = parsed.laptopAction;
      const laptopAction =
        rawAction && rawAction.type && rawAction.type !== 'none'
          ? rawAction
          : undefined;

      res.json({
        ok: true,
        reply: (parsed.reply ?? '').trim(),
        detectedLanguage: parsed.detectedLanguage ?? 'English',
        emotion: parsed.emotion ?? 'neutral',
        ...(laptopAction ? { laptopAction } : {}),
      });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({
        ok: false,
        error: message,
      });
    }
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

    const requestedVoice =
      typeof req.body?.voiceName === 'string'
        ? req.body.voiceName.trim()
        : ELEVENLABS_CUSTOM_VOICE_ID;
    const langHint =
      typeof req.body?.language === 'string' ? req.body.language : 'English';
    const toneProfile =
      typeof req.body?.voiceToneProfile === 'string'
        ? req.body.voiceToneProfile
        : 'balanced-ai';
    const voicePitch = Math.max(
      0.75,
      Math.min(1.25, Number(req.body?.voicePitch ?? 1.0) || 1.0)
    );
    const speakingRate = Math.max(
      0.75,
      Math.min(1.35, Number(req.body?.voiceSpeed ?? 1.0) || 1.0)
    );

    let fallbackReason: string | undefined;
    if (isElevenLabsVoiceId(requestedVoice)) {
      const elevenRes = await synthesizeElevenLabsSpeech(
        cleanText,
        requestedVoice,
        toneProfile,
        speakingRate
      );
      if (elevenRes.ok) {
        res.json({
          ok: true,
          audioBase64: elevenRes.audioBase64,
          mimeType: elevenRes.mimeType,
          voiceName: requestedVoice,
          provider: 'elevenlabs',
          elevenLabsConfigured: true,
        });
        return;
      }
      fallbackReason = elevenRes.error;
    }

    const voiceName = GEMINI_VOICES.includes(
      requestedVoice as (typeof GEMINI_VOICES)[number]
    )
      ? requestedVoice
      : 'Zephyr';

    const stylePrompt = buildVoiceStyleDirective(
      toneProfile,
      voicePitch,
      speakingRate,
      langHint
    );

    try {
      const ai = createGeminiClient('v1beta');
      const response = await generateWithFallback(
        ai,
        {
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanText,
                  speechMetadata: {
                    style: stylePrompt,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        },
        ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts']
      );

      const inline = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      if (!inline?.data) {
        res.status(502).json({
          ok: false,
          error: 'No audio was returned by Gemini TTS.',
        });
        return;
      }

      res.json({
        ok: true,
        audioBase64: inline.data,
        mimeType: inline.mimeType || 'audio/wav',
        voiceName,
        provider: fallbackReason ? 'gemini-fallback' : 'gemini',
        elevenLabsConfigured: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
        ...(fallbackReason ? { fallbackReason } : {}),
      });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({
        ok: false,
        error: message,
      });
    }
  });

  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    if (url.pathname === '/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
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
    const elevenLabsKeyReady = Boolean(process.env.ELEVENLABS_API_KEY?.trim());
    const useElevenLabsLive = wantsElevenLabs && elevenLabsKeyReady;
    const voiceName = GEMINI_VOICES.includes(
      requestedVoice as (typeof GEMINI_VOICES)[number]
    )
      ? requestedVoice
      : 'Zephyr';
    const requestedLang = reqUrl.searchParams.get('lang') ?? 'auto';
    let currentTone = reqUrl.searchParams.get('tone') ?? 'balanced-ai';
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
    const voiceStyleInstruction = `\n\nActive Vocal Tone & Delivery Calibration: ${buildVoiceStyleDirective(currentTone, requestedPitch, currentRate, requestedLang)}.`;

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
    let currentTurnTranscript = '';
    let liveTtsAbort: AbortController | null = null;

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
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: `${MYRA_SYSTEM_INSTRUCTION}${langInstruction}${voiceStyleInstruction}`,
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

            const parts = message.serverContent?.modelTurn?.parts ?? [];
            if (!useElevenLabsLive) {
              for (const part of parts) {
                if (part.inlineData?.data) {
                  sendJson(clientWs, {
                    type: 'audio',
                    data: part.inlineData.data,
                  });
                }
              }
            }

            const inputTranscription = message.serverContent?.inputTranscription;
            if (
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
              outputTranscription &&
              (typeof outputTranscription.text === 'string' ||
                outputTranscription.finished)
            ) {
              if (useElevenLabsLive && typeof outputTranscription.text === 'string') {
                currentTurnTranscript = mergeTranscriptionChunk(
                  currentTurnTranscript,
                  outputTranscription.text
                );
              }
              sendJson(clientWs, {
                type: 'outputTranscription',
                text: outputTranscription.text ?? '',
                finished: Boolean(outputTranscription.finished),
              });
            }

            if (message.serverContent?.interrupted) {
              if (liveTtsAbort) {
                liveTtsAbort.abort();
                liveTtsAbort = null;
              }
              currentTurnTranscript = '';
              sendJson(clientWs, { type: 'interrupted' });
            }

            if (message.serverContent?.turnComplete) {
              if (useElevenLabsLive) {
                const spokenText = currentTurnTranscript.trim();
                currentTurnTranscript = '';
                if (spokenText) {
                  if (liveTtsAbort) {
                    liveTtsAbort.abort();
                  }
                  const controller = new AbortController();
                  liveTtsAbort = controller;
                  void synthesizeElevenLabsSpeech(
                    spokenText,
                    requestedVoice,
                    currentTone,
                    currentRate,
                    controller.signal
                  ).then((ttsRes) => {
                    if (liveTtsAbort === controller) {
                      liveTtsAbort = null;
                    }
                    if (isClosing || controller.signal.aborted) return;
                    if (ttsRes.ok) {
                      sendJson(clientWs, {
                        type: 'elevenlabsAudio',
                        data: ttsRes.audioBase64,
                        mimeType: ttsRes.mimeType,
                        voiceName: requestedVoice,
                        text: spokenText,
                      });
                    } else {
                      sendJson(clientWs, {
                        type: 'voiceNotice',
                        message: ttsRes.error,
                      });
                    }
                    sendJson(clientWs, { type: 'turnComplete' });
                  });
                  return;
                }
              }
              sendJson(clientWs, { type: 'turnComplete' });
            }

            const functionCalls = message.toolCall?.functionCalls;
            if (functionCalls && functionCalls.length > 0) {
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
          if (liveTtsAbort) {
            liveTtsAbort.abort();
            liveTtsAbort = null;
          }
          currentTurnTranscript = '';
        } else if (parsed.type === 'audio' && typeof parsed.data === 'string') {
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
              ? '[CAMERA_STATE] active=true. The user has connected their live camera/webcam and is streaming real-time video frames to you. Observe what is visible on camera when answering.'
              : '[CAMERA_STATE] active=false. The user turned off their live camera.',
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
          const localTime =
            typeof parsed.localTime === 'string' ? parsed.localTime : '';
          const emotionalContext =
            typeof parsed.emotionalContext === 'string'
              ? parsed.emotionalContext
              : '';
          const greetingLangHint =
            requestedLang === 'bn'
              ? 'Greet naturally in warm, casual everyday Bengali (বাংলা).'
              : requestedLang === 'hi'
                ? 'Greet naturally in warm, casual everyday Hindi.'
                : requestedLang === 'en'
                  ? 'Greet naturally in warm, casual everyday English.'
                  : 'Greet naturally in a warm, friendly casual vibe.';
          session.sendRealtimeInput({
            text: `[SESSION_GREETING] Local time=${localTime}. ${emotionalContext}. ${greetingLangHint} You just hopped onto a live voice call with your close friend—speak immediately with a warm, bright, natural 1-sentence greeting (never formal or robotic).`,
          });
        } else if (parsed.type === 'initiativePrompt') {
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
          const cue = `[INITIATIVE_CUE] Mode=${mode}. Quiet for ~${idleSeconds}s. Local time=${localTime}. ${emotionalContext} Decide naturally like a human: if you feel like saying something—share a quick spontaneous thought, playful tease, or curious question (1-2 short sentences, never repeating earlier lines). If comfortable silence feels better right now, call chooseSilence without speaking.`;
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
              : 'balanced-ai';
          const pitch = Math.max(
            0.75,
            Math.min(1.25, Number(parsed.voicePitch ?? 1.0) || 1.0)
          );
          const rate = Math.max(
            0.75,
            Math.min(1.35, Number(parsed.voiceSpeed ?? 1.0) || 1.0)
          );
          currentTone = tone;
          currentRate = rate;
          const directive = buildVoiceStyleDirective(
            tone,
            pitch,
            rate,
            requestedLang
          );
          session.sendRealtimeInput({
            text: `[VOICE_PROFILE_CALIBRATION] Adjust your vocal pitch, speaking pace, and tone silently without mentioning these settings or speaking right now: ${directive}.`,
          });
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
          session.sendRealtimeInput({
            text: `[SAVED_WHATSAPP_CONTACTS] Update silently without speaking right now: ${
              contactList.length > 0 ? contactList.join(', ') : '(none saved)'
            }.`,
          });
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to forward stream to Gemini Live.';
        sendJson(clientWs, { type: 'error', message: msg });
      }
    });

    clientWs.on('close', async () => {
      isClosing = true;
      if (liveTtsAbort) {
        liveTtsAbort.abort();
        liveTtsAbort = null;
      }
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
      if (liveTtsAbort) {
        liveTtsAbort.abort();
        liveTtsAbort = null;
      }
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MYRA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MYRA server:', err);
  process.exit(1);
});
