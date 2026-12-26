# Messages and broadcasts

## Purpose

The product writes to people by e-mail and Telegram in their own language. Administrators can send one message to many
accounts, follow the delivery and stop it.

## Requirements

### Requirement: Messages are sent in the background

The system SHALL store a message in the transaction of the change it belongs to and SHALL send it from a worker, in the language
of the account.

#### Scenario: The mail server is down

- **WHEN** a person asks for a password reset while the mail server does not answer
- **THEN** the request succeeds and the e-mail is sent once the server answers again within the attempts of the job

### Requirement: Failures that cannot heal are final

The system SHALL NOT try again when the recipient or the message is refused for good, such as an unknown address or a person who
blocked the bot. Temporary failures SHALL be tried again.

#### Scenario: The person blocked the bot

- **WHEN** Telegram answers that the bot is blocked by the recipient
- **THEN** the message is not tried again

#### Scenario: The mail server refuses the sender

- **WHEN** the mail server refuses the configured sender address
- **THEN** the message is tried again, because the recipient is not the reason

### Requirement: Telegram decides the pace

The worker SHALL limit how fast it sends to Telegram and SHALL wait as long as Telegram asks.

#### Scenario: Telegram asks to slow down

- **WHEN** Telegram answers that requests come too fast and names a time
- **THEN** the message is sent after that time and does not lose an attempt

### Requirement: One-time links are not kept

The system SHALL remove the link of an e-mail from its job as soon as the job has ended.

#### Scenario: An e-mail with a reset link was sent

- **WHEN** the job of the e-mail has finished
- **THEN** the stored job holds no link

### Requirement: Only drafts can be changed

A broadcast SHALL start as a draft. Only a draft SHALL be editable, removable or sendable, and sending SHALL happen once even when
two administrators act at the same time.

#### Scenario: Editing after sending

- **WHEN** an administrator changes a broadcast that is being sent
- **THEN** the answer is 409 with the code `broadcast_not_editable`

### Requirement: A broadcast reaches each recipient by each channel once

Sending SHALL create one delivery for every active account of the chosen language and every chosen channel by which the account can
be reached. E-mail SHALL go only to confirmed addresses. An interrupted run SHALL continue without creating deliveries twice.

#### Scenario: An account with a confirmed address and no Telegram

- **WHEN** a broadcast by e-mail and Telegram is sent
- **THEN** that account gets one e-mail and counts as one delivery

### Requirement: Progress is visible and every delivery counts once

A broadcast SHALL show how many deliveries exist, arrived and failed. It SHALL be marked sent when all of them have ended.

#### Scenario: A recipient cannot be reached

- **WHEN** one delivery is refused for good and all others arrive
- **THEN** the broadcast is marked sent with one failed delivery

#### Scenario: A worker dies after a delivery was counted

- **WHEN** a delivery was counted as arrived and its job is given up afterwards
- **THEN** it still counts as arrived

#### Scenario: Creating the deliveries fails for good

- **WHEN** the job that creates the deliveries is dead
- **THEN** the broadcast stays in sending, the list of jobs shows the dead job with the id of the broadcast as its key, and starting
  it again continues the broadcast

### Requirement: A broadcast can be stopped

An administrator SHALL be able to stop a broadcast that is being sent. Deliveries that have not started SHALL NOT be sent, and a
stopped broadcast SHALL NOT continue. Sending and stopping SHALL write audit events.

#### Scenario: Stopping halfway

- **WHEN** an administrator stops a broadcast after half of the deliveries
- **THEN** the waiting deliveries are dropped and the counts of the finished ones stay

### Requirement: No update of the bot is lost

The bot SHALL confirm an update to Telegram only after it was handled. An update that is confirmed SHALL NOT be handled again. An
error in the answer to an update SHALL NOT make Telegram send it again.

#### Scenario: The bot dies while it handles an update

- **WHEN** the process ends before an update was handled and Telegram sends it again
- **THEN** the update is refused as long as the first attempt may still run, and is handled after that
