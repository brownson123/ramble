import { randomUUID } from 'expo-crypto';
import {
  AudioQuality,
  IOSOutputFormat,
  requestNotificationPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type RecordingOptions,
} from 'expo-audio';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { kickQueue } from '@/lib/queue';
import { MAX_DURATION_MS, meterToLevel } from '@/lib/recording-rules';
import { saveRecording } from '@/lib/recordings';

// Mono AAC at 64 kbps: about 0.5 MB a minute, plenty for speech.
const OPTIONS: RecordingOptions = {
  extension: '.aac', // survives a crash mid-recording; see lib/recordings.ts
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
  directory: 'document', // the cache directory can be wiped by the OS
  android: { outputFormat: 'aac_adts', audioEncoder: 'aac' },
  ios: { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.MEDIUM },
  web: { mimeType: 'audio/webm', bitsPerSecond: 64000 },
};

export const WAVEFORM_BARS = 48;

export type RecorderMode = 'idle' | 'recording' | 'paused' | 'interrupted' | 'saving';

export function useRambleRecorder(onSaved: (noteId: string) => void) {
  const recorder = useAudioRecorder(OPTIONS);
  const [mode, setMode] = useState<RecorderMode>('idle');
  const [durationMs, setDurationMs] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const startedAt = useRef<Date | null>(null); // set while there's a recording to save
  const starting = useRef(false);

  async function start() {
    if (starting.current || startedAt.current) return; // a double tap would start a second recording over the first
    starting.current = true;
    setError(null);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setError('Ramble needs microphone access. Turn it on in Settings.');
        return;
      }
      // Android shows a notification while recording in the background; a "no" here is fine.
      if (Platform.OS === 'android') await requestNotificationPermissionsAsync();
      await setAudioModeAsync({
        allowsRecording: true,
        allowsBackgroundRecording: true,
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
      });
      const id = randomUUID();
      await recorder.prepareToRecordAsync({ ...OPTIONS, fileName: id });
      recorder.record();
      startedAt.current = new Date();
      setLevels([]);
      setDurationMs(0);
      setMode('recording');
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (e) {
      setError(`Couldn't start recording: ${message(e)}`);
      setMode('idle');
    } finally {
      starting.current = false;
    }
  }

  function pause() {
    recorder.pause();
    setMode('paused');
  }

  function resume() {
    recorder.record();
    setMode('recording');
  }

  async function finish() {
    const createdAt = startedAt.current;
    if (!createdAt) return;
    startedAt.current = null;
    setMode('saving');
    const durationMs = recorder.getStatus().durationMillis;
    try {
      await recorder.stop();
    } catch (e) {
      // After an iOS media-services reset the recorder is dead, but the file may still be there.
      setError(`Recording stopped unexpectedly: ${message(e)}`);
    }
    await setAudioModeAsync({ allowsRecording: false, allowsBackgroundRecording: false }).catch(
      () => {},
    );
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setMode('idle');
    setDurationMs(0);

    const uri = recorder.uri;
    if (!uri || !new File(uri).exists) {
      setError('The recording could not be saved.');
      return;
    }
    try {
      const saved = saveRecording(new File(uri), createdAt, durationMs);
      if (!saved) {
        setError("That was under a second, so it wasn't kept.");
        return;
      }
      kickQueue();
      onSaved(saved);
    } catch (e) {
      // The audio stays on disk and is picked up the next time the app opens.
      setError(`Couldn't add the note yet: ${message(e)}. Ramble will try again next time you open it.`);
    }
  }

  // Poll the recorder while a note is open: waveform, interruptions, resets and the length cap.
  useEffect(() => {
    if (mode === 'idle' || mode === 'saving') return;
    let wasRecording = false;
    const timer = setInterval(() => {
      const s = recorder.getStatus();
      setDurationMs(s.durationMillis);
      // After an iOS media-services reset the recorder can't continue: save what we have.
      if (s.mediaServicesDidReset || s.durationMillis >= MAX_DURATION_MS) {
        finish();
        return;
      }
      if (mode !== 'recording') return;
      // Phone calls, Siri or a headset unplugging stop the recorder without an event. Treat it as a pause.
      if (wasRecording && !s.isRecording) {
        setMode('interrupted');
        return;
      }
      wasRecording = s.isRecording;
      if (s.isRecording) {
        setLevels((prev) => [...prev, meterToLevel(s.metering)].slice(-WAVEFORM_BARS));
      }
    }, 100);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  return {
    mode,
    durationMs,
    levels,
    error,
    start,
    pause,
    resume,
    finish,
  };
}

function message(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}
