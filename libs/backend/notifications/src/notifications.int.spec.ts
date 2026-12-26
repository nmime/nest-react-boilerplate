import { CoreModule } from '@app/core';
import { DatabaseModule, sql } from '@app/database';
import { createTestDatabase, type TestDatabase } from '@app/database/testing';
import { JobQueue, jobsEntities, JobsWorkerModule, PermanentFailure } from '@app/jobs';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailTransport } from './email-transport';
import { NotificationSender } from './notification-sender';
import { NotificationsWorkerModule } from './notifications.module';

const link = { displayName: 'Ann', url: 'https://app.example.com/reset?token=one-time' };

describe('e-mail jobs', () => {
  const sender = new NotificationSender(new JobQueue());
  const send = vi.fn<EmailTransport['send']>();
  let database: TestDatabase;
  let worker: TestingModule;

  beforeAll(async () => {
    database = await createTestDatabase({ entities: jobsEntities });
    worker = await Test.createTestingModule({
      imports: [
        CoreModule.forRoot({ name: 'test' }),
        DatabaseModule.forRoot({ entities: jobsEntities }),
        JobsWorkerModule,
        NotificationsWorkerModule,
      ],
    })
      .overrideProvider(EmailTransport)
      .useValue({ send })
      .compile();
    await worker.init();
  });
  beforeEach(() => {
    send.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => database.clear());
  afterAll(async () => {
    await worker?.close();
    await database?.close();
  });

  const resetPassword = () =>
    database.em().transactional((em) => sender.email(em, 'ann@example.com', 'reset-password', link, 'ru'));
  const job = async () => {
    const [row] = await sql<{ state: string; stored: string }>(
      database.em(),
      `select state, concat(payload, last_error) as stored from jobs`,
    );
    return row;
  };

  it('sends in the language of the account and forgets the link', async () => {
    await resetPassword();
    await expect.poll(job).toMatchObject({ state: 'done', stored: expect.not.stringContaining('one-time') });
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        to: 'ann@example.com',
        subject: 'Задайте новый пароль',
        text: expect.stringContaining(link.url),
      }),
    );
  });

  it('forgets the link of a mail that cannot be sent, so a retry fails and sends nothing', async () => {
    send.mockRejectedValue(new PermanentFailure('SMTP RCPT TO EENVELOPE 550'));
    await resetPassword();
    await expect.poll(job).toMatchObject({ state: 'dead', stored: expect.not.stringContaining('one-time') });
    await sql(database.em(), `update jobs set state = 'pending', attempts = 0, run_at = now(), finished_at = null`);
    await expect
      .poll(job)
      .toMatchObject({ state: 'dead', stored: expect.stringContaining('Missing or wrong data: url') });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps the link while the mail waits for another try', async () => {
    send.mockRejectedValue(new Error('SMTP CONN ESOCKET'));
    await resetPassword();
    await expect.poll(job).toMatchObject({ state: 'pending', stored: expect.stringMatching(/one-time[^]*ESOCKET/) });
  });

  it('leaves nothing when the transaction fails', async () => {
    const failed = database.em().transactional(async (em) => {
      await sender.email(em, 'ann@example.com', 'verify-email', link, 'en');
      throw new Error('undo');
    });
    await expect(failed).rejects.toThrow('undo');
    expect(await job()).toBeUndefined();
  });
});
