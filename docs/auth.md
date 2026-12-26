# Sign-in and accounts

The code is in `libs/backend/auth`; the endpoints are `auth.api.ts`, `me.api.ts` and `users.api.ts` in
`libs/common/contracts/src`.

## Ways to sign in

| Method                  | On when                                           | Notes                                     |
| ----------------------- | ------------------------------------------------- | ----------------------------------------- |
| E-mail and password     | always                                            | only after the address is confirmed       |
| Google                  | `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`     | OpenID Connect with PKCE, state and nonce |
| Telegram in the browser | `TELEGRAM_CLIENT_ID` and `TELEGRAM_CLIENT_SECRET` | OpenID Connect, the same code             |
| Telegram Mini App       | `TELEGRAM_BOT_TOKEN`                              | signed launch data, 5 minutes, single use |

Register this redirect address with a provider: `<PUBLIC_URL>/api/auth/providers/<google or telegram>/callback`.

The sign-in page asks `GET /api/auth/options` which methods are on, so nothing is configured in the web apps.

## Accounts and identities

An account may have a password and one identity per provider. The first sign-in with an unknown identity creates an
account. When its address belongs to an existing account:

- The provider has not confirmed the address: the sign-in is refused with `email_not_verified`.
- Both have confirmed it: the identity is added to the account.
- Only the provider has confirmed it: the person takes the account over. Its password, one-time links and sessions are
  deleted, because anybody could have registered the address.

For the same reason the link in the confirmation e-mail asks for the password of the account, and then signs in. A wrong
password (`invalid_credentials`) leaves the link usable. Somebody who does not know the password uses "forgot password":
a reset also confirms the address, replaces the password and ends all sessions and links.

People link and unlink providers under Settings, Connections. The last way to sign in cannot be removed. With
`TELEGRAM_BOT_TOKEN` set, Telegram is linked by a one-time link that opens the bot. The bot shows the name and the masked
address of the account and connects it only after "Connect" is pressed, because the link may come from somebody else.
Opening the bot also allows it to write to the person.

Registration, "send again" and "forgot password" answer the same for known and unknown addresses. A known address gets an
e-mail that says an account exists.

## Sessions

- The cookie holds 256 random bits. The database stores only their SHA-256.
- The cookie is `__Host-session` over https and `session` over plain http in development. It is `HttpOnly` and
  `SameSite=Lax`; for a Mini App it is `SameSite=None; Partitioned`, because Telegram Web shows the app in a frame.
- A session lasts 30 days from its last use.
- A new password raises `credential_revision` of the account. Sessions with an older number are invalid at once. A password
  change keeps the current session; a reset ends all of them.
- Blocking an account deletes its sessions and its one-time links.
- Code that changes an account together with its links, passwords or sessions locks the account first (`lockUser`).

One-time links work once and only the newest one of its kind: 24 hours to confirm an address, 1 hour to reset a password,
10 minutes to link Telegram.

## Limits

| What                      | Limit                                                    |
| ------------------------- | -------------------------------------------------------- |
| Password sign-in          | 10 per address and client, 100 per client, in 15 minutes |
| Password sign-in          | 100 per address in one hour, also after a success        |
| Requests that send e-mail | 5 per recipient, 30 per client, in one hour              |
| Password change           | 10 per account in 15 minutes                             |
| Every request to the api  | bursts of 300, then 30 per second per client and process |

Confirming an address counts as a password sign-in. Somebody who uses up the limit of an address from many clients keeps its
owner out for at most an hour too; sign-in with a provider still works.

The limits are in `throttles.ts` of this library and `http/rate-limit.ts` of `@app/core`. All but the last one count in Redis.

## Roles and permissions

`libs/common/contracts/src/permissions.ts` is the only list. Accounts have roles, endpoints ask for a permission, and the
admin console hides what the account may not do.

| Role      | May                                                                   |
| --------- | --------------------------------------------------------------------- |
| `user`    | use the user app                                                      |
| `support` | read everything in the admin console                                  |
| `admin`   | also manage accounts, roles and broadcasts; not start dead jobs again |
| `owner`   | everything                                                            |

Nobody can grant, or act on an account with, a role that has permissions they lack themselves. The last active owner cannot
be blocked or lose the role. Each action needs a reason and writes an audit event.

The first owner comes from the command line, see [Deployment](deployment.md#the-first-owner).

To add a permission, add it to `permissions` and to the roles that hold it, then use it as `access` of an endpoint and as
`permission` of a page in `apps/admin/src/router.tsx`.

## Adding a provider

It must support OpenID Connect discovery.

1. `libs/common/contracts/src/me.api.ts`: its name in `identityProviders`.
2. `libs/backend/auth/src/oidc-client.ts`: issuer, scope and how its claims become an account, in `providers`.
3. `libs/backend/auth/src/config.ts`: the two variables and the pair in `providerCredentials`. Also in `.env.example`.
4. `apps/web/src/auth/providers.tsx`: the name on the button. In the catalogs of `apps/admin`: `signIn.provider.<name>` and
   `provider.<name>`.

## Telegram Mini App

Telegram opens Mini Apps over https only, so testing in Telegram needs a public https address as `PUBLIC_URL`. The bot
then sets its menu button to that address by itself. Inside Telegram the app signs in with the launch data, follows the
theme, and hides "Sign out", which would sign in again at once.
