'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ApiError, askMatch } from '@/lib/api';

interface AskTabProps {
  matchId: string;
}

interface QaTurn {
  id: string;
  question: string;
  answer: string;
  pending?: boolean;
  isError?: boolean;
}

interface BrowserSpeechRecognition extends EventTarget {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

interface SpeechRecognitionResultEvent {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
  };
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'What is the current score and run rate?',
  'Who has taken the most wickets?',
  'Who won the toss?',
];

const emptySubscribe = () => () => {};

export function AskTab({ matchId }: AskTabProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<QaTurn[]>([]);
  const speechSupported = useSyncExternalStore(
    emptySubscribe,
    () => getSpeechRecognitionCtor() !== null,
    () => false
  );
  const [listening, setListening] = useState(false);
  const [speakAnswers, setSpeakAnswers] = useState(true);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function speakText(text: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.05;
    window.speechSynthesis.speak(utterance);
  }

  async function submitQuestion(qText: string, shouldSpeak = false) {
    const trimmed = qText.trim();
    if (!trimmed || loading) return;

    const turnId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setLoading(true);
    setQuestion('');
    setVoiceError(null);
    setHistory((prev) => [
      { id: turnId, question: trimmed, answer: '', pending: true },
      ...prev,
    ]);

    try {
      const { answer } = await askMatch(matchId, trimmed);
      setHistory((prev) =>
        prev.map((item) =>
          item.id === turnId ? { ...item, answer, pending: false } : item
        )
      );
      if (shouldSpeak && speakAnswers) {
        speakText(answer);
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to reach AI analyst.';
      setHistory((prev) =>
        prev.map((item) =>
          item.id === turnId ? { ...item, answer: msg, pending: false, isError: true } : item
        )
      );
    } finally {
      setLoading(false);
    }
  }

  function toggleVoiceInput() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError('Voice recognition is not supported in this browser (try Chrome/Edge).');
      return;
    }

    setVoiceError(null);
    const recognition = new Ctor();
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    let finalTranscript = '';

    recognition.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const alt = res?.[0]?.transcript ?? '';
        combined += alt;
        if (res?.isFinal) {
          finalTranscript = combined.trim();
        }
      }
      setQuestion(combined);
    };

    recognition.onerror = (event) => {
      setListening(false);
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setVoiceError(`Microphone error: ${event.error}`);
      }
    };

    recognition.onend = () => {
      setListening(false);
      if (finalTranscript) {
        void submitQuestion(finalTranscript, true);
      }
    };

    setListening(true);
    recognition.start();
  }

  return (
    <section className="space-y-4">
      <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-slate-900">Ask the Match (Voice + AI)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Answers strictly from stored match balls — never invents stats and refuses unrecorded info.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSpeakAnswers((s) => !s)}
            aria-pressed={speakAnswers}
            className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
              speakAnswers
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {speakAnswers ? '🔊 Voice Reply On' : '🔇 Voice Reply Off'}
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(question, false);
          }}
          className="flex gap-2"
        >
          <label htmlFor="ask-input" className="sr-only">
            Ask a question about the match
          </label>
          <input
            id="ask-input"
            type="text"
            maxLength={500}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={listening ? 'Listening... speak your question' : 'e.g. Who is the top scorer?'}
            className="min-w-0 flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="button"
            onClick={toggleVoiceInput}
            disabled={loading}
            aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
            title={speechSupported ? 'Voice Ask the Match' : 'Voice input unsupported in this browser'}
            className={`shrink-0 px-2.5 sm:px-3 py-2 rounded-lg border text-sm font-bold transition ${
              listening
                ? 'bg-rose-600 text-white border-rose-500 animate-pulse'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
            }`}
          >
            {listening ? '⏹' : '🎙️'}
          </button>
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="shrink-0 px-3 sm:px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold disabled:opacity-50"
          >
            {loading ? 'Sending...' : 'Ask'}
          </button>
        </form>

        {voiceError && (
          <p role="alert" className="mt-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-lg">
            {voiceError}
          </p>
        )}

        <div className="flex flex-wrap gap-1.5 mt-3">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={loading}
              onClick={() => submitQuestion(s, false)}
              className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 text-xs text-slate-700 transition"
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {history.length === 0 ? (
        <div className="p-6 rounded-xl bg-white border border-slate-200 text-center text-sm text-slate-500">
          Tap the mic 🎙️, pick a suggestion, or type any question about live match stats.
        </div>
      ) : (
        <div className="space-y-2.5" aria-live="polite">
          {history.map((item) => (
            <article
              key={item.id}
              className={`p-4 rounded-xl border ${
                item.isError
                  ? 'bg-rose-50 border-rose-200'
                  : item.pending
                    ? 'bg-emerald-50/50 border-emerald-200'
                    : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-bold text-emerald-700">Q: {item.question}</p>
                {!item.isError && !item.pending && (
                  <button
                    type="button"
                    onClick={() => speakText(item.answer)}
                    className="text-xs text-slate-500 hover:text-emerald-700 shrink-0"
                    aria-label="Read answer aloud"
                  >
                    🔊 Listen
                  </button>
                )}
              </div>
              {item.pending ? (
                <div className="mt-2 flex items-center gap-2 text-xs font-medium text-emerald-700">
                  <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
                  <span>Sending to AI analyst...</span>
                </div>
              ) : (
                <p className="mt-1.5 text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                  {item.answer}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
