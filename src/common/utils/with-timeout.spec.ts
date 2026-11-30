import { withTimeout } from './with-timeout.js';

describe('withTimeout', () => {
  it('resolves when the operation finishes before the deadline', async () => {
    await expect(withTimeout(Promise.resolve('ok'), 50)).resolves.toBe('ok');
  });

  it('rejects when the operation exceeds the deadline', async () => {
    const never = new Promise<void>(() => undefined);

    await expect(withTimeout(never, 10, 'timed out')).rejects.toThrow(
      'timed out',
    );
  });

  it('handles a late resolution without leaking an unhandled rejection', async () => {
    const late = new Promise<string>((resolve) => {
      setTimeout(() => resolve('late'), 30);
    });

    await expect(withTimeout(late, 5)).rejects.toThrow();

    // Let the underlying promise settle after the timeout.
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

  it('handles a late rejection without leaking an unhandled rejection', async () => {
    const late = new Promise<void>((_resolve, reject) => {
      setTimeout(() => reject(new Error('late failure')), 30);
    });

    await expect(withTimeout(late, 5)).rejects.toThrow();

    await new Promise((resolve) => setTimeout(resolve, 50));
  });
});
