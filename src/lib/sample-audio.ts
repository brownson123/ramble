import { Asset } from 'expo-asset';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';

import { kickQueue } from '@/lib/queue';
import { saveRecording } from '@/lib/recordings';

// Development only: adds a recorded ramble without the microphone, through the same code as a real one.
export async function addSampleRamble(): Promise<string | null> {
  const asset = await Asset.fromModule(require('../../e2e/sample.aac')).downloadAsync();
  const folder = new Directory(Paths.document, 'ExpoAudio');
  folder.create({ intermediates: true, idempotent: true });
  const file = new File(folder, `${randomUUID()}.aac`);
  file.writeSync(await new File(asset.localUri!).bytes());
  const id = saveRecording(file, new Date());
  kickQueue();
  return id;
}
