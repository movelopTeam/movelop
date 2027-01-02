-- 노트북과 폰이 주고받는 작업. data는 암호문이고 열쇠는 사용자 기기에만 있다
create sequence public.backup_version;

create table public.backups (
  user_id bigint not null,                 -- GitHub 사용자 번호
  repo_id bigint not null,                 -- GitHub 레포 번호
  kind text not null check (kind in ('code', 'env')),
  version bigint not null,                 -- 저장할 때마다 바뀌고 다시 쓰이지 않는다
  key_id text not null,                    -- 어느 열쇠로 잠갔는지 알아보는 값. 열쇠는 아니다
  device text not null check (device in ('laptop', 'phone')),
  data bytea not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, repo_id, kind)
);

-- 앱과 확장은 backup 함수를 거쳐서만 읽고 쓴다
alter table public.backups enable row level security;
revoke all on public.backups from public, anon, authenticated;
revoke all on sequence public.backup_version from public, anon, authenticated;
grant select, insert, update, delete on public.backups to service_role;
grant usage on sequence public.backup_version to service_role;

create function public.list_backups(p_user bigint, p_repo bigint) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'kind', kind, 'version', version, 'key', key_id, 'device', device, 'updatedAt', updated_at
      ) order by kind
    ),
    '[]'::jsonb
  )
  from public.backups where user_id = p_user and repo_id = p_repo;
$$;

create function public.load_backup(p_user bigint, p_repo bigint, p_kind text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'kind', kind, 'version', version, 'key', key_id, 'device', device, 'updatedAt', updated_at,
    'data', replace(encode(data, 'base64'), E'\n', '')
  )
  from public.backups where user_id = p_user and repo_id = p_repo and kind = p_kind;
$$;

-- p_base는 마지막으로 본 버전(없으면 0). 그 사이 다른 기기가 저장했으면 덮어쓰지 않는다
create function public.save_backup(
  p_user bigint, p_repo bigint, p_kind text, p_base bigint, p_key text, p_device text, p_data text,
  p_new_key boolean, p_limit bigint
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_bytes bytea := decode(p_data, 'base64');
  v_now bigint;
  v_used bigint;
begin
  perform pg_advisory_xact_lock(p_user);

  if exists (select 1 from public.backups where user_id = p_user and key_id <> p_key) then
    if not p_new_key then
      return jsonb_build_object('error', 'key');
    end if;
    -- 새 열쇠로 바꾸면 예전 것은 어느 기기도 계속 쓸 수 없다
    delete from public.backups where user_id = p_user and key_id <> p_key;
  end if;

  select version into v_now from public.backups
    where user_id = p_user and repo_id = p_repo and kind = p_kind;
  if coalesce(v_now, 0) <> p_base and not (p_new_key and v_now is null) then
    return jsonb_build_object('error', 'conflict', 'version', coalesce(v_now, 0));
  end if;

  select coalesce(sum(length(data)), 0) into v_used from public.backups
    where user_id = p_user and not (repo_id = p_repo and kind = p_kind);
  if v_used + length(v_bytes) > p_limit then
    return jsonb_build_object('error', 'full');
  end if;

  insert into public.backups as b (user_id, repo_id, kind, version, key_id, device, data)
    values (p_user, p_repo, p_kind, nextval('public.backup_version'), p_key, p_device, v_bytes)
    on conflict (user_id, repo_id, kind) do update
      set version = excluded.version, key_id = excluded.key_id, device = excluded.device,
          data = excluded.data, updated_at = now()
    returning b.version into v_now;
  return jsonb_build_object('version', v_now);
end;
$$;

create function public.delete_backup(p_user bigint, p_repo bigint, p_kind text, p_base bigint)
returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_now bigint;
begin
  perform pg_advisory_xact_lock(p_user);
  select version into v_now from public.backups
    where user_id = p_user and repo_id = p_repo and kind = p_kind;
  if v_now is not null and v_now <> p_base then
    return jsonb_build_object('error', 'conflict', 'version', v_now);
  end if;
  delete from public.backups where user_id = p_user and repo_id = p_repo and kind = p_kind;
  return jsonb_build_object('version', 0);
end;
$$;

revoke execute on function
  public.list_backups(bigint, bigint),
  public.load_backup(bigint, bigint, text),
  public.save_backup(bigint, bigint, text, bigint, text, text, text, boolean, bigint),
  public.delete_backup(bigint, bigint, text, bigint)
from public, anon, authenticated;
grant execute on function
  public.list_backups(bigint, bigint),
  public.load_backup(bigint, bigint, text),
  public.save_backup(bigint, bigint, text, bigint, text, text, text, boolean, bigint),
  public.delete_backup(bigint, bigint, text, bigint)
to service_role;
