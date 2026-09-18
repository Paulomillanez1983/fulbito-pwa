insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'tournament-media',
  'tournament-media',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public can read tournament media" on storage.objects;
create policy "public can read tournament media"
on storage.objects for select
using (bucket_id = 'tournament-media');

drop policy if exists "authenticated can upload tournament media" on storage.objects;
create policy "authenticated can upload tournament media"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'tournament-media'
  and owner = (select auth.uid())
);

drop policy if exists "owners can update tournament media" on storage.objects;
create policy "owners can update tournament media"
on storage.objects for update
to authenticated
using (
  bucket_id = 'tournament-media'
  and owner = (select auth.uid())
)
with check (
  bucket_id = 'tournament-media'
  and owner = (select auth.uid())
);

drop policy if exists "owners can delete tournament media" on storage.objects;
create policy "owners can delete tournament media"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'tournament-media'
  and owner = (select auth.uid())
);
