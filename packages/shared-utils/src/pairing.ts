// Temporary signalling over Firebase REST. Never put student data through this module.
export interface FirebaseConfig { apiKey: string; databaseUrl: string }
export interface SignedInUser { uid: string; token: string }
export interface Invitation { sessionId: string; secret: string }

function randomToken(bytes: number): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...raw)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function signInAnonymously(config: FirebaseConfig, request = fetch): Promise<SignedInUser> {
  const res = await request(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(config.apiKey)}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(`Sign-in failed: ${data?.error?.message ?? res.status}`);
  return { uid: data.localId, token: data.idToken };
}

function sessionUrl(config: FirebaseConfig, user: SignedInUser, path: string): string {
  return `${config.databaseUrl.replace(/\/+$/, '')}/pairings/${path}.json?auth=${encodeURIComponent(user.token)}`;
}

/** Desktop: creates a one-time invitation. The secret stays out of Firebase. */
export async function createInvitation(config: FirebaseConfig, user: SignedInUser, request = fetch): Promise<Invitation> {
  const invitation = { sessionId: randomToken(24), secret: randomToken(32) };
  const res = await request(sessionUrl(config, user, invitation.sessionId), {
    method: 'PUT',
    body: JSON.stringify({ owner: user.uid, createdAt: { '.sv': 'timestamp' } })
  });
  if (!res.ok) throw new Error(`Could not create the invitation (${res.status}).`);
  return invitation;
}

/** Scanner: returns false if the invitation is used, expired or revoked. */
export async function claimInvitation(config: FirebaseConfig, user: SignedInUser, sessionId: string, request = fetch): Promise<boolean> {
  const res = await request(sessionUrl(config, user, `${sessionId}/scanner`), {
    method: 'PUT',
    body: JSON.stringify(user.uid)
  });
  if (res.status === 401 || res.status === 403) return false;
  if (!res.ok) throw new Error(`Could not pair (${res.status}).`);
  return true;
}

export async function revokeInvitation(config: FirebaseConfig, user: SignedInUser, sessionId: string, request = fetch): Promise<void> {
  const res = await request(sessionUrl(config, user, sessionId), { method: 'DELETE' });
  if (!res.ok) throw new Error(`Could not revoke the invitation (${res.status}).`);
}

// The values go after "#", which browsers do not send to the web host.
export function buildPairingLink(scannerUrl: string, { sessionId, secret }: Invitation): string {
  return `${scannerUrl.split('#')[0]}#s=${sessionId}&k=${secret}`;
}

export function parsePairingLink(hash: string): Invitation | null {
  const match = /^#s=([\w-]{32})&k=([\w-]{43})$/.exec(hash);
  return match ? { sessionId: match[1]!, secret: match[2]! } : null;
}

/** Desktop: the paired scanner's ID, or null while waiting. */
export async function readScanner(config: FirebaseConfig, user: SignedInUser, sessionId: string, request = fetch): Promise<string | null> {
  const res = await request(sessionUrl(config, user, `${sessionId}/scanner`));
  if (!res.ok) throw new Error(`Could not check the pairing (${res.status}).`);
  return res.json();
}

/** Writes a signed connection description. Each can be written only once. */
export async function writeSignal(config: FirebaseConfig, user: SignedInUser, sessionId: string, name: 'offer' | 'answer', value: string): Promise<void> {
  const res = await fetch(sessionUrl(config, user, `${sessionId}/${name}`), { method: 'PUT', body: JSON.stringify(value) });
  if (!res.ok) throw new Error(`Could not send the connection details (${res.status}).`);
}

export async function readSignal(config: FirebaseConfig, user: SignedInUser, sessionId: string, name: 'offer' | 'answer'): Promise<string | null> {
  const res = await fetch(sessionUrl(config, user, `${sessionId}/${name}`));
  if (!res.ok) throw new Error(`Could not read the connection details (${res.status}).`);
  return res.json();
}
