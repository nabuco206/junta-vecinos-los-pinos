-- Ejecutar solo en una base de prueba después de cuotas.sql y egresos.sql.
begin;
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-000000000001', 'tesorero@example.invalid'),
  ('00000000-0000-0000-0000-000000000002', 'otro@example.invalid');
insert into cuotas_privado.autorizados(usuario_id) values ('00000000-0000-0000-0000-000000000001');
set local role anon;
do $$
begin
  begin
    perform public.cuotas_listar_egresos();
    raise exception 'Se permitió leer sin sesión';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cuotas_registrar_egreso('2026-01-01', '001', 'Material', 1000);
    raise exception 'Se permitió registrar sin sesión';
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
    perform public.cuotas_listar_egresos();
    raise exception 'Se permitió leer sin autorización';
  exception when raise_exception then
    if sqlerrm <> 'Usuario no autorizado' then raise; end if;
  end;
  begin
    perform public.cuotas_registrar_egreso('2026-01-01', '001', 'Material', 1000);
    raise exception 'Se permitió registrar sin autorización';
  exception when raise_exception then
    if sqlerrm <> 'Usuario no autorizado' then raise; end if;
  end;
end;
$$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select public.cuotas_registrar_egreso('2026-01-03', ' 001 ', ' Material ', 5000);
select public.cuotas_registrar_egreso('2026-02-02', 'AB-2', 'Servicio', 10000);
do $$
declare lista jsonb;
begin
  lista := public.cuotas_listar_egresos();
  if jsonb_array_length(lista) <> 2
    or lista->0->>'comprobante' <> 'AB-2'
    or lista->1->>'comprobante' <> '001'
    or lista->1->>'descripcion' <> 'Material'
    or (lista->0->>'monto')::integer <> 10000 then
    raise exception 'Listado incorrecto: %', lista;
  end if;
  begin
    perform public.cuotas_registrar_egreso('2026-01-01', ' ', 'Material', 1000);
    raise exception 'Se aceptó un comprobante vacío';
  exception when raise_exception then
    if sqlerrm <> 'Completa los datos del egreso correctamente' then raise; end if;
  end;
  begin
    perform public.cuotas_registrar_egreso('2026-01-01', '1', 'Material', 0);
    raise exception 'Se aceptó monto cero';
  exception when raise_exception then
    if sqlerrm <> 'Completa los datos del egreso correctamente' then raise; end if;
  end;
end;
$$;
rollback;
