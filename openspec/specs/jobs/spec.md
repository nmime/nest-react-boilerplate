# Jobs

## Purpose

Work that may be slow or may fail runs in the background, without being lost and without holding up the request that
caused it. Administrators can see what failed and start it again.

## Requirements

### Requirement: A job belongs to the change that needs it

A job SHALL be stored in the same database transaction as the change that causes it.

#### Scenario: The change fails

- **WHEN** a transaction enqueues a job and then rolls back
- **THEN** the job does not exist and never runs

### Requirement: One unfinished job per key

While a job with a name and key is waiting or running, the system SHALL NOT add another one with the same name and key.

#### Scenario: Enqueueing twice

- **WHEN** a second job with the same name and key is enqueued while the first one waits
- **THEN** only the first one exists and the caller learns that nothing was added

### Requirement: A job runs at least once

The system SHALL run a stored job until it succeeds or is given up, also when a worker disappears. Two workers SHALL NOT
hold the same job at the same time, and a worker that lost a job SHALL NOT change its state.

#### Scenario: A worker disappears

- **WHEN** a worker stops without a word while it runs a job
- **THEN** the job returns to the queue after its lease has ended and another worker runs it

#### Scenario: The database host vanishes

- **WHEN** the database stops answering without closing the connections of a worker
- **THEN** the worker gives up on the query after a limited time and claims jobs again once the database is back

### Requirement: Bulk jobs do not delay the others

Jobs that come in large numbers SHALL be marked as bulk. A worker SHALL start other due jobs first. A worker that may run several
jobs at a time SHALL keep one place free of bulk jobs.

#### Scenario: A password e-mail during a broadcast

- **WHEN** thousands of deliveries are due and somebody asks for a password reset
- **THEN** the e-mail with the link does not wait for any of these deliveries

### Requirement: Failures are tried again with growing pauses

A failed job SHALL run again after a pause that grows with each attempt. After its last attempt it SHALL be marked dead with the
error. A request to wait SHALL NOT count as an attempt, and a permanent failure SHALL make the job dead at once.

#### Scenario: The last attempt fails

- **WHEN** a job fails as often as it may
- **THEN** it is dead, does not run again by itself and shows its last error

#### Scenario: A provider asks to wait

- **WHEN** a handler reports that the job must wait for a given time
- **THEN** the job runs again after that time and the number of its attempts has not grown

### Requirement: Stopping a worker loses nothing

When a worker is told to stop, it SHALL take no new jobs and let running jobs end. A job that does not end in time SHALL go back
to the queue without a lost attempt.

#### Scenario: Deploying during a long job

- **WHEN** a worker stops while a job runs longer than the time for stopping
- **THEN** another worker starts that job again

### Requirement: Finished jobs are cleaned up and dead ones are kept

The system SHALL delete successful jobs after seven days. It SHALL keep dead jobs.

#### Scenario: Old jobs

- **WHEN** a successful and a dead job both ended eight days ago
- **THEN** only the dead one still exists

### Requirement: Administrators can inspect and retry jobs

Accounts with `jobs:read` SHALL see the jobs with their state and last error, but never their payload. Accounts with `jobs:write`
SHALL be able to start a dead job again.

#### Scenario: Retrying a dead job

- **WHEN** an owner starts a dead job again
- **THEN** it waits in the queue with no attempts counted and the audit log names the owner

#### Scenario: Retrying a job that is not dead

- **WHEN** somebody starts a job again that is waiting, running or done
- **THEN** the answer is 409 with the code `job_not_retryable`
