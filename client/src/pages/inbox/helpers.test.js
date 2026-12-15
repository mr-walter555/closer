import { describe, expect, it } from 'vitest';
import { aiTypingFromThread, renderTemplateBody, shortName } from './helpers';

describe('renderTemplateBody', () => {
  it('fills placeholders in order', () => {
    expect(renderTemplateBody('Hi {{1}}, order {{2}} is ready', ['Ada', 'CLS-1'])).toBe('Hi Ada, order CLS-1 is ready');
  });

  it('keeps placeholders still missing a value', () => {
    expect(renderTemplateBody('Hi {{1}}, order {{2}}', ['Ada', '  '])).toBe('Hi Ada, order {{2}}');
    expect(renderTemplateBody('Hi {{1}}')).toBe('Hi {{1}}');
  });
});

describe('aiTypingFromThread', () => {
  const now = new Date().toISOString();
  it('is true when the customer sent the latest message recently in AI mode', () => {
    expect(aiTypingFromThread('ai', [{ direction: 'inbound', sender: 'customer', createdAt: now }], true)).toBe(true);
  });

  it('is false when the agent is off, the chat is human, or the customer message is old', () => {
    const fresh = [{ direction: 'inbound', sender: 'customer', createdAt: now }];
    expect(aiTypingFromThread('ai', fresh, false)).toBe(false);
    expect(aiTypingFromThread('human', fresh, true)).toBe(false);
    expect(
      aiTypingFromThread('ai', [{ direction: 'inbound', sender: 'customer', createdAt: '2020-01-01T00:00:00Z' }], true)
    ).toBe(false);
  });
});

describe('shortName', () => {
  it('shortens full names and leaves handles and phones alone', () => {
    expect(shortName('Ada Okafor')).toBe('Ada O.');
    expect(shortName('@ada_styles')).toBe('@ada_styles');
    expect(shortName('+2348011111111')).toBe('+2348011111111');
  });
});
