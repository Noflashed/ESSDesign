-- Drawing folders are direct children of the Site Registry project's linked folder.
begin;

create function public.delete_drawing_register_entry_with_folder()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  entry_id text;
  folder_name text := upper(btrim(regexp_replace(old.name, '[[:space:]]+', ' ', 'g')));
begin
  if old.parent_folder_id is null or folder_name = '' then
    return old;
  end if;

  if not exists (
    select 1 from public.ess_site_projects p
    where lower(btrim(p.design_folder_id)) = old.parent_folder_id::text
  ) then
    return old;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ess-site-registry-write', 0));

  for entry_id in
    select d.id
    from public.ess_drawing_register_entries d
    join public.ess_site_projects p on p.id = d.project_id
    where lower(btrim(p.design_folder_id)) = old.parent_folder_id::text
      and upper(btrim(regexp_replace(d.design, '[[:space:]]+', ' ', 'g'))) = folder_name
    order by d.id
  loop
    -- Use the register's normal delete operation to refresh drawing numbers and revisions.
    perform public.ess_apply_drawing_register_change(
      'delete_drawing_entry', jsonb_build_object('entryId', entry_id)
    );
  end loop;

  return old;
end;
$$;

create trigger trg_delete_drawing_register_entry_with_folder
after delete on public.folders
for each row execute function public.delete_drawing_register_entry_with_folder();

revoke all on function public.delete_drawing_register_entry_with_folder()
  from public, anon, authenticated;

commit;
