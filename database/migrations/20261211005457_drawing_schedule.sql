create table public.ess_drawing_schedule (
  id uuid primary key,
  project_id text not null,
  client text not null,
  job_site text not null,
  design text not null check (char_length(btrim(design)) between 1 and 500),
  date_required date not null,
  status text not null check (status in ('Planned', 'In progress', 'In review', 'Completed')),
  revision text not null check (char_length(btrim(revision)) between 1 and 32)
);

alter table public.ess_drawing_schedule enable row level security;
revoke all on public.ess_drawing_schedule from public, anon, authenticated;
grant select, insert, update on public.ess_drawing_schedule to service_role;

create function public.ess_drawing_schedule_change(p_entry jsonb, p_ids uuid[], p_status text)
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
    (id, project_id, client, job_site, design, date_required, status, revision)
  select (p_entry->>'id')::uuid, project.id, builder.name, project.name,
    p_entry->>'design', (p_entry->>'dateRequired')::date, p_entry->>'status', p_entry->>'revision'
  from public.ess_site_projects project
  join public.ess_site_builders builder on builder.id = project.builder_id
  where project.id = p_entry->>'projectId' and (not project.archived or exists (
    select 1 from public.ess_drawing_schedule existing
    where existing.id = (p_entry->>'id')::uuid and existing.project_id = project.id
  ))
  on conflict (id) do update set
    project_id = excluded.project_id, client = excluded.client, job_site = excluded.job_site,
    design = excluded.design, date_required = excluded.date_required,
    status = excluded.status, revision = excluded.revision
  returning schedule.*;
end;
$$;

revoke all on function public.ess_drawing_schedule_change(jsonb, uuid[], text) from public, anon, authenticated;
grant execute on function public.ess_drawing_schedule_change(jsonb, uuid[], text) to service_role;

create function public.ess_get_drawing_schedule()
returns setof public.ess_drawing_schedule
language sql stable security invoker set search_path = ''
as $$
  select * from public.ess_drawing_schedule order by date_required, id;
$$;

revoke all on function public.ess_get_drawing_schedule() from public, anon, authenticated;
grant execute on function public.ess_get_drawing_schedule() to service_role;
