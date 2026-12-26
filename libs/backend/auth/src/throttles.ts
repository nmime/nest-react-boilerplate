import { setTimeout as pause } from 'node:timers/promises';
import { clientKey, Throttle } from '@app/core';
import { Injectable } from '@nestjs/common';

const quarter = 15 * 60_000;
const hour = 60 * 60_000;

/** The limits of public account endpoints. They count what was asked for, so they say nothing about who exists. */
@Injectable()
export class AuthThrottles {
  constructor(private readonly throttle: Throttle) {}

  async login(email: string, ip: string): Promise<void> {
    await this.throttle.hit(`login:ip:${clientKey(ip)}`, { limit: 100, windowMs: quarter });
    await this.throttle.hit(this.loginKey(email, ip), { limit: 10, windowMs: quarter });
    // Guesses from many addresses at once. A success does not reset it, or the owner would reset it for the guesser.
    await this.throttle.hit(`login:account:${email}`, { limit: 100, windowMs: hour });
  }

  loginSucceeded(email: string, ip: string): Promise<void> {
    return this.throttle.reset(this.loginKey(email, ip));
  }

  /** Before anything that sends an e-mail to an address somebody typed in. */
  async mail(email: string, ip: string): Promise<void> {
    await this.throttle.hit(`mail:ip:${clientKey(ip)}`, { limit: 30, windowMs: hour });
    await this.throttle.hit(`mail:to:${email}`, { limit: 5, windowMs: hour });
  }

  /** Guessing the current password from inside a stolen session. */
  passwordChange(userId: string): Promise<void> {
    return this.throttle.hit(`password:${userId}`, { limit: 10, windowMs: quarter });
  }

  private loginKey(email: string, ip: string): string {
    return `login:${clientKey(ip)}:${email}`;
  }
}

const answerMs = 300;

/** Takes the same time whether or not the account exists. Password hashing alone does not hide a skipped insert. */
export async function inEvenTime<T>(work: () => Promise<T>): Promise<T> {
  const [result] = await Promise.all([work(), pause(answerMs)]);
  return result;
}
