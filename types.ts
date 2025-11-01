
export interface Subtitle {
  text: string;
  duration: number;
  startTime: number;
  endTime: number;
}

export interface VideoData {
  audioUrl: string;
  subtitles: Subtitle[];
  totalDuration: number;
}
