create or replace function public.buzzy_restore_backup(
  expected_revision integer,
  backup_data jsonb,
  backup_photos jsonb
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  current_revision integer;
  new_revision integer;
begin
  if owner_id is null then
    raise insufficient_privilege;
  end if;
  if jsonb_typeof(backup_data -> 'products') is distinct from 'array'
      or jsonb_typeof(backup_photos) is distinct from 'object' then
    raise invalid_parameter_value;
  end if;
  if exists (
    select 1 from jsonb_each(backup_photos) as photo
    where jsonb_typeof(photo.value) <> 'string'
      or not exists (
        select 1 from jsonb_array_elements(backup_data -> 'products') as product
        where product.value ->> 'id' = photo.key
      )
  ) then
    raise invalid_parameter_value;
  end if;

  select revision into current_revision
    from public.buzzy_data where user_id = owner_id for update;
  if current_revision is distinct from expected_revision then
    raise sqlstate '40001' using message = 'Workspace revision changed';
  end if;

  if current_revision is null then
    insert into public.buzzy_data (user_id, data) values (owner_id, backup_data)
      on conflict (user_id) do nothing returning revision into new_revision;
    if new_revision is null then
      raise sqlstate '40001' using message = 'Workspace revision changed';
    end if;
  else
    update public.buzzy_data set data = backup_data, revision = revision + 1
      where user_id = owner_id returning revision into new_revision;
  end if;

  delete from public.buzzy_product_photos as photo
    where photo.user_id = owner_id
      and photo.product_id in (select value ->> 'id' from jsonb_array_elements(backup_data -> 'products'))
      and not (backup_photos ? photo.product_id);
  insert into public.buzzy_product_photos (user_id, product_id, image)
    select owner_id, key, value from jsonb_each_text(backup_photos)
    on conflict (user_id, product_id) do update set image = excluded.image;

  return new_revision;
end;
$$;

revoke all on function public.buzzy_restore_backup(integer, jsonb, jsonb) from public, anon;
grant execute on function public.buzzy_restore_backup(integer, jsonb, jsonb) to authenticated;
