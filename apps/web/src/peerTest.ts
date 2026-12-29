import {
  claimInvitation, connectScanner, createPeer, heartbeat, parsePairingLink, sendFile, signInAnonymously
} from '@formflow/shared-utils';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  databaseUrl: import.meta.env.VITE_FIREBASE_DATABASE_URL
};
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = (text: string) => { element('status').textContent = text; };
const fail = (error: unknown) => status(error instanceof Error ? error.message : 'Failed.');
const files = element<HTMLInputElement>('file');

element('connect').onclick = async () => {
  try {
    const invitation = parsePairingLink(new URL(element<HTMLInputElement>('link').value).hash);
    if (!invitation) throw new Error('That is not a pairing link.');
    status('Connecting…');
    const user = await signInAnonymously(config);
    if (!(await claimInvitation(config, user, invitation.sessionId))) throw new Error('Rejected.');
    const channel = await connectScanner({ config, user, invitation, peer: createPeer() });
    heartbeat(channel, () => { files.disabled = true; status('Connection lost.'); });
    files.disabled = false;
    status('Connected.');
    files.onchange = async () => {
      const file = files.files?.[0];
      if (!file) return;
      files.disabled = true;
      try {
        status('Sending…');
        await sendFile(channel, { id: crypto.randomUUID(), mimeType: file.type }, await file.arrayBuffer());
        status('Saved by the dashboard.');
      } catch (error) {
        fail(error);
      }
      files.value = '';
      files.disabled = false;
    };
  } catch (error) {
    fail(error);
  }
};
