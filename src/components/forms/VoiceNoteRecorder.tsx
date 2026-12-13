import React, { useState, useRef, useEffect } from 'react';
import { Mic, Square, Trash2, Upload, Sparkles, PlusCircle, AlertCircle } from 'lucide-react';
import { apiUpload } from '../../services/api';

interface VoiceNoteRecorderProps {
  onAddToDescription: (text: string) => void;
}

const MAX_DURATION_SECONDS = 60;

function selectSupportedMimeType(): string {
  if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined') {
    return '';
  }
  if (typeof window.MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/mp4',
    'audio/aac',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((type) => window.MediaRecorder.isTypeSupported(type)) || '';
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function VoiceNoteRecorder({ onAddToDescription }: VoiceNoteRecorderProps) {
  const [canRecord] = useState<boolean>(() => {
    return (
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof window !== 'undefined' &&
      typeof window.MediaRecorder !== 'undefined'
    );
  });

  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioMimeType, setAudioMimeType] = useState<string>('audio/webm');
  const [error, setError] = useState<string | null>(null);

  const [consentChecked, setConsentChecked] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [addedFeedback, setAddedFeedback] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const releaseMicrophone = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
  };

  useEffect(() => {
    return () => {
      releaseMicrophone();
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [audioUrl]);

  const clearAudio = () => {
    releaseMicrophone();
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }
    setAudioBlob(null);
    setAudioUrl(null);
    setElapsedSeconds(0);
    setTranscript('');
    setConsentChecked(false);
    setAddedFeedback(false);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const startRecording = async () => {
    setError(null);
    clearAudio();

    if (!canRecord) {
      setError('In-browser recording is not supported on this device. Use Upload audio or type your report.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const chosenMime = selectSupportedMimeType();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      const actualMime = recorder.mimeType || chosenMime || 'audio/webm';
      setAudioMimeType(actualMime);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: actualMime });
        if (blob.size > 0) {
          setAudioBlob(blob);
          setAudioUrl(URL.createObjectURL(blob));
        }
        releaseMicrophone();
      };

      recorder.start();
      setIsRecording(true);
      setElapsedSeconds(0);

      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_DURATION_SECONDS) {
            stopRecording();
            return MAX_DURATION_SECONDS;
          }
          return next;
        });
      }, 1000);
    } catch (err: any) {
      releaseMicrophone();
      setIsRecording(false);
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setError('Microphone permission was denied. You can still upload an audio file or type your report.');
      } else {
        setError('Could not access microphone. You can still upload an audio file or type your report.');
      }
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Audio file must be 10 MB or smaller.');
      return;
    }
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }
    setAudioBlob(file);
    setAudioMimeType(file.type || 'audio/mpeg');
    setAudioUrl(URL.createObjectURL(file));
    setTranscript('');
    setAddedFeedback(false);
  };

  const handleTranscribe = async () => {
    if (!audioBlob || !consentChecked) return;
    setError(null);
    setTranscribing(true);
    try {
      const ext = audioMimeType.includes('mp4') || audioMimeType.includes('aac') ? 'm4a' : 'webm';
      const formData = new FormData();
      formData.append('audio', audioBlob, `voice-note.${ext}`);
      if (elapsedSeconds > 0) {
        formData.append('durationSeconds', String(elapsedSeconds));
      }
      const res = await apiUpload<{ transcript: string }>('/reports/transcribe-audio', formData);
      setTranscript(res.transcript);
      setAddedFeedback(false);
    } catch (err: any) {
      setError(err?.message || 'Unable to transcribe audio. You can still type your report.');
    } finally {
      setTranscribing(false);
    }
  };

  const handleAdd = () => {
    if (!transcript.trim()) return;
    onAddToDescription(transcript.trim());
    setAddedFeedback(true);
  };

  return (
    <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-[#172D40]">Voice Note (Optional, max 60s)</div>
          <div className="text-[11px] text-gray-500">
            Record or upload a voice note and transcribe it into the description.
          </div>
        </div>
        {isRecording && (
          <span className="text-xs font-mono font-bold text-red-600 bg-red-50 px-2.5 py-1 rounded-full border border-red-200">
            ● {formatTimer(elapsedSeconds)} / 01:00
          </span>
        )}
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
          <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        {canRecord && !isRecording && (
          <button
            type="button"
            onClick={startRecording}
            className="btn-secondary text-xs min-h-[44px] px-4 flex items-center gap-1.5"
          >
            <Mic size={16} className="text-[#D94B45]" />
            {audioBlob ? 'Re-record' : 'Record'}
          </button>
        )}

        {isRecording && (
          <button
            type="button"
            onClick={stopRecording}
            className="btn-danger text-xs min-h-[44px] px-4 flex items-center gap-1.5"
          >
            <Square size={14} />
            Stop
          </button>
        )}

        <label className="btn-secondary text-xs min-h-[44px] px-4 flex items-center gap-1.5 cursor-pointer">
          <Upload size={15} className="text-teal" />
          <span>Upload audio</span>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            onChange={handleFileUpload}
            className="hidden"
          />
        </label>

        {audioBlob && !isRecording && (
          <button
            type="button"
            onClick={clearAudio}
            className="btn-secondary text-xs min-h-[44px] px-3 text-red-600 flex items-center gap-1.5"
          >
            <Trash2 size={15} />
            Delete
          </button>
        )}
      </div>

      {/* Playback & Transcription */}
      {audioUrl && !isRecording && (
        <div className="space-y-3 pt-2 border-t border-gray-200">
          <audio controls src={audioUrl} className="w-full h-10" />

          <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            Note: Saving raw audio attachments is pending (private audio storage is not enabled). Transcribe your voice note below to include it in the report description.
          </p>

          <label className="flex items-start gap-2 text-xs text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              I consent to sending this voice recording to ReliefLink’s AI service for transcription in its original spoken language.
            </span>
          </label>

          <button
            type="button"
            onClick={handleTranscribe}
            disabled={!consentChecked || transcribing}
            className="btn-primary text-xs min-h-[44px] px-4 flex items-center gap-1.5"
          >
            <Sparkles size={15} />
            {transcribing ? 'Transcribing…' : 'Transcribe voice note'}
          </button>

          {transcript && (
            <div className="space-y-2 pt-1">
              <label className="label text-xs">Editable Transcript</label>
              <textarea
                rows={3}
                value={transcript}
                onChange={(e) => {
                  setTranscript(e.target.value);
                  setAddedFeedback(false);
                }}
                className="input-field text-xs"
              />
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleAdd}
                  className="btn-secondary text-xs min-h-[44px] px-4 flex items-center gap-1.5"
                >
                  <PlusCircle size={15} className="text-teal" />
                  Add to description
                </button>
                {addedFeedback && (
                  <span className="text-xs font-semibold text-teal">Added to description ✓</span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
