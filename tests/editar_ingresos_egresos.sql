-- Solo para una base de prueba con las migraciones instaladas.
begin;
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-000000000001', 'tesorero@example.invalid'),
  ('00000000-0000-0000-0000-000000000002', 'otro@example.invalid');
insert into cuotas_privado.autorizados(usuario_id) values ('00000000-0000-0000-0000-000000000001');
insert into cuotas_privado.otros_ingresos(id, tipo, fecha, folio, descripcion, monto, creado_por) overriding system value
  values (1, 'certificado_residencia', '2026-01-01', '001', 'Ingreso', 1000, '00000000-0000-0000-0000-000000000001');
insert into cuotas_privado.egresos(id, fecha, comprobante, descripcion, monto, creado_por) overriding system value
  values (1, '2026-01-01', '002', 'Egreso', 2000, '00000000-0000-0000-0000-000000000001');
set local role anon;
do $$
begin
  begin
    perform public.cuotas_eliminar_egreso(1, 1);
    raise exception 'Se permitió eliminar sin sesión';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cuotas_modificar_otro_ingreso(1, 1, 'fondo_concursable', '2026-01-01', null, 'Ingreso', 1000);
    raise exception 'Se permitió modificar sin sesión';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
do $$
begin
  begin
    perform public.cuotas_eliminar_otro_ingreso(1, 1);
    raise exception 'Se permitió eliminar sin autorización';
  exception when raise_exception then
    if sqlerrm <> 'Usuario no autorizado' then raise; end if;
  end;
  begin
    perform public.cuotas_modificar_egreso(1, 1, '2026-01-01', '002', 'Egreso', 2000);
    raise exception 'Se permitió modificar sin autorización';
  exception when raise_exception then
    if sqlerrm <> 'Usuario no autorizado' then raise; end if;
  end;
end;
$$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select public.cuotas_modificar_otro_ingreso(1, 1, 'fondo_concursable', '2026-02-01', null, 'Fondo', 3000);
select public.cuotas_modificar_egreso(1, 1, '2026-02-01', ' 003 ', ' Servicio ', 4000);
do $$
begin
  if public.cuotas_listar_otros_ingresos()->0->>'tipo' <> 'fondo_concursable'
    or public.cuotas_listar_egresos()->0->>'comprobante' <> '003' then
    raise exception 'Los cambios no aparecen en los listados';
  end if;
  begin
    perform public.cuotas_eliminar_egreso(1, 1);
    raise exception 'Se aceptó una versión obsoleta';
  exception when raise_exception then
    if sqlerrm not like 'El egreso cambió%' then raise; end if;
  end;
  begin
    perform public.cuotas_modificar_otro_ingreso(1, 2, 'certificado_residencia', '2026-02-01', null, 'Fondo', 3000);
    raise exception 'Se aceptó un certificado sin folio';
  exception when raise_exception then
    if sqlerrm <> 'Completa los datos del ingreso correctamente' then raise; end if;
  end;
end;
$$;
select public.cuotas_modificar_otro_ingreso(1, 2, 'certificado_residencia', '2026-02-01', '001', 'Nulo', 0);
do $$
begin
  if (public.cuotas_listar_otros_ingresos()->0->>'monto')::integer <> 0 then
    raise exception 'No se guardó el certificado nulo';
  end if;
  begin
    perform public.cuotas_modificar_otro_ingreso(1, 3, 'fondo_concursable', '2026-02-01', null, 'Fondo', 0);
    raise exception 'Se aceptó un fondo con monto cero';
  exception when raise_exception then
    if sqlerrm <> 'Completa los datos del ingreso correctamente' then raise; end if;
  end;
end;
$$;
select public.cuotas_modificar_otro_ingreso(1, 3, 'certificado_residencia', '2026-02-01', '001', 'Corregido', 2000);
do $$
begin
  if (public.cuotas_listar_otros_ingresos()->0->>'monto')::integer <> 2000 then
    raise exception 'No se restauró el monto del certificado';
  end if;
end;
$$;
select public.cuotas_eliminar_otro_ingreso(1, 4);
select public.cuotas_eliminar_egreso(1, 2);
do $$
begin
  if jsonb_array_length(public.cuotas_listar_otros_ingresos()) <> 0
    or jsonb_array_length(public.cuotas_listar_egresos()) <> 0 then
    raise exception 'Registros eliminados siguen en el listado';
  end if;
  begin
    perform public.cuotas_eliminar_otro_ingreso(1, 2);
    raise exception 'Se permitió eliminar dos veces';
  exception when raise_exception then
    if sqlerrm not like 'El ingreso cambió%' then raise; end if;
  end;
end;
$$;
reset role;
do $$
begin
  if (select count(*) from cuotas_privado.cambios_movimientos) <> 6
    or not exists (select 1 from cuotas_privado.cambios_movimientos where clase = 'ingreso'
      and accion = 'modificar' and antes->>'monto' = '1000' and despues->>'monto' = '3000')
    or not exists (select 1 from cuotas_privado.cambios_movimientos where clase = 'ingreso'
      and accion = 'modificar' and antes->>'monto' = '0' and despues->>'monto' = '2000')
    or not exists (select 1 from cuotas_privado.egresos where id = 1 and eliminado_en is not null) then
    raise exception 'No se conservó la auditoría';
  end if;
end;
$$;
rollback;
