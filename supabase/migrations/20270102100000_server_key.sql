-- 열쇠를 사용자 기기 대신 backup 함수가 맡는다(함수의 비밀값 BACKUP_KEY). 표에는 그대로 암호문만 있다
drop function public.save_backup(bigint, bigint, text, bigint, text, text, text, boolean, bigint);
alter table public.backups drop column key_id;

create or replace function public.list_backups(p_user bigint, p_repo bigint) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object('kind', kind, 'version', version, 'device', device, 'updatedAt', updated_at)
      order by kind
    ),
    '[]'::jsonb
  )
  from public.backups where user_id = p_user and repo_id = p_repo;
$$;

create or replace function public.load_backup(p_user bigint, p_repo bigint, p_kind text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'kind', kind, 'version', version, 'device', device, 'updatedAt', updated_at,
    'data', replace(encode(data, 'base64'), E'\n', '')
  )
  from public.backups where user_id = p_user and repo_id = p_repo and kind = p_kind;
$$;

-- p_base는 마지막으로 본 버전(없으면 0). 그 사이 다른 기기가 저장했으면 덮어쓰지 않는다
create function public.save_backup(
  p_user bigint, p_repo bigint, p_kind text, p_base bigint, p_device text, p_data text, p_limit bigint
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

  insert into public.backups as b (user_id, repo_id, kind, version, device, data)
    values (p_user, p_repo, p_kind, nextval('public.backup_version'), p_device, v_bytes)
    on conflict (user_id, repo_id, kind) do update
      set version = excluded.version, device = excluded.device, data = excluded.data, updated_at = now()
    returning b.version into v_now;
  return jsonb_build_object('version', v_now);
end;
$$;

revoke execute on function
  public.save_backup(bigint, bigint, text, bigint, text, text, bigint)
from public, anon, authenticated;
grant execute on function
  public.save_backup(bigint, bigint, text, bigint, text, text, bigint)
to service_role;
