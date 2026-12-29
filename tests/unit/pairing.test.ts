import { describe, expect, it, vi } from 'vitest';
import * as pairing from '../../packages/shared-utils/src/pairing';

const config = { apiKey: 'test', databaseUrl: 'https://example.invalid/' };
const user = { uid: 'u1', token: 't1' };
const reply = (status: number) => vi.fn(async () => new Response('{}', { status }));

describe('Pairing', () => {
  it('never sends the pairing secret to Firebase', async () => {
    const request = reply(200);
    const invitation = await pairing.createInvitation(config, user, request);
    expect(JSON.stringify(request.mock.calls)).not.toContain(invitation.secret);
  });

  it('round-trips a link and rejects malformed ones', async () => {
    const invitation = await pairing.createInvitation(config, user, reply(200));
    const link = pairing.buildPairingLink('https://scanner.invalid/', invitation);
    expect(pairing.parsePairingLink(new URL(link).hash)).toEqual(invitation);
    expect(pairing.parsePairingLink('#s=short&k=short')).toBeNull();
  });

  it('reports a rejected claim', async () => {
    expect(await pairing.claimInvitation(config, user, 'id', reply(401))).toBe(false);
  });

  it('reads an unclaimed session as null', async () => {
    const request = vi.fn(async () => new Response('null'));
    expect(await pairing.readScanner(config, user, 'id', request)).toBeNull();
  });
});
