// Turns finished (or crashed) recordings into notes. Recordings are written as raw .aac, which survives the app
// being killed, then repackaged as .m4a. An .aac left on disk always means "not safely saved yet".

import { Directory, File, Paths } from 'expo-file-system';

import { db } from '@/db/client';
import { notes } from '@/db/schema';
import { aacToM4a } from '@/lib/aac';
import { shouldKeep, toRelativePath } from '@/lib/recording-rules';

// Where expo-audio puts recordings on iOS and Android.
export const recordingFolders = () => ['ExpoAudio', 'Audio'].map((name) => new Directory(Paths.document, name));

// Adds a note for a recording. Returns its id, or null if it was too short to keep.
// recorderMs is the recorder's own length, used only if the phone wrote something other than raw AAC.
export function saveRecording(file: File, createdAt: Date, recorderMs?: number): string | null {
  const id = file.name.replace(/\.\w+$/, '');
  const converted = aacToM4a(file.bytesSync());
  const durationMs = converted?.durationMs ?? recorderMs;
  if (durationMs === undefined) throw new Error('the recording is empty or unreadable');
  if (!shouldKeep(durationMs)) {
    file.delete();
    return null;
  }
  const m4a = new File(file.parentDirectory, `${id}.m4a`);
  m4a.writeSync(converted?.m4a ?? file.bytesSync()); // sync: if this fails, the original below is never deleted
  db.insert(notes)
    .values({
      id,
      createdAt,
      durationMs,
      shape: converted?.shape,
      audioPath: toRelativePath(m4a.uri, Paths.document.uri),
    })
    .onConflictDoNothing()
    .run();
  file.delete(); // only once the note is in the database
  return id;
}

// Picks up recordings the app never finished saving, because it crashed or was killed. Call before recording starts.
export function recoverRecordings() {
  for (const folder of recordingFolders()) {
    if (!folder.exists) continue;
    for (const file of folder.list()) {
      if (!(file instanceof File) || file.extension !== '.aac') continue;
      try {
        saveRecording(file, new Date(file.creationTime ?? Date.now()));
      } catch (e) {
        console.warn('recover', file.name, e); // keep the file: deleting someone's recording is worse
      }
    }
  }
}
