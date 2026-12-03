-- Ejecutar después de cuotas.sql. No modifica ingresos ni pagos de cuotas.
begin;

create table if not exists cuotas_privado.egresos (
  id bigint generated always as identity primary key,
  fecha date not null check (fecha between date '2000-01-01' and date '2100-12-31'),
  comprobante text not null check (length(btrim(comprobante)) between 1 and 30),
  descripcion text not null check (length(btrim(descripcion)) between 1 and 500),
  monto bigint not null check (monto between 1 and 1000000000),
  creado_por uuid not null references auth.users(id),
  creado_en timestamptz not null default now()
);
alter table cuotas_privado.egresos add column if not exists revision integer not null default 1;
alter table cuotas_privado.egresos add column if not exists eliminado_en timestamptz;
revoke all on table cuotas_privado.egresos from public, anon, authenticated;
revoke all on sequence cuotas_privado.egresos_id_seq from public, anon, authenticated;

create or replace function public.cuotas_registrar_egreso(
  p_fecha date, p_comprobante text, p_descripcion text, p_monto bigint
) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform cuotas_privado.verificar_acceso();
  if p_fecha is null or p_fecha not between date '2000-01-01' and date '2100-12-31'
    or p_comprobante is null or length(btrim(p_comprobante)) not between 1 and 30
    or p_descripcion is null or length(btrim(p_descripcion)) not between 1 and 500
    or p_monto is null or p_monto not between 1 and 1000000000 then
    raise exception 'Completa los datos del egreso correctamente';
  end if;
  insert into cuotas_privado.egresos(fecha, comprobante, descripcion, monto, creado_por)
    values (p_fecha, btrim(p_comprobante), btrim(p_descripcion), p_monto, auth.uid());
end;
$$;

create or replace function public.cuotas_listar_egresos()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform cuotas_privado.verificar_acceso();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id, 'revision', revision, 'fecha', fecha, 'comprobante', comprobante,
      'descripcion', descripcion, 'monto', monto
    ) order by fecha desc, id desc)
    from cuotas_privado.egresos where eliminado_en is null
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.cuotas_registrar_egreso(date, text, text, bigint) from public, anon;
revoke all on function public.cuotas_listar_egresos() from public, anon;
grant execute on function public.cuotas_registrar_egreso(date, text, text, bigint) to authenticated;
grant execute on function public.cuotas_listar_egresos() to authenticated;
notify pgrst, 'reload schema';
commit;
