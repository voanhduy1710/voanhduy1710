-- Contact form: a visitor may leave a phone number instead of an email address.
-- Already applied to the live database: do not run it there again. Another database needs it once, by hand.
-- It only adds and loosens: no row changes, and the old and the new site both work before and after it
-- (src/app/api/contact/route.ts says how). Running it twice is harmless.
--
-- The table's own checks are not kept in this repository. Look at them first; if one insists on an email
-- (for example "email is not null and ..."), it has to be loosened too:
--   select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.contact_messages'::regclass;

begin;

alter table public.contact_messages add column if not exists phone text;
alter table public.contact_messages alter column email drop not null;

-- Digits with at most a + in front, as the site sends it.
alter table public.contact_messages drop constraint if exists contact_messages_phone_check;
alter table public.contact_messages add constraint contact_messages_phone_check
  check (phone is null or phone ~ '^\+?[0-9]{8,15}$');

-- One way to answer has to be there. Rows from before all have an email.
alter table public.contact_messages drop constraint if exists contact_messages_reach_check;
alter table public.contact_messages add constraint contact_messages_reach_check
  check (email is not null or phone is not null);

commit;

-- The API sees the new column once its schema cache is refreshed; Supabase does that by itself, this makes it immediate.
notify pgrst, 'reload schema';
