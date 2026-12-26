import { PermanentFailure } from '@app/jobs';
import { expect, it } from 'vitest';
import { notificationsConfig } from './config';
import { emailFailure } from './email-transport';

const smtpError = (fields: object) => Object.assign(new Error('ann@example.com https://app/reset?token=abc'), fields);

it.each([
  [
    'an unknown address',
    { code: 'EENVELOPE', command: 'RCPT TO', responseCode: 550, response: '550 5.1.1 <ann@example.com>' },
  ],
  [
    'a refused message',
    { code: 'EMESSAGE', command: 'DATA', responseCode: 554, response: '554 spam https://app/reset?token=abc' },
  ],
  ['an address that cannot be sent', { code: 'EENVELOPE', command: 'API' }],
])('gives up on %s', (_, fields) => {
  expect(emailFailure(smtpError(fields))).toBeInstanceOf(PermanentFailure);
});

it.each([
  ['greylisting', { code: 'EENVELOPE', command: 'RCPT TO', responseCode: 451, response: '451 4.7.1 later' }],
  ['a wrong password in the settings', { code: 'EAUTH', command: 'AUTH PLAIN', responseCode: 535, response: '535 no' }],
  [
    'a sender that the server refuses',
    { code: 'EENVELOPE', command: 'MAIL FROM', responseCode: 550, response: '550 5.7.1 domain not verified' },
  ],
  ['a server that is away', { code: 'ESOCKET', command: 'CONN' }],
])('tries again after %s', (_, fields) => {
  expect(emailFailure(smtpError(fields))).not.toBeInstanceOf(PermanentFailure);
});

it('keeps only codes: servers quote addresses and links', () => {
  const { message, cause } = emailFailure(
    smtpError({ code: 'EENVELOPE', command: 'RCPT TO', responseCode: 550, response: '550 5.1.1 <ann@example.com> no' }),
  );
  expect([message, cause]).toEqual(['SMTP RCPT TO EENVELOPE 550 5.1.1', undefined]);
});

it('needs a server and a sender outside development', () => {
  expect(notificationsConfig.load({}).SMTP_URL).toBe('smtp://localhost:51025');
  expect(() => notificationsConfig.load({ NODE_ENV: 'production' })).toThrow(/SMTP_URL[^]*MAIL_FROM/);
});
