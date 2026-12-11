alter table public.ess_drawing_schedule add column revision_source_id text;

create function public.ess_drawing_schedule_change_with_revision(p_entry jsonb, p_ids uuid[], p_status text)
returns setof public.ess_drawing_schedule
language plpgsql security invoker set search_path = ''
as $$
begin
  if p_entry is null then
    return query update public.ess_drawing_schedule
      set status = p_status where id = any(p_ids) returning *;
    return;
  end if;

  return query insert into public.ess_drawing_schedule as schedule
    (id, project_id, client, job_site, design, date_required, status, revision, revision_source_id)
  select (p_entry->>'id')::uuid, project.id, builder.name, project.name,
    p_entry->>'design', (p_entry->>'dateRequired')::date, p_entry->>'status', p_entry->>'revision', nullif(p_entry->>'revisionSourceId', '')
  from public.ess_site_projects project
  join public.ess_site_builders builder on builder.id = project.builder_id
  where project.id = p_entry->>'projectId' and (not project.archived or exists (
    select 1 from public.ess_drawing_schedule existing
    where existing.id = (p_entry->>'id')::uuid and existing.project_id = project.id
  ))
  and (
    nullif(p_entry->>'revisionSourceId', '') is null
    or exists (
      select 1 from public.ess_drawing_register_entries source
      where source.id = p_entry->>'revisionSourceId' and source.project_id = project.id
    )
    or exists (
      select 1 from public.ess_drawing_schedule existing
      where existing.id = (p_entry->>'id')::uuid and existing.project_id = project.id
        and existing.revision_source_id = p_entry->>'revisionSourceId'
    )
  )
  on conflict (id) do update set
    project_id = excluded.project_id, client = excluded.client, job_site = excluded.job_site,
    design = excluded.design, date_required = excluded.date_required,
    status = excluded.status, revision = excluded.revision, revision_source_id = excluded.revision_source_id
  returning schedule.*;
end;
$$;

revoke all on function public.ess_drawing_schedule_change_with_revision(jsonb, uuid[], text) from public, anon, authenticated;
grant execute on function public.ess_drawing_schedule_change_with_revision(jsonb, uuid[], text) to service_role;

grant delete on public.ess_drawing_schedule to service_role;

create function public.ess_delete_scheduled_drawing(p_id uuid)
returns setof public.ess_drawing_schedule
language sql security invoker set search_path = ''
as $$
  delete from public.ess_drawing_schedule where id = p_id returning *;
$$;

revoke all on function public.ess_delete_scheduled_drawing(uuid) from public, anon, authenticated;
grant execute on function public.ess_delete_scheduled_drawing(uuid) to service_role;
