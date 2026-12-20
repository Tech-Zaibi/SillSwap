import { scheduleBackgroundTask } from '../../server/utils/scheduleBackgroundTask.js';

describe('scheduleBackgroundTask', () => {
  it('logs rejected background work and resolves without leaking an unhandled rejection', async () => {
    const error = new Error('worker failed');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(scheduleBackgroundTask('test worker', async () => { throw error; })).resolves.toBeUndefined();

    expect(log).toHaveBeenCalledWith('[test worker]', error);
    log.mockRestore();
  });
});