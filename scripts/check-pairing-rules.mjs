// Checks the published rules against your real Firebase project. Prints no keys or tokens.
import * as pairing from '../packages/shared-utils/src/pairing.ts';

const config = { apiKey: process.env.VITE_FIREBASE_API_KEY, databaseUrl: process.env.VITE_FIREBASE_DATABASE_URL };
const [desktop, scanner, intruder] = await Promise.all([1, 2, 3].map(() => pairing.signInAnonymously(config)));
const base = config.databaseUrl.replace(/\/+$/, '');
const canRead = async (user, path) => (await fetch(`${base}/${path}.json?auth=${user.token}`)).ok;
const check = (name, ok) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) process.exitCode = 1;
};

const first = await pairing.createInvitation(config, desktop);
const path = `pairings/${first.sessionId}`;
try {
  check('nobody can list sessions', !(await canRead(intruder, 'pairings')));
  check('a stranger cannot read a session', !(await canRead(intruder, path)));
  check('one scanner can pair', await pairing.claimInvitation(config, scanner, first.sessionId));
  check('a second scanner is rejected', !(await pairing.claimInvitation(config, intruder, first.sessionId)));
  check('the desktop sees the session', await canRead(desktop, path));
  const writes = (user, name) => pairing.writeSignal(config, user, first.sessionId, name, 'x').then(() => true, () => false);
  check('the scanner cannot write the offer', !(await writes(scanner, 'offer')));
  check('the desktop can write the offer', await writes(desktop, 'offer'));
  check('the scanner can write the answer', await writes(scanner, 'answer'));
} finally {
  await pairing.revokeInvitation(config, desktop, first.sessionId);
}
check('a revoked invitation is rejected', !(await pairing.claimInvitation(config, intruder, first.sessionId)));
