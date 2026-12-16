import { ipcErrorCode } from './ipc-error';

describe('structured native error codes', () => {
  it('acknowledges a known code independently of text or other payload fields', () => {
    expect(ipcErrorCode({ code: 'stale_context', message: 'Unexpected text' })).toBe(
      'stale_context',
    );
    expect(ipcErrorCode({ code: 'invalid_field', field: 'title' })).toBe('invalid_field');
  });

  it.each([
    null,
    'stale_context',
    new Error('The active profile changed'),
    {},
    { code: 123 },
    { code: 'unknown' },
    { code: 'constructor' },
  ])('rejects an unknown or malformed payload', (payload) => {
    expect(ipcErrorCode(payload)).toBeNull();
  });

  it('recognizes codes in serialized payloads and ignores inherited values', () => {
    expect(ipcErrorCode(JSON.parse('{"code":"busy"}'))).toBe('busy');
    expect(ipcErrorCode(Object.create({ code: 'stale_context' }))).toBeNull();
  });
});
