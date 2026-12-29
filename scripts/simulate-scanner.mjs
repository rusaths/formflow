// Stands in for the phone while testing. Pass the copied pairing link in quotes.
import * as pairing from '../packages/shared-utils/src/pairing.ts';

const config = { apiKey: process.env.VITE_FIREBASE_API_KEY, databaseUrl: process.env.VITE_FIREBASE_DATABASE_URL };
const invitation = pairing.parsePairingLink(new URL(process.argv[2]).hash);
if (!invitation) throw new Error('That is not a pairing link.');
const user = await pairing.signInAnonymously(config);
console.log((await pairing.claimInvitation(config, user, invitation.sessionId)) ? 'PAIRED' : 'REJECTED');
