import { parseWebhookUrl } from '../../src/domain/webhook-url';

describe('parseWebhookUrl', () => {
  it('accepts a public URL', () => {
    expect(parseWebhookUrl('https://client.example/hook', false)).toBe(
      'https://client.example/hook',
    );
  });

  it.each([
    'not-a-url',
    'ftp://client.example',
    'https://user:password@client.example',
    'http://localhost:3000',
    'http://127.0.0.1',
    'http://2130706433', // 127.0.0.1 in decimal
    'http://10.1.2.3',
    'http://169.254.169.254/latest/meta-data',
    'http://[::1]',
    'http://[::ffff:10.0.0.1]',
  ])('rejects %s', (url) => {
    expect(() => parseWebhookUrl(url, false)).toThrow(
      expect.objectContaining({ code: 'INVALID_DATA' }),
    );
  });

  it('allows private hosts only when enabled (development)', () => {
    expect(parseWebhookUrl('http://webhook-mock:4000/', true)).toBe('http://webhook-mock:4000/');
  });
});
