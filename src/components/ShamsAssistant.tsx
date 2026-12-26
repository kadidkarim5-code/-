import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  Loader2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  describeActionArabic,
  detectWakeWord,
  parseLocalSpatialCommand,
  type ShamsAction,
  type ShamsTurn,
} from '../utils/shamsAssistant';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: Event & { error?: string }) => void) | null;
  onend: (() => void) | null;
}

interface ChatMessage extends ShamsTurn {
  id: string;
  actionLabel?: string;
  isError?: boolean;
}

interface ShamsAssistantProps {
  open: boolean;
  stereoEye?: 'left' | 'right';
  systemContext: string;
  onOpen: () => void;
  onClose: () => void;
  onExecuteAction: (action: ShamsAction) => void;
  onNotify: (msg: string) => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const QUICK_PROMPTS = [
  'افتح يوتيوب',
  'افتح كروم',
  'وضع الخوذة',
  'ما هي أقرب مجرة؟',
];

const WELCOME_MSG: ChatMessage = {
  id: 'shams-welcome',
  role: 'assistant',
  text: 'أهلاً بك، أنا شمس الدين. نادِني بقول «شمس الدين» للتحكم في النوافذ والتطبيقات أو اسألني أي سؤال مثل مساعد ذكاء اصطناعي متكامل.',
};

export const ShamsAssistant = memo(function ShamsAssistant({
  open,
  stereoEye,
  systemContext,
  onOpen,
  onClose,
  onExecuteAction,
  onNotify,
}: ShamsAssistantProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MSG]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [wakeEnabled, setWakeEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const [awaitingCommand, setAwaitingCommand] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [voiceOutput, setVoiceOutput] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [micError, setMicError] = useState('');

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const wakeEnabledRef = useRef(wakeEnabled);
  wakeEnabledRef.current = wakeEnabled;
  const awaitingCommandRef = useRef(awaitingCommand);
  awaitingCommandRef.current = awaitingCommand;
  const voiceOutputRef = useRef(voiceOutput);
  voiceOutputRef.current = voiceOutput;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const systemContextRef = useRef(systemContext);
  systemContextRef.current = systemContext;
  const onExecuteRef = useRef(onExecuteAction);
  onExecuteRef.current = onExecuteAction;
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const awaitingTimerRef = useRef<number | null>(null);

  const isStereo = Boolean(stereoEye);
  const isSecondaryMirror = stereoEye === 'right';
  const speechSupported = Boolean(getSpeechRecognitionCtor());

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, thinking, liveTranscript]);

  const stopSpeaking = useCallback(() => {
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // Ignore synthesis unavailability
    }
    setSpeaking(false);
  }, []);

  const speakArabic = useCallback((text: string) => {
    if (!voiceOutputRef.current || typeof window === 'undefined' || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'ar-SA';
      utter.rate = 1.03;
      utter.pitch = 1.0;
      const voices = window.speechSynthesis.getVoices?.() ?? [];
      const arabicVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith('ar-sa')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('ar'));
      if (arabicVoice) utter.voice = arabicVoice;
      utter.onstart = () => setSpeaking(true);
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utter);
    } catch {
      setSpeaking(false);
    }
  }, []);

  const appendMessage = useCallback((msg: Omit<ChatMessage, 'id'>) => {
    setMessages((prev) => [
      ...prev.slice(-24),
      { ...msg, id: `shams-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` },
    ]);
  }, []);

  const sendPrompt = useCallback(
    async (rawPrompt: string) => {
      const clean = rawPrompt.trim();
      if (!clean) return;
      setInput('');
      setLiveTranscript('');
      setMicError('');
      setAwaitingCommand(false);
      if (awaitingTimerRef.current) window.clearTimeout(awaitingTimerRef.current);

      appendMessage({ role: 'user', text: clean });

      // 1. Instant zero-latency spatial OS command handling
      const localAction = parseLocalSpatialCommand(clean);
      if (localAction.type !== 'none') {
        onExecuteRef.current(localAction);
        const reply = describeActionArabic(localAction);
        appendMessage({ role: 'assistant', text: reply, actionLabel: reply });
        speakArabic(reply);
        return;
      }

      // 2. Full ChatGPT-style AI reasoning + optional tool action via server-side Gemini
      setThinking(true);
      try {
        const history: ShamsTurn[] = messagesRef.current
          .filter((m) => m.id !== WELCOME_MSG.id && !m.isError)
          .slice(-8)
          .map((m) => ({ role: m.role, text: m.text }));

        const resp = await fetch('/api/assistant/shams', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: clean,
            history,
            context: systemContextRef.current,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          reply?: string;
          action?: ShamsAction;
          error?: string;
        };

        if (!resp.ok) {
          const errMsg = data.error || 'تعذّر الاتصال بشمس الدين حالياً.';
          appendMessage({ role: 'assistant', text: errMsg, isError: true });
          speakArabic(errMsg);
          return;
        }

        const action = data.action && data.action.type !== 'none' ? data.action : undefined;
        let actionLabel: string | undefined;
        if (action) {
          onExecuteRef.current(action);
          actionLabel = describeActionArabic(action) || undefined;
        }
        const replyText = data.reply?.trim() || actionLabel || 'حسناً، تم.';
        appendMessage({ role: 'assistant', text: replyText, actionLabel });
        speakArabic(replyText);
      } catch {
        const errMsg = 'حدث خطأ في الشبكة أثناء التواصل مع شمس الدين.';
        appendMessage({ role: 'assistant', text: errMsg, isError: true });
      } finally {
        setThinking(false);
      }
    },
    [appendMessage, speakArabic],
  );

  // Stop speech recognition cleanly on unmount
  useEffect(() => {
    if (isSecondaryMirror) return;
    return () => {
      if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
      if (awaitingTimerRef.current) window.clearTimeout(awaitingTimerRef.current);
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      stopSpeaking();
    };
  }, [isSecondaryMirror, stopSpeaking]);

  const startRecognitionLoop = useCallback(
    (singleShot = false) => {
      if (isSecondaryMirror) return;
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setMicError('متصفحك لا يدعم التعرّف على الصوت مباشرة. يمكنك الكتابة لشمس الدين أدناه.');
        setWakeEnabled(false);
        return;
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore
        }
      }

      const rec = new Ctor();
      rec.lang = 'ar-SA';
      rec.continuous = !singleShot;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (event) => {
        let finalText = '';
        let interimText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item[0]?.transcript ?? '';
          if (item.isFinal) finalText += text + ' ';
          else interimText += text + ' ';
        }

        const display = (finalText || interimText).trim();
        if (display) setLiveTranscript(display);

        const settled = finalText.trim();
        if (!settled) return;

        // Manual push-to-talk mode: immediately execute/ask
        if (singleShot) {
          setLiveTranscript('');
          onOpenRef.current();
          sendPrompt(settled);
          return;
        }

        // Continuous Wake-Word Mode ("شمس الدين")
        const wake = detectWakeWord(settled);
        if (wake.triggered) {
          stopSpeaking();
          onOpenRef.current();
          onNotifyRef.current('شمس الدين يستمع إليك...');
          if (wake.command) {
            sendPrompt(wake.command);
          } else {
            setAwaitingCommand(true);
            setLiveTranscript('');
            const greet = 'نعم، أنا شمس الدين. تفضل بسؤالك أو أمرك.';
            appendMessage({ role: 'assistant', text: greet });
            speakArabic(greet);
            if (awaitingTimerRef.current) window.clearTimeout(awaitingTimerRef.current);
            awaitingTimerRef.current = window.setTimeout(() => {
              setAwaitingCommand(false);
            }, 9000);
          }
          return;
        }

        if (awaitingCommandRef.current) {
          sendPrompt(settled);
        }
      };

      rec.onerror = (event) => {
        const errCode = event.error ?? '';
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          setMicError('تم رفض إذن الميكروفون. اسمح بالوصول للميكروفون من إعدادات المتصفح.');
          setWakeEnabled(false);
          setListening(false);
        } else if (errCode === 'no-speech' || errCode === 'aborted') {
          // Benign silence — handled by auto-restart in onend
        } else {
          setMicError('تعذّر التقاط الصوت مؤقتاً، حاول مجدداً.');
        }
      };

      rec.onend = () => {
        setListening(false);
        if (!singleShot && wakeEnabledRef.current) {
          restartTimerRef.current = window.setTimeout(() => {
            if (wakeEnabledRef.current) startRecognitionLoop(false);
          }, 350);
        }
      };

      try {
        setMicError('');
        rec.start();
        recognitionRef.current = rec;
        setListening(true);
      } catch {
        setListening(false);
      }
    },
    [isSecondaryMirror, sendPrompt, stopSpeaking, appendMessage, speakArabic],
  );

  const toggleWakeMode = useCallback(() => {
    if (wakeEnabled) {
      setWakeEnabled(false);
      setAwaitingCommand(false);
      setLiveTranscript('');
      if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore
      }
      setListening(false);
      onNotifyRef.current('تم إيقاف الاستماع لكلمة «شمس الدين»');
    } else {
      setWakeEnabled(true);
      startRecognitionLoop(false);
      onNotifyRef.current('تم تفعيل الاستماع — نادِ «شمس الدين» بأي وقت');
    }
  }, [wakeEnabled, startRecognitionLoop]);

  const handlePushToTalk = useCallback(() => {
    stopSpeaking();
    if (listening && !wakeEnabled) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setListening(false);
      return;
    }
    if (wakeEnabled) {
      setAwaitingCommand(true);
      onNotifyRef.current('تفضل بالتحدث إلى شمس الدين الآن');
      if (awaitingTimerRef.current) window.clearTimeout(awaitingTimerRef.current);
      awaitingTimerRef.current = window.setTimeout(() => setAwaitingCommand(false), 9000);
      return;
    }
    startRecognitionLoop(true);
  }, [listening, wakeEnabled, stopSpeaking, startRecognitionLoop]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || thinking) return;
    sendPrompt(input);
  };

  if (!open) return null;

  return (
    <div
      role={isSecondaryMirror ? undefined : 'dialog'}
      aria-modal={isSecondaryMirror ? undefined : 'false'}
      aria-hidden={isSecondaryMirror ? true : undefined}
      aria-label={isSecondaryMirror ? undefined : 'المساعد الصوتي الذكي شمس الدين'}
      data-testid={stereoEye ? `shams-assistant-${stereoEye}` : 'shams-assistant'}
      className={`${isStereo ? 'absolute inset-0 p-2 pb-14' : 'fixed inset-0 p-3 pb-20 sm:p-6 sm:pb-24'} pointer-events-none z-[986] flex items-end justify-center sm:justify-start`}
    >
      <div
        className={`vision-glass animate-window-in flex w-full flex-col overflow-hidden rounded-[30px] text-white ${
          isSecondaryMirror ? 'pointer-events-none' : 'pointer-events-auto'
        } ${
          isStereo ? 'max-h-[76%] max-w-full' : 'max-h-[74vh] max-w-md'
        }`}
      >
        {/* Header with Luminous AI Orb */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/15 bg-slate-950/35 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <span
              className={`relative flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 via-sky-400 to-indigo-500 text-slate-950 shadow-lg ${
                listening || awaitingCommand || thinking || speaking ? 'animate-pulse' : ''
              }`}
            >
              <Sparkles className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold leading-tight">شمس الدين</h2>
              <p className="truncate text-[11px] text-white/75">
                {thinking
                  ? 'يفكر في الإجابة...'
                  : speaking
                    ? 'يتحدث الآن...'
                    : awaitingCommand
                      ? 'جاهز لسماع أمرك...'
                      : wakeEnabled && listening
                        ? 'يستمع لكلمة «شمس الدين»'
                        : 'مساعد صوتي وذكاء اصطناعي'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                if (speaking) stopSpeaking();
                setVoiceOutput((v) => !v);
              }}
              aria-label={voiceOutput ? 'كتم صوت شمس الدين' : 'تفعيل صوت شمس الدين'}
              aria-pressed={voiceOutput}
              title="الرد الصوتي"
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                voiceOutput ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-white/5 text-white/45'
              }`}
            >
              {voiceOutput ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                setMessages([WELCOME_MSG]);
              }}
              aria-label="مسح المحادثة"
              title="مسح المحادثة"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                onClose();
              }}
              aria-label="إغلاق نافذة شمس الدين"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/30"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Continuous Wake Word Switch */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-white/5 px-3.5 py-2">
          <span className="text-[11px] text-white/85">
            النداء التلقائي: <strong className="text-amber-300">«يا شمس الدين»</strong>
          </span>
          <button
            type="button"
            onClick={toggleWakeMode}
            aria-pressed={wakeEnabled}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              wakeEnabled
                ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            {wakeEnabled ? <Mic className="h-3 w-3" /> : <MicOff className="h-3 w-3" />}
            <span>{wakeEnabled ? 'مفعّل' : 'تشغيل'}</span>
          </button>
        </div>

        {/* Chat Messages */}
        <div
          ref={scrollRef}
          className="spatial-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3.5 py-3"
        >
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col gap-1 ${m.role === 'user' ? 'items-start' : 'items-end'}`}
            >
              <div
                dir="auto"
                className={`max-w-[90%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-sky-500/80 text-white'
                    : m.isError
                      ? 'border border-rose-400/40 bg-rose-950/60 text-rose-100'
                      : 'border border-white/15 bg-white/12 text-white'
                }`}
              >
                {m.text}
              </div>
              {m.actionLabel && (
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                  {m.actionLabel}
                </span>
              )}
            </div>
          ))}

          {liveTranscript && (
            <div className="flex items-start">
              <div className="max-w-[90%] rounded-2xl border border-amber-300/35 bg-amber-400/15 px-3 py-1.5 text-xs text-amber-100">
                {liveTranscript}…
              </div>
            </div>
          )}

          {thinking && (
            <div className="flex items-center justify-end gap-1.5 text-xs text-white/75">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>شمس الدين يفكر…</span>
            </div>
          )}
        </div>

        {/* Quick Chips */}
        {!isStereo && (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-3.5 pb-2">
            {QUICK_PROMPTS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={thinking}
                onClick={() => sendPrompt(chip)}
                className="shrink-0 whitespace-nowrap rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] text-white/90 hover:bg-white/20 disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        {/* Mic Error Hint */}
        {(micError || !speechSupported) && (
          <p className="shrink-0 px-3.5 pb-1.5 text-[10px] text-amber-200">
            {micError || 'يمكنك الكتابة مباشرة لشمس الدين إذا لم يدعم متصفحك الميكروفون.'}
          </p>
        )}

        {/* Voice / Text Input Composer */}
        <form
          onSubmit={handleSubmit}
          className="flex shrink-0 items-center gap-1.5 border-t border-white/15 bg-slate-950/40 p-2.5"
        >
          <button
            type="button"
            onClick={handlePushToTalk}
            aria-label="تحدث إلى شمس الدين"
            title="تحدث عبر الميكروفون"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
              listening || awaitingCommand
                ? 'bg-amber-400 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.7)]'
                : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            <Mic className="h-4 w-4" />
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="اسأل شمس الدين أو أعطه أمراً..."
            aria-label="رسالة إلى شمس الدين"
            className="min-w-0 flex-1 rounded-full border border-white/15 bg-black/35 px-3.5 py-2 text-xs text-white placeholder:text-white/55 focus:outline-none focus:ring-2 focus:ring-amber-300/60"
          />

          <button
            type="submit"
            disabled={!input.trim() || thinking}
            aria-label="إرسال إلى شمس الدين"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-400 text-slate-950 transition-colors hover:bg-amber-300 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
});
