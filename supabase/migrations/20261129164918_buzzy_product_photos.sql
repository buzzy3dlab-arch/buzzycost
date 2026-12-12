create table if not exists public.buzzy_product_photos (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null check (char_length(product_id) between 1 and 160),
  image text not null check (
    octet_length(image) between 28 and 200000
    and image ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'
  ),
  primary key (user_id, product_id)
);

alter table public.buzzy_product_photos enable row level security;
revoke all on public.buzzy_product_photos from public, anon, authenticated;
grant select, insert, update, delete on public.buzzy_product_photos to authenticated;

drop policy if exists buzzy_photo_owner on public.buzzy_product_photos;
create policy buzzy_photo_owner on public.buzzy_product_photos
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
