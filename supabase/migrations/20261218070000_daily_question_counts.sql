-- 하루 질문 수를 세는 표와 기능입니다. (PLAN 작업 7, PRD 6·7번: 하루 100건 상한)
-- 날짜와 숫자만 저장하고, 질문 글은 저장하지 않습니다.

create table if not exists public.daily_question_counts (
  day date primary key,          -- 한국 날짜 (예: 2026-12-18)
  count integer not null default 0
);

-- 외부(브라우저 등)에서는 이 표를 읽거나 쓸 수 없게 막습니다. 서버의 비밀 키로만 접근합니다.
alter table public.daily_question_counts enable row level security;

-- 오늘 숫자를 1 올리고 올린 뒤의 값을 돌려줍니다. (동시에 여러 질문이 와도 정확히 셈)
-- 7일보다 오래된 날짜의 숫자는 함께 지웁니다.
create or replace function public.increment_question_count(p_day date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  new_count integer;
begin
  insert into public.daily_question_counts (day, count)
  values (p_day, 1)
  on conflict (day) do update set count = public.daily_question_counts.count + 1
  returning count into new_count;

  delete from public.daily_question_counts where day < p_day - 7;

  return new_count;
end;
$$;

-- 이 기능은 서버의 비밀 키(service_role)로만 부를 수 있습니다.
revoke execute on function public.increment_question_count(date) from public, anon, authenticated;
grant execute on function public.increment_question_count(date) to service_role;
