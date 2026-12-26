import { Migration } from '@mikro-orm/migrations';

/**
 * Conventions for every migration: import nothing from the workspace, plural snake_case tables, `uuid` keys made by
 * the application, `timestamptz`, NULL means absent, value lists are checked in code and not here.
 */
export class Migration20261226000000Baseline extends Migration {
  override up(): void {
    this.accounts();
    this.signIn();
    this.jobs();
    this.auditLog();
    this.features();
  }

  private accounts(): void {
    this.addSql(`
      create table users (
        id uuid not null,
        email text null,
        email_verified_at timestamptz null,
        display_name text not null,
        locale text not null,
        status text not null default 'active',
        roles text[] not null,
        credential_revision int not null default 0,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        primary key (id),
        constraint uq__users__email unique (email),
        constraint ck__users__email_lower check (email = lower(email))
      )`);
    this.addSql('create index ix__users__status_id on users (status, id)');
    this.addSql('create index ix__users__roles on users using gin (roles)');

    this.addSql(`
      create table user_passwords (
        user_id uuid not null,
        hash text not null,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        primary key (user_id),
        constraint fk__user_passwords__user_id foreign key (user_id) references users (id) on delete cascade
      )`);

    this.addSql(`
      create table user_identities (
        id uuid not null,
        user_id uuid not null,
        provider text not null,
        subject text not null,
        profile jsonb not null,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        primary key (id),
        constraint uq__user_identities__provider_subject unique (provider, subject),
        constraint uq__user_identities__user_id_provider unique (user_id, provider),
        constraint fk__user_identities__user_id foreign key (user_id) references users (id) on delete cascade
      )`);
  }

  private signIn(): void {
    this.addSql(`
      create table sessions (
        id uuid not null,
        user_id uuid not null,
        token_hash text not null,
        credential_revision int not null,
        ip text null,
        user_agent text null,
        created_at timestamptz not null default now(),
        last_seen_at timestamptz not null default now(),
        expires_at timestamptz not null,
        primary key (id),
        constraint uq__sessions__token_hash unique (token_hash),
        constraint fk__sessions__user_id foreign key (user_id) references users (id) on delete cascade
      )`);
    this.addSql('create index ix__sessions__user_id on sessions (user_id)');
    this.addSql('create index ix__sessions__expires_at on sessions (expires_at)');

    this.addSql(`
      create table one_time_tokens (
        id uuid not null,
        user_id uuid not null,
        purpose text not null,
        token_hash text not null,
        created_at timestamptz not null default now(),
        expires_at timestamptz not null,
        consumed_at timestamptz null,
        primary key (id),
        constraint uq__one_time_tokens__token_hash unique (token_hash),
        constraint fk__one_time_tokens__user_id foreign key (user_id) references users (id) on delete cascade
      )`);
    this.addSql('create index ix__one_time_tokens__user_id_purpose on one_time_tokens (user_id, purpose)');
    this.addSql('create index ix__one_time_tokens__expires_at on one_time_tokens (expires_at)');
  }

  private jobs(): void {
    this.addSql(`
      create table jobs (
        id uuid not null,
        name text not null,
        key text collate "C" null,
        payload jsonb not null,
        state text not null default 'pending',
        attempts int not null default 0,
        bulk boolean not null default false,
        run_at timestamptz not null default now(),
        lease_token uuid null,
        lease_until timestamptz null,
        last_error text null,
        created_at timestamptz not null default now(),
        finished_at timestamptz null,
        primary key (id)
      )`);
    // Unfinished means pending or running.
    this.addSql('create unique index uq__jobs__name_key on jobs (name, key) where finished_at is null');
    this.addSql(`create index ix__jobs__bulk_run_at on jobs (bulk, run_at) where state = 'pending'`);
    this.addSql(`create index ix__jobs__lease_until on jobs (lease_until) where state = 'running'`);
    this.addSql(`create index ix__jobs__finished_at on jobs (finished_at) where state = 'done'`);
    this.addSql('create index ix__jobs__state_id on jobs (state, id)');
  }

  private auditLog(): void {
    // No foreign key: the record of who did what must survive the account.
    this.addSql(`
      create table audit_events (
        id uuid not null,
        actor_id uuid null,
        action text not null,
        target_type text not null,
        target_id text not null,
        reason text null,
        before jsonb null,
        after jsonb null,
        request_id text null,
        created_at timestamptz not null default now(),
        primary key (id)
      )`);
    this.addSql('create index ix__audit_events__actor_id_id on audit_events (actor_id, id)');
    this.addSql('create index ix__audit_events__action_id on audit_events (action, id)');
    this.addSql('create index ix__audit_events__target_type_target_id_id on audit_events (target_type, target_id, id)');
    this.addSql('create index ix__audit_events__created_at on audit_events (created_at)');
  }

  private features(): void {
    this.addSql(`
      create table broadcasts (
        id uuid not null,
        title text not null,
        body text not null,
        channels text[] not null,
        audience_locale text null,
        status text not null default 'draft',
        total int not null default 0,
        delivered int not null default 0,
        failed int not null default 0,
        fan_out_cursor uuid null,
        created_by uuid null,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        started_at timestamptz null,
        finished_at timestamptz null,
        primary key (id),
        constraint fk__broadcasts__created_by foreign key (created_by) references users (id) on delete set null
      )`);

    this.addSql(`
      create table notes (
        id uuid not null,
        user_id uuid not null,
        title text not null,
        body text not null,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        primary key (id),
        constraint fk__notes__user_id foreign key (user_id) references users (id) on delete cascade
      )`);
    // The search in title and body is a plain ILIKE inside one owner's rows, so it needs no index of its own.
    this.addSql('create index ix__notes__user_id_id on notes (user_id, id)');
  }
}
