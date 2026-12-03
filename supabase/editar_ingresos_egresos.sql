-- Ejecutar después de otros_ingresos.sql y egresos.sql. Conserva los registros existentes.
begin;

alter table cuotas_privado.otros_ingresos add column if not exists revision integer not null default 1;
alter table cuotas_privado.otros_ingresos add column if not exists eliminado_en timestamptz;
alter table cuotas_privado.egresos add column if not exists revision integer not null default 1;
alter table cuotas_privado.egresos add column if not exists eliminado_en timestamptz;

create table if not exists cuotas_privado.cambios_movimientos (
  id bigint generated always as identity primary key,
  clase text not null check (clase in ('ingreso', 'egreso')),
  movimiento_id bigint not null,
  accion text not null check (accion in ('modificar', 'eliminar')),
  usuario_id uuid not null references auth.users(id),
  fecha timestamptz not null default now(),
  antes jsonb not null,
  despues jsonb
);
revoke all on table cuotas_privado.cambios_movimientos from public, anon, authenticated;
revoke all on sequence cuotas_privado.cambios_movimientos_id_seq from public, anon, authenticated;

create or replace function public.cuotas_listar_otros_ingresos()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform cuotas_privado.verificar_acceso();
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', id, 'revision', revision, 'tipo', tipo, 'fecha', fecha, 'folio', folio,
    'descripcion', descripcion, 'monto', monto
  ) order by fecha desc, id desc) from cuotas_privado.otros_ingresos
    where eliminado_en is null), '[]'::jsonb);
end;
$$;

create or replace function public.cuotas_listar_egresos()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform cuotas_privado.verificar_acceso();
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', id, 'revision', revision, 'fecha', fecha, 'comprobante', comprobante,
    'descripcion', descripcion, 'monto', monto
  ) order by fecha desc, id desc) from cuotas_privado.egresos
    where eliminado_en is null), '[]'::jsonb);
end;
$$;

create or replace function public.cuotas_modificar_otro_ingreso(
  p_id bigint, p_revision integer, p_tipo text, p_fecha date, p_folio text, p_descripcion text, p_monto bigint
) returns void language plpgsql security definer set search_path = '' as $$
declare anterior cuotas_privado.otros_ingresos%rowtype; actual cuotas_privado.otros_ingresos%rowtype;
  v_folio text := nullif(btrim(p_folio), '');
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
  select * into anterior from cuotas_privado.otros_ingresos where id = p_id for update;
  if not found or anterior.eliminado_en is not null or p_revision is distinct from anterior.revision then
    raise exception 'El ingreso cambió o fue eliminado. Vuelve a cargarlo';
  end if;
  update cuotas_privado.otros_ingresos set tipo = p_tipo, fecha = p_fecha, folio = v_folio,
    descripcion = btrim(p_descripcion), monto = p_monto, revision = revision + 1
    where id = p_id returning * into actual;
  insert into cuotas_privado.cambios_movimientos(clase, movimiento_id, accion, usuario_id, antes, despues)
    values ('ingreso', p_id, 'modificar', auth.uid(), to_jsonb(anterior), to_jsonb(actual));
end;
$$;

create or replace function public.cuotas_modificar_egreso(
  p_id bigint, p_revision integer, p_fecha date, p_comprobante text, p_descripcion text, p_monto bigint
) returns void language plpgsql security definer set search_path = '' as $$
declare anterior cuotas_privado.egresos%rowtype; actual cuotas_privado.egresos%rowtype;
begin
  perform cuotas_privado.verificar_acceso();
  if p_fecha is null or p_fecha not between date '2000-01-01' and date '2100-12-31'
    or p_comprobante is null or length(btrim(p_comprobante)) not between 1 and 30
    or p_descripcion is null or length(btrim(p_descripcion)) not between 1 and 500
    or p_monto is null or p_monto not between 1 and 1000000000 then
    raise exception 'Completa los datos del egreso correctamente';
  end if;
  select * into anterior from cuotas_privado.egresos where id = p_id for update;
  if not found or anterior.eliminado_en is not null or p_revision is distinct from anterior.revision then
    raise exception 'El egreso cambió o fue eliminado. Vuelve a cargarlo';
  end if;
  update cuotas_privado.egresos set fecha = p_fecha, comprobante = btrim(p_comprobante),
    descripcion = btrim(p_descripcion), monto = p_monto, revision = revision + 1
    where id = p_id returning * into actual;
  insert into cuotas_privado.cambios_movimientos(clase, movimiento_id, accion, usuario_id, antes, despues)
    values ('egreso', p_id, 'modificar', auth.uid(), to_jsonb(anterior), to_jsonb(actual));
end;
$$;

create or replace function public.cuotas_eliminar_otro_ingreso(p_id bigint, p_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare anterior cuotas_privado.otros_ingresos%rowtype; actual cuotas_privado.otros_ingresos%rowtype;
begin
  perform cuotas_privado.verificar_acceso();
  select * into anterior from cuotas_privado.otros_ingresos where id = p_id for update;
  if not found or anterior.eliminado_en is not null or p_revision is distinct from anterior.revision then
    raise exception 'El ingreso cambió o fue eliminado. Vuelve a cargarlo';
  end if;
  update cuotas_privado.otros_ingresos set eliminado_en = now(), revision = revision + 1
    where id = p_id returning * into actual;
  insert into cuotas_privado.cambios_movimientos(clase, movimiento_id, accion, usuario_id, antes, despues)
    values ('ingreso', p_id, 'eliminar', auth.uid(), to_jsonb(anterior), to_jsonb(actual));
end;
$$;

create or replace function public.cuotas_eliminar_egreso(p_id bigint, p_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare anterior cuotas_privado.egresos%rowtype; actual cuotas_privado.egresos%rowtype;
begin
  perform cuotas_privado.verificar_acceso();
  select * into anterior from cuotas_privado.egresos where id = p_id for update;
  if not found or anterior.eliminado_en is not null or p_revision is distinct from anterior.revision then
    raise exception 'El egreso cambió o fue eliminado. Vuelve a cargarlo';
  end if;
  update cuotas_privado.egresos set eliminado_en = now(), revision = revision + 1
    where id = p_id returning * into actual;
  insert into cuotas_privado.cambios_movimientos(clase, movimiento_id, accion, usuario_id, antes, despues)
    values ('egreso', p_id, 'eliminar', auth.uid(), to_jsonb(anterior), to_jsonb(actual));
end;
$$;

revoke all on function public.cuotas_modificar_otro_ingreso(bigint, integer, text, date, text, text, bigint) from public, anon;
revoke all on function public.cuotas_modificar_egreso(bigint, integer, date, text, text, bigint) from public, anon;
revoke all on function public.cuotas_eliminar_otro_ingreso(bigint, integer) from public, anon;
revoke all on function public.cuotas_eliminar_egreso(bigint, integer) from public, anon;
grant execute on function public.cuotas_modificar_otro_ingreso(bigint, integer, text, date, text, text, bigint) to authenticated;
grant execute on function public.cuotas_modificar_egreso(bigint, integer, date, text, text, bigint) to authenticated;
grant execute on function public.cuotas_eliminar_otro_ingreso(bigint, integer) to authenticated;
grant execute on function public.cuotas_eliminar_egreso(bigint, integer) to authenticated;
notify pgrst, 'reload schema';
commit;
