# Accounts and sessions

## Purpose

People create accounts, sign in by several methods and stay signed in safely. Administrators manage accounts without
being able to give themselves more rights or to lock everybody out.

## Requirements

### Requirement: Password sign-in needs a confirmed address

The system SHALL start a session for an e-mail address and password only when the password is right, the account is active
and the address is confirmed. The state of an account SHALL be told only to somebody who gave the right password.

#### Scenario: The address is not confirmed

- **WHEN** somebody signs in with the right password of an account whose address is not confirmed
- **THEN** the answer is 403 with the code `email_not_verified` and no session starts

#### Scenario: Unknown address or wrong password

- **WHEN** somebody signs in with an unknown address, or with a wrong password for a known one
- **THEN** both answers are 401 with the code `invalid_credentials`

### Requirement: Public endpoints do not reveal accounts

Registration, sending the confirmation again and asking for a password reset SHALL answer the same for known and unknown
addresses.

#### Scenario: Registering a known address

- **WHEN** somebody registers with an address that already has an account
- **THEN** the answer is the same as for a new address, the account stays unchanged and its owner gets an e-mail about it

### Requirement: Links from e-mails work once

A link that confirms an address, resets a password or links Telegram SHALL expire, SHALL work once, and SHALL stop working when
a newer link of the same kind is made.

#### Scenario: Using a link a second time

- **WHEN** a used, expired or replaced link is opened
- **THEN** the answer is 400 with the code `token_invalid` and nothing changes

### Requirement: Session tokens are secret and end with inactivity

The system SHALL store only a hash of a session token, SHALL send the token only in an `HttpOnly` cookie, and SHALL end a
session that has not been used for 30 days.

#### Scenario: Signing in where a session exists

- **WHEN** somebody signs in with a browser that already sends a session cookie
- **THEN** the old session ends and the browser gets a new token

### Requirement: New credentials end old sessions

A password reset SHALL end every session of the account. A password change SHALL end every session except the current one.

#### Scenario: Changing the password

- **WHEN** a person who is signed in on two devices changes the password on one of them
- **THEN** the other device is signed out at its next request and the first one stays signed in

### Requirement: Providers do not take over accounts

The system SHALL join a provider identity with an existing account of the same address only when the provider and the
account have both confirmed that address. The last way to sign in to an account SHALL NOT be removable.

#### Scenario: The account never confirmed its address

- **WHEN** somebody signs in with a provider whose address belongs to an account that never confirmed it
- **THEN** the sign-in is refused with the code `email_not_verified`

#### Scenario: Removing the only provider

- **WHEN** an account without a password removes its only provider
- **THEN** the answer is 409 with the code `last_sign_in_method`

### Requirement: Mini App launch data works once

The system SHALL accept signed Telegram launch data for five minutes and once. When it cannot tell whether the data was used
before, it SHALL refuse the sign-in.

#### Scenario: Replaying launch data

- **WHEN** launch data that already signed somebody in is sent again
- **THEN** the answer is 401 with the code `sign_in_failed`

### Requirement: Administrators stay within their own rights

An administrator SHALL NOT grant, or act on an account that has, a role with permissions the administrator lacks. The last
active owner SHALL NOT lose the role or be blocked. Every change to an account SHALL write an audit event with the actor and
the reason, in the same transaction.

#### Scenario: An admin acts on an owner

- **WHEN** an account with the role `admin` tries to block an account with the role `owner`
- **THEN** the answer is 403 with the code `role_not_allowed` and nothing changes

#### Scenario: Blocking an account

- **WHEN** an administrator blocks an account and gives a reason
- **THEN** its sessions and its unused links stop working and the audit log names the administrator and the reason
