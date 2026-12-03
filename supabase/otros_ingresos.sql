-- Ejecutar después de cuotas.sql. No modifica vecinos ni pagos de cuotas.
begin;

create table if not exists cuotas_privado.otros_ingresos (
  id bigint generated always as identity primary key,
  tipo text not null,
  fecha date not null check (fecha between date '2000-01-01' and date '2100-12-31'),
  folio text,
  descripcion text not null check (length(btrim(descripcion)) between 1 and 500),
  monto bigint not null,
  creado_por uuid not null references auth.users(id),
  creado_en timestamptz not null default now()
);
alter table cuotas_privado.otros_ingresos add column if not exists revision integer not null default 1;
alter table cuotas_privado.otros_ingresos add column if not exists eliminado_en timestamptz;
alter table cuotas_privado.otros_ingresos
  drop constraint if exists otros_ingresos_tipo_check,
  drop constraint if exists otros_ingresos_check,
  drop constraint if exists otros_ingresos_monto_check,
  add constraint otros_ingresos_tipo_check
    check (tipo in ('certificado_residencia', 'fondo_concursable', 'interes_libreta_ahorro')),
  add constraint otros_ingresos_check
    check ((tipo = 'certificado_residencia' and folio is not null and length(btrim(folio)) between 1 and 30)
      or (tipo in ('fondo_concursable', 'interes_libreta_ahorro') and folio is null)),
  add constraint otros_ingresos_monto_check
    check (monto between 0 and 1000000000 and (monto > 0 or tipo = 'certificado_residencia'));
revoke all on table cuotas_privado.otros_ingresos from public, anon, authenticated;
revoke all on sequence cuotas_privado.otros_ingresos_id_seq from public, anon, authenticated;

create or replace function public.cuotas_registrar_otro_ingreso(
  p_tipo text, p_fecha date, p_folio text, p_descripcion text, p_monto bigint
) returns void language plpgsql security definer set search_path = '' as $$
declare v_folio text := nullif(btrim(p_folio), '');
begin
  perform cuotas_privado.verificar_acceso();
  if p_tipo is null or p_tipo not in ('certificado_residencia', 'fondo_concursable', 'interes_libreta_ahorro')
    or p_fecha is null or p_fecha not between date '2000-01-01' and date '2100-12-31'
    or p_descripcion is null or length(btrim(p_descripcion)) not between 1 and 500
    or p_monto is null or p_monto not between 0 and 1000000000
    or (p_monto = 0 and p_tipo <> 'certificado_residencia')
    or (p_tipo = 'certificado_residencia' and (v_folio is null or length(v_folio) > 30))
    or (p_tipo in ('fondo_concursable', 'interes_libreta_ahorro') and v_folio is not null) then
    raise exception 'Completa los datos del ingreso correctamente';
  end if;
  insert into cuotas_privado.otros_ingresos(tipo, fecha, folio, descripcion, monto, creado_por)
    values (p_tipo, p_fecha, v_folio, btrim(p_descripcion), p_monto, auth.uid());
end;
$$;

create or replace function public.cuotas_listar_otros_ingresos()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform cuotas_privado.verificar_acceso();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id, 'revision', revision, 'tipo', tipo, 'fecha', fecha, 'folio', folio,
      'descripcion', descripcion, 'monto', monto
    ) order by fecha desc, id desc)
    from cuotas_privado.otros_ingresos where eliminado_en is null
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.cuotas_registrar_otro_ingreso(text, date, text, text, bigint) from public, anon;
revoke all on function public.cuotas_listar_otros_ingresos() from public, anon;
grant execute on function public.cuotas_registrar_otro_ingreso(text, date, text, text, bigint) to authenticated;
grant execute on function public.cuotas_listar_otros_ingresos() to authenticated;
notify pgrst, 'reload schema';
commit;
