import { isIPv6 } from 'node:net';
import { setTimeout as pause } from 'node:timers/promises';
import { Throttle } from '@app/core';
import { Injectable } from '@nestjs/common';

const quarter = 15 * 60_000;
const hour = 60 * 60_000;

/** The limits of public account endpoints. They count what was asked for, so they say nothing about who exists. */
@Injectable()
export class AuthThrottles {
  constructor(private readonly throttle: Throttle) {}

  async login(email: string, ip: string): Promise<void> {
    await this.throttle.hit(`login:ip:${networkOf(ip)}`, { limit: 100, windowMs: quarter });
    await this.throttle.hit(this.loginKey(email, ip), { limit: 10, windowMs: quarter });
  }

  loginSucceeded(email: string, ip: string): Promise<void> {
    return this.throttle.reset(this.loginKey(email, ip));
  }

  /** Before anything that sends an e-mail to an address somebody typed in. */
  async mail(email: string, ip: string): Promise<void> {
    await this.throttle.hit(`mail:ip:${networkOf(ip)}`, { limit: 30, windowMs: hour });
    await this.throttle.hit(`mail:to:${email}`, { limit: 5, windowMs: hour });
  }

  /** Guessing the current password from inside a stolen session. */
  passwordChange(userId: string): Promise<void> {
    return this.throttle.hit(`password:${userId}`, { limit: 10, windowMs: quarter });
  }

  private loginKey(email: string, ip: string): string {
    return `login:${networkOf(ip)}:${email}`;
  }
}

/** One IPv6 customer owns a /64: its first four groups. An address that starts shorter has the rest as zeros. */
export function networkOf(ip: string): string {
  if (!isIPv6(ip) || ip.toLowerCase().startsWith('::ffff:')) return ip;
  return `${ip.toLowerCase().split('::')[0]?.split(':').slice(0, 4).join(':')}::/64`;
}

const answerMs = 300;

/** Takes the same time whether or not the account exists. Password hashing alone does not hide a skipped insert. */
export async function inEvenTime<T>(work: () => Promise<T>): Promise<T> {
  const [result] = await Promise.all([work(), pause(answerMs)]);
  return result;
}
