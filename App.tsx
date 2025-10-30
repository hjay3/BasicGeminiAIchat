import React from 'react';
import LiveConversation from './components/LiveConversation';
import TextToSpeech from './components/TextToSpeech';
import { SparklesIcon } from './components/Icons';

const App: React.FC = () => {
  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 font-sans">
      <main className="container mx-auto p-4 md:p-8">
        <header className="text-center mb-8 md:mb-12">
          <h1 className="text-4xl md:text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-cyan-400 flex items-center justify-center gap-3">
            <SparklesIcon className="w-10 h-10" />
            Gemini Real-time Conversation
          </h1>
          <p className="text-lg text-gray-400 mt-2">
            Experience the power of Gemini's Live API and TTS models.
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="bg-gray-800/50 rounded-2xl shadow-lg p-6 border border-gray-700">
            <h2 className="text-2xl font-semibold mb-4 text-cyan-300">Live Conversation</h2>
            <p className="text-gray-400 mb-6">Click "Start Conversation" and speak to have a real-time, low-latency chat with Gemini. Powered by <code className="bg-gray-700 px-1 rounded">gemini-2.5-flash-native-audio-preview-09-2025</code>.</p>
            <LiveConversation />
          </div>

          <div className="bg-gray-800/50 rounded-2xl shadow-lg p-6 border border-gray-700">
             <h2 className="text-2xl font-semibold mb-4 text-purple-300">Text-to-Speech (TTS)</h2>
            <p className="text-gray-400 mb-6">Type any text and have Gemini speak it for you. Powered by <code className="bg-gray-700 px-1 rounded">gemini-2.5-flash-preview-tts</code>.</p>
            <TextToSpeech />
          </div>
        </div>
        
        <footer className="text-center mt-12 text-gray-500">
          <p>Built with React, Tailwind CSS, and the Google Gemini API.</p>
        </footer>
      </main>
    </div>
  );
};

export default App;
