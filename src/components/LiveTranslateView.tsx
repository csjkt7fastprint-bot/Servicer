import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Languages,
  Mic,
  MicOff,
  Radio,
  Send,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { authFetch, getFirebaseIdToken } from '../lib/firebase.ts';

interface TranscriptEntry {
  id: number;
  kind: 'input' | 'output';
  text: string;
  timestamp: string;
}

const TARGET_LANGUAGES = [
  { code: 'en', label: 'English (Inggris)' },
  { code: 'id', label: 'Bahasa Indonesia' },
  { code: 'zh-CN', label: 'Mandarin (中文)' },
  { code: 'ja', label: 'Jepang (日本語)' },
  { code: 'ko', label: 'Korea (한국어)' },
  { code: 'ar', label: 'Arab (العربية)' },
  { code: 'es', label: 'Spanyol (Español)' },
];

const VOICE_OPTIONS = [
  { value: '', label: 'Otomatis (Ikuti Suara Pembicara)' },
  { value: 'Zephyr', label: 'Zephyr (Jernih)' },
  { value: 'Kore', label: 'Kore (Tegas)' },
  { value: 'Puck', label: 'Puck (Hangat)' },
  { value: 'Charon', label: 'Charon (Berat)' },
];

function float32ToBase64Pcm16(float32Array: Float32Array): string {
  const int16 = new Int16Array(float32Array.length);
  for (let i = 0; i < float32Array.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32Array[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca rekaman audio.'));
    reader.readAsDataURL(blob);
  });
}

export function LiveTranslateView() {
  const [targetLanguageCode, setTargetLanguageCode] = useState('en');
  const [voiceName, setVoiceName] = useState('');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [transportMode, setTransportMode] = useState<'realtime-ws' | 'serverless-http'>(
    () =>
      typeof window !== 'undefined' && window.location.hostname.endsWith('.vercel.app')
        ? 'serverless-http'
        : 'realtime-ws',
  );
  const [error, setError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);

  // Serverless HTTP voice & text controls
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [isTranslatingHttp, setIsTranslatingHttp] = useState(false);
  const [textInput, setTextInput] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const entryCounterRef = useRef<number>(1);
  const wsReadyRef = useRef<boolean>(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const clearScheduledPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore already stopped source
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const stopSession = useCallback(() => {
    clearScheduledPlayback();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    wsReadyRef.current = false;
    setStatus('idle');
  }, [clearScheduledPlayback]);

  useEffect(() => {
    return () => {
      stopSession();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [stopSession]);

  const appendTranscript = useCallback(
    (kind: 'input' | 'output', text: string, forceNewEntry = false) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      const nowLabel = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      setTranscripts((prev) => {
        const last = prev[prev.length - 1];
        if (!forceNewEntry && last && last.kind === kind) {
          const updated = [...prev];
          updated[updated.length - 1] = {
            ...last,
            text: `${last.text} ${cleaned}`.trim(),
            timestamp: nowLabel,
          };
          return updated;
        }
        const nextId = entryCounterRef.current++;
        return [
          ...prev,
          {
            id: nextId,
            kind,
            text: cleaned,
            timestamp: nowLabel,
          },
        ];
      });
    },
    [],
  );

  const speakTranslatedText = useCallback(
    (text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = targetLanguageCode;
        window.speechSynthesis.speak(utterance);
      } catch {
        // ignore browser speech synthesis unavailability
      }
    },
    [targetLanguageCode],
  );

  const scheduleAudioChunk = useCallback((base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    const float32 = base64Pcm16ToFloat32(base64Audio);
    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime, nextStartTimeRef.current);
    source.start(startTime);
    nextStartTimeRef.current = startTime + buffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
    };
  }, []);

  const startSession = async () => {
    if (status !== 'idle') return;
    setError(null);
    setInfoNotice(null);
    setStatus('connecting');
    wsReadyRef.current = false;

    try {
      const token = await getFirebaseIdToken();
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = micStream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      if (inputCtx.state === 'suspended') await inputCtx.resume();
      if (outputCtx.state === 'suspended') await outputCtx.resume();
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${wsProtocol}//${window.location.host}/ws/live-translate`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'auth',
            token,
            targetLanguageCode,
            voiceName: voiceName || undefined,
          }),
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type: string;
            text?: string;
            audio?: string;
            error?: string;
          };

          if (msg.type === 'ready') {
            wsReadyRef.current = true;
            setStatus('live');
            const sourceNode = inputCtx.createMediaStreamSource(micStream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;

            processor.onaudioprocess = (audioEvent) => {
              if (ws.readyState !== WebSocket.OPEN) return;
              const inputSamples = audioEvent.inputBuffer.getChannelData(0);
              const base64Pcm = float32ToBase64Pcm16(inputSamples);
              ws.send(JSON.stringify({ type: 'audio', audio: base64Pcm }));
            };

            sourceNode.connect(processor);
            processor.connect(inputCtx.destination);
          } else if (msg.type === 'inputTranscript' && msg.text) {
            appendTranscript('input', msg.text);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            appendTranscript('output', msg.text);
          } else if (msg.type === 'audio' && msg.audio) {
            scheduleAudioChunk(msg.audio);
          } else if (msg.type === 'interrupted') {
            clearScheduledPlayback();
          } else if (msg.type === 'error') {
            setError(msg.error || 'Terjadi gangguan pada layanan penerjemahan suara.');
            stopSession();
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        if (!wsReadyRef.current) {
          setTransportMode('serverless-http');
          setInfoNotice(
            'Koneksi WebSocket real-time tidak tersedia di server hosting ini. Beralih otomatis ke Mode Serverless (Rekam Suara & Teks HTTP).',
          );
        } else {
          setError('Koneksi WebSocket penerjemah suara terputus.');
        }
        stopSession();
      };

      ws.onclose = () => {
        if (!wsReadyRef.current) {
          setTransportMode('serverless-http');
          setInfoNotice(
            'Mode WebSocket real-time tidak didukung pada hosting serverless. Gunakan rekam suara atau input teks di bawah.',
          );
        }
        stopSession();
      };
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Tidak dapat mengakses mikrofon atau memulai penerjemahan langsung.',
      );
      stopSession();
    }
  };

  const handleToggleHttpRecording = async () => {
    setError(null);
    if (isRecordingClip) {
      mediaRecorderRef.current?.stop();
      setIsRecordingClip(false);
      return;
    }

    try {
      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const recorder = new MediaRecorder(micStream, { mimeType });
      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        for (const track of micStream.getTracks()) {
          track.stop();
        }
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        if (audioBlob.size < 256) return;

        setIsTranslatingHttp(true);
        try {
          const base64 = await blobToBase64(audioBlob);
          const res = await authFetch('/api/translate', {
            method: 'POST',
            body: JSON.stringify({
              targetLanguageCode,
              audioBase64: base64,
              audioMimeType: mimeType.split(';')[0],
            }),
          });
          if (!res.ok) {
            const err = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(err.error || 'Gagal menerjemahkan rekaman suara.');
          }
          const data = (await res.json()) as {
            sourceTranscript: string;
            translatedText: string;
          };
          appendTranscript('input', data.sourceTranscript, true);
          appendTranscript('output', data.translatedText, true);
          speakTranslatedText(data.translatedText);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Gagal menerjemahkan rekaman.');
        } finally {
          setIsTranslatingHttp(false);
        }
      };

      recorder.start();
      setIsRecordingClip(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Tidak dapat mengakses mikrofon perangkat.',
      );
      setIsRecordingClip(false);
    }
  };

  const handleTranslateTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = textInput.trim();
    if (!cleaned || isTranslatingHttp) return;

    setError(null);
    setIsTranslatingHttp(true);
    try {
      const res = await authFetch('/api/translate', {
        method: 'POST',
        body: JSON.stringify({
          targetLanguageCode,
          text: cleaned,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Gagal menerjemahkan teks.');
      }
      const data = (await res.json()) as {
        sourceTranscript: string;
        translatedText: string;
      };
      appendTranscript('input', data.sourceTranscript || cleaned, true);
      appendTranscript('output', data.translatedText, true);
      speakTranslatedText(data.translatedText);
      setTextInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menerjemahkan teks.');
    } finally {
      setIsTranslatingHttp(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 dark:bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Languages className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                Penerjemah Suara &amp; Teks Teknisi
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Terjemahan ucapan &amp; teks untuk membantu teknisi berkomunikasi dengan pelanggan atau memahami panduan teknis.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {status === 'live' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-semibold">
                <Radio className="w-3.5 h-3.5" />
                <span>Sesi Aktif</span>
              </span>
            )}
            <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
              <button
                type="button"
                disabled={status !== 'idle' || isRecordingClip}
                onClick={() => setTransportMode('realtime-ws')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  transportMode === 'realtime-ws'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Live Stream
              </button>
              <button
                type="button"
                disabled={status !== 'idle' || isRecordingClip}
                onClick={() => setTransportMode('serverless-http')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  transportMode === 'serverless-http'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Mode Vercel HTTP
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Bahasa Target Terjemahan
            </label>
            <select
              value={targetLanguageCode}
              disabled={status !== 'idle' || isRecordingClip}
              onChange={(e) => setTargetLanguageCode(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg disabled:bg-slate-50 dark:disabled:bg-slate-800/50"
            >
              {TARGET_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Suara Output
            </label>
            <select
              value={voiceName}
              disabled={status !== 'idle' || transportMode === 'serverless-http'}
              onChange={(e) => setVoiceName(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg disabled:bg-slate-50 dark:disabled:bg-slate-800/50"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.value || 'auto'} value={v.value}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            {transportMode === 'realtime-ws' ? (
              status === 'idle' ? (
                <button
                  type="button"
                  onClick={() => void startSession()}
                  className="flex-1 h-10 px-4 inline-flex items-center justify-center gap-2 bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors"
                >
                  <Mic className="w-4 h-4" />
                  <span>Mulai Terjemahan Live</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopSession}
                  className="flex-1 h-10 px-4 inline-flex items-center justify-center gap-2 bg-rose-600 text-white text-sm font-semibold rounded-lg hover:bg-rose-700 transition-colors"
                >
                  <MicOff className="w-4 h-4" />
                  <span>
                    {status === 'connecting' ? 'Menghubungkan...' : 'Hentikan Sesi'}
                  </span>
                </button>
              )
            ) : (
              <button
                type="button"
                disabled={isTranslatingHttp}
                onClick={() => void handleToggleHttpRecording()}
                className={`flex-1 h-10 px-4 inline-flex items-center justify-center gap-2 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 ${
                  isRecordingClip
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500'
                }`}
              >
                {isRecordingClip ? (
                  <>
                    <Square className="w-4 h-4" />
                    <span>Selesai Rekam &amp; Terjemahkan</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" />
                    <span>
                      {isTranslatingHttp ? 'Menerjemahkan...' : 'Rekam Suara (HTTP)'}
                    </span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setTranscripts([])}
              disabled={transcripts.length === 0}
              className="h-10 px-3 inline-flex items-center justify-center bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40"
              title="Bersihkan Transkrip"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {transportMode === 'serverless-http' && (
          <form
            onSubmit={(e) => void handleTranslateTextSubmit(e)}
            className="flex flex-col sm:flex-row gap-2 pt-2"
          >
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Atau ketik kalimat / istilah kerusakan untuk diterjemahkan..."
              className="flex-1 h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <button
              type="submit"
              disabled={!textInput.trim() || isTranslatingHttp}
              className="h-10 px-4 inline-flex items-center justify-center gap-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isTranslatingHttp ? 'Memproses...' : 'Terjemahkan Teks'}</span>
            </button>
          </form>
        )}

        {infoNotice && (
          <div className="p-3.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 text-xs">
            {infoNotice}
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Live Transcript Feed */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Transkrip Percakapan &amp; Hasil Terjemahan
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {transcripts.length} segmen
          </span>
        </div>

        {transcripts.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {transportMode === 'serverless-http'
              ? 'Tekan "Rekam Suara (HTTP)" lalu ucapkan kalimat atau ketik teks pada kotak di atas untuk menerjemahkan.'
              : 'Tekan "Mulai Terjemahan Live", izinkan akses mikrofon, lalu mulai berbicara. Audio terjemahan akan diputar langsung melalui speaker perangkat Anda.'}
          </div>
        ) : (
          <div className="p-5 space-y-3 max-h-[480px] overflow-y-auto">
            {transcripts.map((entry) => (
              <div
                key={entry.id}
                className={`p-3.5 rounded-xl border ${
                  entry.kind === 'input'
                    ? 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
                    : 'bg-blue-50/70 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-semibold mb-1">
                  <span
                    className={
                      entry.kind === 'input'
                        ? 'text-slate-600 dark:text-slate-300'
                        : 'text-blue-800 dark:text-blue-300'
                    }
                  >
                    {entry.kind === 'input' ? 'Ucapan / Teks Asli' : 'Terjemahan'}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500 tabular-nums">
                    {entry.timestamp}
                  </span>
                </div>
                <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed">
                  {entry.text}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
