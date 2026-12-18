import type { Server as HttpServer } from 'http';
import { LiveServerMessage, Modality } from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';
import { adminAuth } from '../lib/firebase-admin.ts';
import { liveAi } from '../lib/gemini-server.ts';

export function attachLiveTranslateWebSocket(httpServer: HttpServer) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws/live-translate') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (clientWs: WebSocket) => {
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isAuthenticated = false;
    let isClosing = false;

    const closeAll = () => {
      if (isClosing) return;
      isClosing = true;
      if (session) {
        try {
          session.close();
        } catch {
          // ignore close errors
        }
        session = null;
      }
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.close();
      }
    };

    clientWs.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString());

        if (!isAuthenticated) {
          if (msg.type !== 'auth' || typeof msg.token !== 'string') {
            clientWs.send(
              JSON.stringify({
                type: 'error',
                error: 'Autentikasi WebSocket diperlukan sebelum memulai penerjemahan.',
              }),
            );
            closeAll();
            return;
          }

          await adminAuth.verifyIdToken(msg.token);
          isAuthenticated = true;

          const targetLanguageCode =
            typeof msg.targetLanguageCode === 'string' && msg.targetLanguageCode
              ? msg.targetLanguageCode
              : 'en';

          const voiceName =
            typeof msg.voiceName === 'string' && msg.voiceName ? msg.voiceName : undefined;

          session = await liveAi.live.connect({
            model: 'gemini-4-live-translate',
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              translationConfig: {
                targetLanguageCode,
                echoTargetLanguage: false,
              },
              ...(voiceName
                ? {
                    speechConfig: {
                      voiceConfig: { prebuiltVoiceConfig: { voiceName } },
                    },
                  }
                : {}),
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                if (clientWs.readyState !== clientWs.OPEN) return;
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  clientWs.send(
                    JSON.stringify({
                      type: 'inputTranscript',
                      text: content.inputTranscription.text,
                    }),
                  );
                }
                if (content?.outputTranscription?.text) {
                  clientWs.send(
                    JSON.stringify({
                      type: 'outputTranscript',
                      text: content.outputTranscription.text,
                    }),
                  );
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    clientWs.send(
                      JSON.stringify({
                        type: 'audio',
                        audio: part.inlineData.data,
                      }),
                    );
                  }
                }
                if (content?.interrupted) {
                  clientWs.send(JSON.stringify({ type: 'interrupted' }));
                }
              },
              onerror: (err: unknown) => {
                console.error('Gemini Live Translate error:', err);
                if (clientWs.readyState === clientWs.OPEN) {
                  clientWs.send(
                    JSON.stringify({
                      type: 'error',
                      error: 'Koneksi layanan penerjemahan langsung terputus.',
                    }),
                  );
                }
              },
              onclose: () => {
                closeAll();
              },
            },
          });

          if (clientWs.readyState === clientWs.OPEN) {
            clientWs.send(JSON.stringify({ type: 'ready', targetLanguageCode }));
          }
          return;
        }

        if (msg.type === 'audio' && typeof msg.audio === 'string' && session) {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'stop') {
          closeAll();
        }
      } catch (err) {
        console.error('Live Translate WS message error:', err);
        if (clientWs.readyState === clientWs.OPEN) {
          clientWs.send(
            JSON.stringify({
              type: 'error',
              error: err instanceof Error ? err.message : 'Gagal memproses sesi penerjemahan.',
            }),
          );
        }
        closeAll();
      }
    });

    clientWs.on('close', closeAll);
    clientWs.on('error', closeAll);
  });
}
