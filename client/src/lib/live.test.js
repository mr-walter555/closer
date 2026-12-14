import { describe, expect, it } from 'vitest';
import { isLiveConnected, liveTypesForPath, onLiveEvent, onLiveStatus, startLive } from './live';

describe('liveTypesForPath', () => {
  it('maps API paths to the event types that should reload them', () => {
    expect(liveTypesForPath('/conversations')).toEqual(['conversation']);
    expect(liveTypesForPath('/conversations/abc')).toEqual(['conversation']);
    expect(liveTypesForPath('/orders?status=pending_payment')).toEqual(['order', 'conversation']);
    expect(liveTypesForPath('/business')).toEqual(['business']);
    expect(liveTypesForPath('/products')).toEqual(['product']);
    expect(liveTypesForPath('/customers/c1')).toEqual(['customer', 'conversation']);
    expect(liveTypesForPath('/stats?days=7')).toEqual(['order', 'conversation']);
    expect(liveTypesForPath('/briefs')).toEqual(['order', 'conversation']);
    expect(liveTypesForPath('/delivery-zones')).toEqual(['business']);
    expect(liveTypesForPath('/me')).toEqual([]);
  });
});

describe('startLive', () => {
  it('marks connected on ready, dispatches events, and resets on stop', async () => {
    const events = [];
    const statuses = [];
    const offEvent = onLiveEvent((e) => events.push(e));
    const offStatus = onLiveStatus((s) => statuses.push(s));
    let emit;
    let stopped = false;
    const stop = startLive((signal, onEvent) => {
      emit = onEvent;
      return new Promise((resolve) => {
        stopped = true;
        signal.addEventListener('abort', resolve);
      });
    });

    try {
      emit({ type: 'ready' });
      expect(isLiveConnected()).toBe(true);
      emit({ type: 'conversation', id: 'c1' });
      expect(events).toEqual([{ type: 'conversation', id: 'c1' }]);
      expect(statuses).toEqual([true]);
      stop();
      expect(stopped).toBe(true);
      expect(isLiveConnected()).toBe(false);
      expect(statuses).toEqual([true, false]);
    } finally {
      offEvent();
      offStatus();
      stop();
    }
  });
});
