import React, { useState, useRef } from 'react';
import { GoogleGenAI, Modality } from '@google/genai';
import { decode, decodeAudioData } from '../utils/audioUtils';
import { Volume2Icon, LoaderIcon } from './Icons';


const TextToSpeech: React.FC = () => {
  const [text, setText] = useState<string>('Hello! I am Gemini. I can turn text into natural-sounding speech. Try it out!');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  
  const audioContextRef = useRef<AudioContext | null>(null);

  const handleSpeak = async () => {
    if (!text.trim() || isLoading) return;

    setIsLoading(true);
    setError(null);

    try {
      if (!process.env.API_KEY) {
        throw new Error("API_KEY environment variable not set.");
      }
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: `Say it with a friendly tone: ${text}` }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Kore' },
              },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        throw new Error("No audio data received from API.");
      }

      if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
        // Fix: Correctly handle vendor-prefixed webkitAudioContext for broader browser support while being type-safe.
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }
      const audioContext = audioContextRef.current;
      
      const audioBuffer = await decodeAudioData(decode(base64Audio), audioContext, 24000, 1);
      const source = audioContext.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(audioContext.destination);
      source.start();

    } catch (err: any) {
      console.error("TTS Error:", err);
      setError(err.message || 'An unknown error occurred.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Enter text to speak..."
        className="w-full flex-grow p-4 rounded-lg bg-gray-900/50 border border-gray-700 focus:ring-2 focus:ring-purple-500 focus:outline-none transition-shadow resize-none mb-4"
        rows={6}
      />
      <div className="flex flex-col items-center">
        <button
          onClick={handleSpeak}
          disabled={isLoading || !text.trim()}
          className="w-full md:w-auto px-6 py-3 rounded-full font-semibold text-white transition-all duration-300 ease-in-out disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2
            bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-gray-800 focus:ring-purple-400"
        >
          {isLoading ? (
            <>
              <LoaderIcon className="w-5 h-5 animate-spin" />
              <span>Generating...</span>
            </>
          ) : (
            <>
              <Volume2Icon className="w-5 h-5" />
              <span>Speak</span>
            </>
          )}
        </button>
        {error && <div className="mt-2 text-sm text-red-400 h-5">Error: {error}</div>}
      </div>
    </div>
  );
};

export default TextToSpeech;