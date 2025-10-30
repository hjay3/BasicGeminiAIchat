import React, { useState, useRef, useCallback, useEffect } from 'react';
import { GoogleGenAI, LiveSession, LiveServerMessage, Modality, Blob } from '@google/genai';
import { decode, encode, decodeAudioData } from '../utils/audioUtils';
import { MicIcon, StopCircleIcon, UserIcon, BotIcon } from './Icons';

type TranscriptEntry = {
  speaker: 'user' | 'gemini';
  text: string;
};

type Status = 'IDLE' | 'CONNECTING' | 'ACTIVE' | 'ERROR';

// Fix: Add createBlob helper function as per Gemini API guidelines for encoding audio.
function createBlob(data: Float32Array): Blob {
  const l = data.length;
  const int16 = new Int16Array(l);
  for (let i = 0; i < l; i++) {
    int16[i] = data[i] * 32768;
  }
  return {
    data: encode(new Uint8Array(int16.buffer)),
    mimeType: 'audio/pcm;rate=16000',
  };
}

const LiveConversation: React.FC = () => {
  const [status, setStatus] = useState<Status>('IDLE');
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  const sessionPromise = useRef<Promise<LiveSession> | null>(null);
  const mediaStream = useRef<MediaStream | null>(null);
  const inputAudioContext = useRef<AudioContext | null>(null);
  const outputAudioContext = useRef<AudioContext | null>(null);
  const scriptProcessor = useRef<ScriptProcessorNode | null>(null);
  const micStreamSource = useRef<MediaStreamAudioSourceNode | null>(null);

  const nextStartTime = useRef(0);
  const audioSources = useRef(new Set<AudioBufferSourceNode>());

  const currentInputTranscriptionRef = useRef('');
  const currentOutputTranscriptionRef = useRef('');

  const stopConversation = useCallback(async () => {
    setStatus('IDLE');
    if (sessionPromise.current) {
      try {
        const session = await sessionPromise.current;
        session.close();
      } catch (e) {
        console.error("Error closing session:", e);
      }
      sessionPromise.current = null;
    }
    
    scriptProcessor.current?.disconnect();
    scriptProcessor.current = null;
    micStreamSource.current?.disconnect();
    micStreamSource.current = null;
    
    mediaStream.current?.getTracks().forEach(track => track.stop());
    mediaStream.current = null;

    if (inputAudioContext.current && inputAudioContext.current.state !== 'closed') {
      inputAudioContext.current.close();
    }
    if (outputAudioContext.current && outputAudioContext.current.state !== 'closed') {
      outputAudioContext.current.close();
    }
    inputAudioContext.current = null;
    outputAudioContext.current = null;

    audioSources.current.forEach(source => source.stop());
    audioSources.current.clear();
    nextStartTime.current = 0;

  }, []);

  const startConversation = useCallback(async () => {
    setStatus('CONNECTING');
    setError(null);
    setTranscripts([]);

    try {
      if (!process.env.API_KEY) {
        throw new Error("API_KEY environment variable not set.");
      }
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

      mediaStream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      // Fix: Correctly handle vendor-prefixed webkitAudioContext for broader browser support while being type-safe.
      inputAudioContext.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      // Fix: Correctly handle vendor-prefixed webkitAudioContext for broader browser support while being type-safe.
      outputAudioContext.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      
      sessionPromise.current = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-09-2025',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } } }
        },
        callbacks: {
          onopen: () => {
            setStatus('ACTIVE');
            micStreamSource.current = inputAudioContext.current!.createMediaStreamSource(mediaStream.current!);
            scriptProcessor.current = inputAudioContext.current!.createScriptProcessor(4096, 1, 1);

            scriptProcessor.current.onaudioprocess = (audioProcessingEvent) => {
              const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
              // Fix: Use createBlob helper for correct audio encoding.
              const pcmBlob: Blob = createBlob(inputData);
              sessionPromise.current?.then((session) => {
                session.sendRealtimeInput({ media: pcmBlob });
              });
            };

            micStreamSource.current.connect(scriptProcessor.current);
            scriptProcessor.current.connect(inputAudioContext.current!.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            // Fix: Updated transcription handling to align with Gemini API guidelines.
            // Using `turnComplete` to reset transcription state instead of non-standard `isFinal`.
            if (message.serverContent?.inputTranscription) {
                const { text } = message.serverContent.inputTranscription;
                currentInputTranscriptionRef.current += text;
                setTranscripts(prev => {
                    const last = prev[prev.length - 1];
                    if (last?.speaker === 'user') {
                        const newTranscripts = [...prev];
                        newTranscripts[newTranscripts.length-1] = {...last, text: currentInputTranscriptionRef.current};
                        return newTranscripts;
                    }
                    return [...prev, { speaker: 'user', text: currentInputTranscriptionRef.current }];
                });
            }

            if (message.serverContent?.outputTranscription) {
                const { text } = message.serverContent.outputTranscription;
                currentOutputTranscriptionRef.current += text;
                 setTranscripts(prev => {
                    const last = prev[prev.length - 1];
                    if (last?.speaker === 'gemini') {
                        const newTranscripts = [...prev];
                        newTranscripts[newTranscripts.length-1] = {...last, text: currentOutputTranscriptionRef.current};
                        return newTranscripts;
                    }
                    return [...prev, { speaker: 'gemini', text: currentOutputTranscriptionRef.current }];
                });
            }

            if (message.serverContent?.turnComplete) {
              currentInputTranscriptionRef.current = '';
              currentOutputTranscriptionRef.current = '';
            }
            
            // Handle audio playback
            const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (base64Audio && outputAudioContext.current) {
                const audioBuffer = await decodeAudioData(decode(base64Audio), outputAudioContext.current, 24000, 1);
                nextStartTime.current = Math.max(nextStartTime.current, outputAudioContext.current.currentTime);
                const source = outputAudioContext.current.createBufferSource();
                source.buffer = audioBuffer;
                source.connect(outputAudioContext.current.destination);
                source.start(nextStartTime.current);
                nextStartTime.current += audioBuffer.duration;
                audioSources.current.add(source);
                source.onended = () => audioSources.current.delete(source);
            }

            if(message.serverContent?.interrupted) {
                audioSources.current.forEach(s => s.stop());
                audioSources.current.clear();
                nextStartTime.current = 0;
            }
          },
          onclose: () => {
            console.log('Session closed.');
            if (status !== 'IDLE') stopConversation();
          },
          onerror: (e) => {
            console.error('Session error:', e);
            setError('An error occurred with the connection.');
            setStatus('ERROR');
            stopConversation();
          },
        }
      });
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to start conversation.');
      setStatus('ERROR');
      await stopConversation();
    }
  }, [stopConversation, status]);

  const handleToggleConversation = () => {
    if (status === 'IDLE' || status === 'ERROR') {
      startConversation();
    } else {
      stopConversation();
    }
  };
  
  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopConversation();
    };
  }, [stopConversation]);

  const getStatusIndicator = () => {
    switch(status) {
      case 'CONNECTING':
        return <div className="text-sm text-yellow-400">Connecting...</div>;
      case 'ACTIVE':
        return <div className="text-sm text-green-400 flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-green-400 animate-pulse"></div>Listening</div>;
      case 'ERROR':
        return <div className="text-sm text-red-400">Error: {error}</div>;
      default:
        return <div className="text-sm text-gray-400">Ready to start</div>;
    }
  };
  
  return (
    <div className="flex flex-col h-full">
      <div className="flex-grow bg-gray-900/50 rounded-lg p-4 mb-4 min-h-[250px] max-h-[300px] overflow-y-auto border border-gray-700">
        {transcripts.length === 0 && (
          <div className="flex items-center justify-center h-full text-gray-500">
            Conversation transcript will appear here...
          </div>
        )}
        <div className="space-y-4">
          {transcripts.map((entry, index) => (
            <div key={index} className={`flex items-start gap-3 ${entry.speaker === 'user' ? 'justify-end' : ''}`}>
              {entry.speaker === 'gemini' && <BotIcon className="w-6 h-6 flex-shrink-0 text-cyan-400" />}
              <div className={`px-4 py-2 rounded-lg max-w-xs md:max-w-md break-words ${entry.speaker === 'user' ? 'bg-purple-600 rounded-br-none' : 'bg-gray-700 rounded-bl-none'}`}>
                {entry.text}
              </div>
              {entry.speaker === 'user' && <UserIcon className="w-6 h-6 flex-shrink-0 text-purple-400" />}
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-col items-center">
        <button
          onClick={handleToggleConversation}
          disabled={status === 'CONNECTING'}
          className="w-full md:w-auto px-6 py-3 rounded-full font-semibold text-white transition-all duration-300 ease-in-out disabled:opacity-50 disabled:cursor-wait flex items-center justify-center gap-2
            bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-600 hover:to-blue-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-gray-800 focus:ring-cyan-400"
        >
          {status === 'IDLE' || status === 'ERROR' ? (
            <>
              <MicIcon className="w-5 h-5" />
              <span>Start Conversation</span>
            </>
          ) : (
             <>
              <StopCircleIcon className="w-5 h-5" />
              <span>Stop Conversation</span>
            </>
          )}
        </button>
        <div className="mt-2 h-5">{getStatusIndicator()}</div>
      </div>
    </div>
  );
};

export default LiveConversation;