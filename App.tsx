import React, { useState, useCallback } from 'react';
import { processArticleWithGemini } from './services/geminiService';
import { VideoData } from './types';
import VideoPlayer from './components/VideoPlayer';
import Loader from './components/Loader';
import { SparklesIcon } from './components/icons';

// Helper function to create a silent WAV file Blob URL.
// This allows video playback without relying on an external audio generation service.
const createSilentAudio = (duration: number): Promise<string> => {
    return new Promise((resolve) => {
        const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
        const sampleRate = audioContext.sampleRate;
        // Use Math.floor to ensure an integer frame count
        const frameCount = Math.floor(sampleRate * duration);
        const buffer = audioContext.createBuffer(1, frameCount, sampleRate);
        const channelData = buffer.getChannelData(0);
        // The buffer is already initialized with zeros (silence), so no need to loop and fill.

        // Standard WAV header encoding
        const writeString = (view: DataView, offset: number, string: string) => {
            for (let i = 0; i < string.length; i++) {
                view.setUint8(offset + i, string.charCodeAt(i));
            }
        };
        
        const bufferLength = buffer.length;
        const wavBuffer = new ArrayBuffer(44 + bufferLength * 2);
        const view = new DataView(wavBuffer);
        
        writeString(view, 0, 'RIFF');
        view.setUint32(4, 36 + bufferLength * 2, true);
        writeString(view, 8, 'WAVE');
        writeString(view, 12, 'fmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true); // PCM
        view.setUint16(22, 1, true); // Mono
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, sampleRate * 2, true); // Byte rate
        view.setUint16(32, 2, true); // Block align
        view.setUint16(34, 16, true); // Bits per sample
        writeString(view, 36, 'data');
        view.setUint32(40, bufferLength * 2, true);

        // PCM data (silence)
        let offset = 44;
        for (let i = 0; i < bufferLength; i++, offset += 2) {
            const s = Math.max(-1, Math.min(1, channelData[i]));
            view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        }

        const blob = new Blob([view], { type: 'audio/wav' });
        const audioUrl = URL.createObjectURL(blob);
        audioContext.close();
        resolve(audioUrl);
    });
};


const App: React.FC = () => {
    const [articleUrl, setArticleUrl] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [loadingMessage, setLoadingMessage] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [videoData, setVideoData] = useState<VideoData | null>(null);
    const [showLog, setShowLog] = useState(true);

    const handleGenerateClick = useCallback(async () => {
        if (!articleUrl.trim()) {
            setError("Lütfen geçerli bir makale URL'si girin.");
            return;
        }
        try {
            new URL(articleUrl);
        } catch (_) {
            setError("Lütfen geçerli bir URL formatı girin (örn: https://ornek.com).");
            return;
        }

        setIsLoading(true);
        setError(null);
        setVideoData(null);

        try {
            setLoadingMessage('Gemini makaleyi işliyor...');
            const subtitles = await processArticleWithGemini(articleUrl);
            if (subtitles.length === 0) {
                throw new Error("Gemini, URL'den bir komut dosyası oluşturamadı.");
            }

            const totalDuration = subtitles.reduce((acc, s) => acc + s.duration, 0);

            setLoadingMessage('Sessiz video altyapısı oluşturuluyor...');
            const audioUrl = await createSilentAudio(totalDuration);

            setVideoData({ subtitles, audioUrl, totalDuration });
        } catch (e) {
            const err = e as Error;
            setError(err.message);
        } finally {
            setIsLoading(false);
            setLoadingMessage('');
        }
    }, [articleUrl]);

    return (
        <div className="min-h-screen bg-gray-900 text-white flex flex-col items-center p-4 sm:p-6 lg:p-8">
            <div className="w-full max-w-4xl mx-auto">
                <header className="text-center mb-8">
                    <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-pink-600">
                        AI Brainrot Video Generator
                    </h1>
                    <p className="mt-2 text-lg text-gray-400">Makale linklerini saniyeler içinde ilgi çekici kısa videolara dönüştürün.</p>
                </header>

                <main className="bg-gray-800 p-6 rounded-xl shadow-2xl border border-gray-700">
                    {videoData ? (
                        <>
                            <VideoPlayer videoData={videoData} />
                             <div className="mt-6 w-full max-w-md mx-auto">
                                <button 
                                    onClick={() => setShowLog(!showLog)}
                                    className="w-full flex justify-between items-center p-3 bg-gray-700 hover:bg-gray-600 rounded-t-md transition-colors"
                                    aria-expanded={showLog}
                                >
                                    <h3 className="font-semibold text-lg">Oluşturulan Metin Günlüğü</h3>
                                    <svg className={`w-6 h-6 transform transition-transform ${showLog ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                    </svg>
                                </button>
                                {showLog && (
                                    <div className="p-4 bg-gray-900/50 rounded-b-md max-h-60 overflow-y-auto">
                                        <ul className="space-y-3 text-gray-300">
                                            {videoData.subtitles.map((sub, index) => (
                                                <li key={index} className="border-b border-gray-700 pb-2 last:border-b-0">
                                                    <p className="font-mono text-xs text-purple-300">
                                                        [{sub.startTime.toFixed(2)}s - {sub.endTime.toFixed(2)}s] (Süre: {sub.duration.toFixed(2)}s)
                                                    </p>
                                                    <p className="text-base">{sub.text}</p>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                            </div>
                        </>
                    ) : isLoading ? (
                        <Loader message={loadingMessage} />
                    ) : (
                        <div className="flex flex-col gap-6">
                            <div>
                                <label htmlFor="articleUrl" className="block text-sm font-medium text-gray-300 mb-1">
                                    Makale URL'si
                                </label>
                                <input
                                    id="articleUrl"
                                    type="url"
                                    value={articleUrl}
                                    onChange={(e) => setArticleUrl(e.target.value)}
                                    placeholder="Videoya dönüştürmek istediğiniz makalenin URL'sini buraya yapıştırın..."
                                    className="w-full bg-gray-900 border border-gray-600 rounded-md p-3 text-white placeholder-gray-500 focus:ring-purple-500 focus:border-purple-500 transition"
                                />
                            </div>
                            {error && <p className="text-red-400 bg-red-900/50 p-3 rounded-md text-sm">{error}</p>}
                            <button
                                onClick={handleGenerateClick}
                                disabled={isLoading}
                                className="w-full flex items-center justify-center gap-2 px-6 py-4 bg-gradient-to-r from-purple-600 to-pink-600 text-white font-bold rounded-lg hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-gray-800 focus:ring-purple-500 text-lg"
                            >
                                <SparklesIcon className="w-6 h-6" />
                                Video Oluştur
                            </button>
                        </div>
                    )}
                </main>
            </div>
        </div>
    );
};

export default App;
