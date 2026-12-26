# Endpoint contracts

## Purpose

The api and its clients share one definition per endpoint. It decides who may call the endpoint, what may be sent and what
may come back, so that neither side can drift from the other.

## Requirements

### Requirement: Every endpoint has one definition

Every product endpoint of the api SHALL be served from a shared definition with method, path, access, input and output. Clients SHALL
use the same definition.

#### Scenario: A definition without a server

- **WHEN** a definition exists that the api does not serve
- **THEN** the integration tests fail

### Requirement: Access is closed by default

The api SHALL check the declared access before it handles a request. A route that declares neither access nor that it is
internal SHALL be refused.

#### Scenario: No session

- **WHEN** a request without a valid session reaches an endpoint that is not public
- **THEN** the answer is 401 with the code `unauthorized`

#### Scenario: A missing permission

- **WHEN** a signed-in account without the declared permission calls the endpoint
- **THEN** the answer is 403 with the code `forbidden`

### Requirement: Input is checked and unknown fields are dropped

The api SHALL check params, query and body against the definition before any product code runs.

#### Scenario: A wrong value

- **WHEN** a request has a value that does not fit
- **THEN** the answer is 422 with the code `validation_failed` and names each wrong field by its path

### Requirement: Output contains only declared fields

The api SHALL send only fields that the definition declares.

#### Scenario: The server has more data

- **WHEN** a handler returns a field that the definition does not name
- **THEN** the answer does not contain it

### Requirement: Errors have one format

Every error SHALL be an `application/problem+json` body as in RFC 9457, with a code from a closed list, a text in the language of the
person and the request id. Internal details SHALL NOT be sent.

#### Scenario: An unexpected error

- **WHEN** a handler fails with an error nobody planned for
- **THEN** the answer is 500 with the code `internal` and a request id, and the cause is only in the log under that id

### Requirement: Other sites cannot act for a person

The api SHALL refuse requests that change something when a browser sends them from another site that is not on the allow list.

#### Scenario: A form on another site

- **WHEN** a page of another site makes the browser send a POST request to the api
- **THEN** the answer is 403 with the code `csrf_rejected`

### Requirement: Lists page forward by cursor

Lists that can grow without a limit SHALL be ordered newest first, SHALL return at most 100 items and SHALL give a cursor for the next
page, or none on the last one.

#### Scenario: More items than one page

- **WHEN** a client asks for 2 of 3 items and then for the next page with the returned cursor
- **THEN** it gets each item exactly once and no cursor with the last page
