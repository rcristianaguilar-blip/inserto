create table if not exists public.insertos (
  id text primary key,
  codigo text not null unique,
  descripcion text not null,
  subfamilia text not null,
  stock_actual integer not null default 0 check (stock_actual >= 0),
  stock_minimo integer not null default 0 check (stock_minimo >= 0),
  unidad text not null default 'UND',
  estado text not null default 'Stock suficiente',
  fecha_creacion timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.movimientos (
  id text primary key,
  fecha_movimiento date not null,
  dia integer not null check (dia between 1 and 31),
  mes integer not null check (mes between 1 and 12),
  anio integer not null check (anio between 2000 and 2100),
  codigo_inserto text not null references public.insertos(codigo) on update cascade,
  descripcion text not null,
  subfamilia text not null,
  tipo_movimiento text not null check (tipo_movimiento in ('Entrada', 'Salida')),
  cantidad integer not null check (cantidad > 0),
  stock_anterior integer not null check (stock_anterior >= 0),
  stock_posterior integer not null check (stock_posterior >= 0),
  comentario text,
  usuario text not null default 'Operador',
  fecha_hora_registro timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_insertos_codigo on public.insertos(codigo);
create index if not exists idx_insertos_subfamilia on public.insertos(subfamilia);
create index if not exists idx_movimientos_codigo on public.movimientos(codigo_inserto);
create index if not exists idx_movimientos_fecha on public.movimientos(fecha_movimiento);
create index if not exists idx_movimientos_mes_anio on public.movimientos(mes, anio);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_insertos_updated_at on public.insertos;
create trigger trg_insertos_updated_at
before update on public.insertos
for each row
execute function public.set_updated_at();

alter table public.insertos enable row level security;
alter table public.movimientos enable row level security;

drop policy if exists "insertos lectura publica anon" on public.insertos;
create policy "insertos lectura publica anon"
on public.insertos for select
to anon
using (true);

drop policy if exists "insertos escritura publica anon" on public.insertos;
create policy "insertos escritura publica anon"
on public.insertos for insert
to anon
with check (true);

drop policy if exists "insertos actualizacion publica anon" on public.insertos;
create policy "insertos actualizacion publica anon"
on public.insertos for update
to anon
using (true)
with check (true);

drop policy if exists "movimientos lectura publica anon" on public.movimientos;
create policy "movimientos lectura publica anon"
on public.movimientos for select
to anon
using (true);

drop policy if exists "movimientos escritura publica anon" on public.movimientos;
create policy "movimientos escritura publica anon"
on public.movimientos for insert
to anon
with check (true);

drop policy if exists "movimientos actualizacion publica anon" on public.movimientos;
create policy "movimientos actualizacion publica anon"
on public.movimientos for update
to anon
using (true)
with check (true);
