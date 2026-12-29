// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { openSignal, receiveFiles, sealSignal, sendFile, type Channel } from '../../packages/shared-utils/src/transfer';

function channelPair(corrupt = false): [Channel, Channel] {
  const make = () => Object.assign(new EventTarget(), { bufferedAmount: 0, bufferedAmountLowThreshold: 0 }) as Channel;
  const a = make();
  const b = make();
  const deliver = (to: Channel, data: unknown) => queueMicrotask(() => to.dispatchEvent(new MessageEvent('message', { data })));
  a.send = (data) => deliver(b, corrupt && typeof data !== 'string' ? new ArrayBuffer(data.byteLength) : data);
  b.send = (data) => deliver(a, data);
  return [a, b];
}

const file = new Uint8Array(100_000).fill(7).buffer;
const info = { id: 'page-1', mimeType: 'image/jpeg' };

describe('Peer transfer', () => {
  it('delivers a file in chunks and confirms it', async () => {
    const [sender, receiver] = channelPair();
    let saved: ArrayBuffer | undefined;
    receiveFiles(receiver, async (_info, data) => { saved = data; });
    await sendFile(sender, info, file);
    expect(new Uint8Array(saved!)).toEqual(new Uint8Array(file));
  });

  it('fails when data is corrupted or cannot be saved', async () => {
    const [sender, receiver] = channelPair(true);
    receiveFiles(receiver, async () => {});
    await expect(sendFile(sender, info, file)).rejects.toThrow('could not save');
    const [sender2, receiver2] = channelPair();
    receiveFiles(receiver2, async () => { throw new Error('full'); });
    await expect(sendFile(sender2, info, file)).rejects.toThrow('could not save');
  });

  it('rejects altered or reflected connection details', async () => {
    const sealed = await sealSignal('secret', 'session', 'offer', 'sdp-text');
    expect(await openSignal('secret', 'session', 'offer', sealed)).toBe('sdp-text');
    await expect(openSignal('secret', 'session', 'answer', sealed)).rejects.toThrow('verification');
    await expect(openSignal('secret', 'session', 'offer', sealed.replace('sdp-text', 'other'))).rejects.toThrow('verification');
  });
});
