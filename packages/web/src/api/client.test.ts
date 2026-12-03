import { describe, expect, it } from 'vitest';
import { parseWsEvent, resolveWsUrl } from './client';

describe('ws client helpers', () => {
  it('builds ws / wss urls on the same origin', () => {
    expect(resolveWsUrl({ protocol: 'http:', host: 'localhost:5173' })).toBe('ws://localhost:5173/ws');
    expect(resolveWsUrl({ protocol: 'https:', host: 'fk.example.com' })).toBe('wss://fk.example.com/ws');
  });

  it('parses valid frames and rejects malformed ones', () => {
    expect(parseWsEvent('{"type":"page:changed","pageId":"p1","timestamp":1}')).toEqual({
      type: 'page:changed',
      pageId: 'p1',
      timestamp: 1,
    });
    expect(parseWsEvent('not json')).toBeNull();
    expect(parseWsEvent('{"type":1}')).toBeNull();
    expect(parseWsEvent(null)).toBeNull();
  });
});
