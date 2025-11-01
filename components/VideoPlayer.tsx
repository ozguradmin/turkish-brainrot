import React, { useState, useRef, useEffect, useCallback } from 'react';
import { VideoData } from '../types';
import { PlayIcon, PauseIcon, DownloadIcon } from './icons';

const VIDEO_WIDTH = 405;
const VIDEO_HEIGHT = 720;

const VideoPlayer: React.FC<{ videoData: VideoData }> = ({ videoData }) => {
  const { audioUrl, subtitles } = videoData;
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);
  
  const audioRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameId = useRef<number | null>(null);
  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const recordedChunks = useRef<Blob[]>([]);

  const getCurrentSubtitle = useCallback((time: number) => {
    return subtitles.find(sub => time >= sub.startTime && time < sub.endTime);
  }, [subtitles]);

  const drawCanvas = useCallback((time: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    // Draw black background
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const subtitle = getCurrentSubtitle(time);
    if (subtitle) {
      const ANIMATION_DURATION = 0.1; // Faster animation
      const timeIntoSubtitle = time - subtitle.startTime;
      const timeLeftInSubtitle = subtitle.endTime - time;

      let scale = 1.0;
      let opacity = 1.0;

      if (timeIntoSubtitle < ANIMATION_DURATION) {
          const progress = timeIntoSubtitle / ANIMATION_DURATION;
          opacity = progress;
          scale = 1.2 - 0.2 * progress; // Aggressive zoom
      } 
      else if (timeLeftInSubtitle < ANIMATION_DURATION) {
          const progress = timeLeftInSubtitle / ANIMATION_DURATION;
          opacity = progress;
      }
      
      ctx.save();
      ctx.globalAlpha = opacity;
      
      // Add shadow for depth
      ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetX = 3;
      ctx.shadowOffsetY = 3;
      
      ctx.font = "bold 24px 'Inter', sans-serif"; // Smaller font
      ctx.fillStyle = 'white';
      ctx.strokeStyle = 'black';
      ctx.lineWidth = 4; // Thinner stroke
      ctx.lineJoin = 'round';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      
      const padding = 40;
      const x = canvas.width / 2;
      const y = canvas.height / 2;

      // Apply transformations (without rotation)
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      ctx.translate(-x, -y);

      const maxWidth = canvas.width - padding * 2;
      
      const words = subtitle.text.split(' ');
      let line = '';
      const lines = [];

      for (let n = 0; n < words.length; n++) {
        const testLine = line + words[n] + ' ';
        const metrics = ctx.measureText(testLine);
        const testWidth = metrics.width;
        if (testWidth > maxWidth && n > 0) {
          lines.push(line);
          line = words[n] + ' ';
        } else {
          line = testLine;
        }
      }
      lines.push(line);

      const lineHeight = 30; // Adjusted for smaller font
      const startY = y - (lineHeight * (lines.length - 1)) / 2;

      lines.forEach((l, i) => {
        const trimmedLine = l.trim();
        ctx.strokeText(trimmedLine, x, startY + i * lineHeight);
        ctx.fillText(trimmedLine, x, startY + i * lineHeight);
      });
      ctx.restore();
    }
  }, [getCurrentSubtitle]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const timeUpdateHandler = () => setCurrentTime(audio.currentTime);
    const endedHandler = () => {
        setIsPlaying(false);
        setCurrentTime(videoData.totalDuration); // Ensure slider is full
    }

    audio.addEventListener('timeupdate', timeUpdateHandler);
    audio.addEventListener('ended', endedHandler);

    return () => {
      audio.removeEventListener('timeupdate', timeUpdateHandler);
      audio.removeEventListener('ended', endedHandler);
    };
  }, [videoData.totalDuration]);

  useEffect(() => {
    const renderLoop = () => {
      if (audioRef.current) {
        drawCanvas(audioRef.current.currentTime);
      }
      animationFrameId.current = requestAnimationFrame(renderLoop);
    };
    animationFrameId.current = requestAnimationFrame(renderLoop);
    return () => {
      if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current);
    };
  }, [drawCanvas]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
    } else {
      if (audio.currentTime >= videoData.totalDuration) {
        audio.currentTime = 0;
        setCurrentTime(0);
      }
      audio.play();
    }
    setIsPlaying(!isPlaying);
  };

 const handleDownload = async () => {
    if (isDownloading) return;
    setIsDownloading(true);

    const canvas = canvasRef.current;
    if (!canvas) {
        setIsDownloading(false);
        return;
    }

    recordedChunks.current = [];
    
    const audioContext = new AudioContext();
    const audioDestination = audioContext.createMediaStreamDestination();
    const response = await fetch(audioUrl);
    const arrayBuffer = await response.arrayBuffer();
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
    const audioSource = audioContext.createBufferSource();
    audioSource.buffer = audioBuffer;
    audioSource.connect(audioDestination);
    
    const canvasStream = canvas.captureStream(30);
    const audioTrack = audioDestination.stream.getAudioTracks()[0];
    canvasStream.addTrack(audioTrack);

    mediaRecorder.current = new MediaRecorder(canvasStream, { mimeType: 'video/webm; codecs=vp9,opus' });

    let recordingFrameId: number | null = null;

    mediaRecorder.current.ondataavailable = (event) => {
        if (event.data.size > 0) recordedChunks.current.push(event.data);
    };

    mediaRecorder.current.onstop = () => {
        if (recordingFrameId) cancelAnimationFrame(recordingFrameId);
        const blob = new Blob(recordedChunks.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'brainrot_video.webm';
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        setIsDownloading(false);
    };
    
    const renderRecording = () => {
        drawCanvas(audioContext.currentTime);
        recordingFrameId = requestAnimationFrame(renderRecording);
    };

    audioSource.onended = () => {
        mediaRecorder.current?.stop();
    };

    mediaRecorder.current.start();
    audioSource.start();
    renderRecording();
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center">
      <div className="relative shadow-2xl rounded-lg overflow-hidden bg-black" style={{ width: VIDEO_WIDTH, height: VIDEO_HEIGHT }}>
        <canvas
          ref={canvasRef}
          width={VIDEO_WIDTH}
          height={VIDEO_HEIGHT}
          className="w-full h-full"
        ></canvas>
      </div>

      <div className="w-full mt-4 p-4 bg-gray-800 rounded-lg flex items-center gap-4">
        <button 
            onClick={togglePlay} 
            className="p-3 bg-purple-600 rounded-full hover:bg-purple-700 transition-colors focus:outline-none focus:ring-2 focus:ring-purple-400 disabled:bg-gray-600 disabled:cursor-not-allowed"
        >
          {isPlaying ? <PauseIcon className="w-6 h-6 text-white" /> : <PlayIcon className="w-6 h-6 text-white" />}
        </button>
        <div className="w-full bg-gray-700 rounded-full h-2.5">
          <div className="bg-purple-500 h-2.5 rounded-full" style={{ width: `${(currentTime / videoData.totalDuration) * 100}%` }}></div>
        </div>
        <span className="text-sm w-20 text-right">{currentTime.toFixed(1)}s / {videoData.totalDuration.toFixed(1)}s</span>
      </div>

       <button
        onClick={handleDownload}
        disabled={isDownloading}
        className="mt-4 w-full flex items-center justify-center gap-2 px-6 py-3 bg-green-600 text-white font-bold rounded-lg hover:bg-green-700 transition-colors disabled:bg-green-800 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-green-400"
      >
        {isDownloading ? (
          <>
            <div className="w-5 h-5 border-2 border-dashed rounded-full animate-spin border-white"></div>
            İndiriliyor...
          </>
        ) : (
          <>
            <DownloadIcon className="w-6 h-6" />
            Videoyu İndir (.webm)
          </>
        )}
      </button>

      <audio ref={audioRef} src={audioUrl} className="hidden"></audio>
    </div>
  );
};

export default VideoPlayer;