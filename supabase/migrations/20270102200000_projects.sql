-- GitHub 레포가 없는 프로젝트도 저장한다. 폰 목록에 보여줄 이름은 함수가 암호화해서 넣는다
alter table public.backups add column name text;

drop function public.save_backup(bigint, bigint, text, bigint, text, text, bigint);

-- p_base는 마지막으로 본 버전(없으면 0). 그 사이 다른 기기가 저장했으면 덮어쓰지 않는다
create function public.save_backup(
  p_user bigint, p_repo bigint, p_kind text, p_base bigint, p_device text, p_data text, p_limit bigint,
  p_name text default null
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_bytes bytea := decode(p_data, 'base64');
  v_now bigint;
  v_used bigint;
begin
  perform pg_advisory_xact_lock(p_user);

  select version into v_now from public.backups
    where user_id = p_user and repo_id = p_repo and kind = p_kind;
  if coalesce(v_now, 0) <> p_base then
    return jsonb_build_object('error', 'conflict', 'version', coalesce(v_now, 0));
  end if;

  select coalesce(sum(length(data)), 0) into v_used from public.backups
    where user_id = p_user and not (repo_id = p_repo and kind = p_kind);
  if v_used + length(v_bytes) > p_limit then
    return jsonb_build_object('error', 'full');
  end if;

  insert into public.backups as b (user_id, repo_id, kind, version, device, data, name)
    values (p_user, p_repo, p_kind, nextval('public.backup_version'), p_device, v_bytes, p_name)
    on conflict (user_id, repo_id, kind) do update
      set version = excluded.version, device = excluded.device, data = excluded.data, updated_at = now(),
          name = coalesce(excluded.name, b.name)
    returning b.version into v_now;
  return jsonb_build_object('version', v_now);
end;
$$;

-- 저장해 둔 프로젝트 모두. GitHub 레포가 있으면 name이 없다
create function public.list_projects(p_user bigint) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(p order by p.updated desc), '[]'::jsonb) from (
    select repo_id as repo, max(updated_at) as updated,
      (array_agg(name order by updated_at desc) filter (where name is not null))[1] as name
    from public.backups where user_id = p_user group by repo_id
  ) p;
$$;

revoke execute on function
  public.save_backup(bigint, bigint, text, bigint, text, text, bigint, text),
  public.list_projects(bigint)
from public, anon, authenticated;
grant execute on function
  public.save_backup(bigint, bigint, text, bigint, text, text, bigint, text),
  public.list_projects(bigint)
to service_role;
