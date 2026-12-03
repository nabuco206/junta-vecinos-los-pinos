-- Solo para una base de prueba con cuotas.sql y otros_ingresos.sql instalados.
begin;
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-000000000001', 'tesorero@example.invalid'),
  ('00000000-0000-0000-0000-000000000002', 'otro@example.invalid');
insert into cuotas_privado.autorizados(usuario_id) values ('00000000-0000-0000-0000-000000000001');
set local role anon;
do $$
begin
  begin
    perform public.cuotas_listar_otros_ingresos();
    raise exception 'Se permitió leer sin sesión';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cuotas_registrar_otro_ingreso('fondo_concursable', '2026-01-01', null, 'Fondo', 1000);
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
    perform public.cuotas_listar_otros_ingresos();
    raise exception 'Se permitió leer sin autorización';
  exception when raise_exception then
    if sqlerrm <> 'Usuario no autorizado' then raise; end if;
  end;
  begin
    perform public.cuotas_registrar_otro_ingreso('fondo_concursable', '2026-01-01', null, 'Fondo', 1000);
    raise exception 'Se permitió registrar sin autorización';
  exception when raise_exception then
    if sqlerrm <> 'Usuario no autorizado' then raise; end if;
  end;
end;
$$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select public.cuotas_registrar_otro_ingreso('certificado_residencia', '2026-01-03', ' 001 ', ' Certificado ', 5000);
select public.cuotas_registrar_otro_ingreso('fondo_concursable', '2026-02-02', null, 'Proyecto', 100000);
select public.cuotas_registrar_otro_ingreso('interes_libreta_ahorro', '2026-03-01', null, 'Interés mensual', 1234);
select public.cuotas_registrar_otro_ingreso('certificado_residencia', '2026-04-01', '0005', 'Nulo', 0);
do $$
declare lista jsonb;
begin
  lista := public.cuotas_listar_otros_ingresos();
  if jsonb_array_length(lista) <> 4
    or lista->0->>'folio' <> '0005' or (lista->0->>'monto')::integer <> 0
    or lista->1->>'tipo' <> 'interes_libreta_ahorro'
    or (lista->1->>'monto')::integer <> 1234
    or lista->2->>'tipo' <> 'fondo_concursable'
    or lista->3->>'folio' <> '001'
    or lista->3->>'descripcion' <> 'Certificado'
    or (lista->2->>'monto')::integer <> 100000 then
    raise exception 'Listado incorrecto: %', lista;
  end if;
  begin
    perform public.cuotas_registrar_otro_ingreso('certificado_residencia', '2026-01-01', '', 'Sin folio', 1000);
    raise exception 'Se aceptó certificado sin folio';
  exception when raise_exception then
    if sqlerrm <> 'Completa los datos del ingreso correctamente' then raise; end if;
  end;
  begin
    perform public.cuotas_registrar_otro_ingreso('fondo_concursable', '2026-01-01', null, 'Fondo', 0);
    raise exception 'Se aceptó monto cero';
  exception when raise_exception then
    if sqlerrm <> 'Completa los datos del ingreso correctamente' then raise; end if;
  end;
  begin
    perform public.cuotas_registrar_otro_ingreso('interes_libreta_ahorro', '2026-01-01', null, 'Interés', 0);
    raise exception 'Se aceptó interés con monto cero';
  exception when raise_exception then
    if sqlerrm <> 'Completa los datos del ingreso correctamente' then raise; end if;
  end;
  begin
    perform public.cuotas_registrar_otro_ingreso('certificado_residencia', '2026-01-01', '', 'Nulo', 0);
    raise exception 'Se aceptó certificado nulo sin folio';
  exception when raise_exception then
    if sqlerrm <> 'Completa los datos del ingreso correctamente' then raise; end if;
  end;
  begin
    perform public.cuotas_registrar_otro_ingreso('fondo_concursable', '2026-01-01', '1', 'Fondo', 1000);
    raise exception 'Se aceptó folio para fondo';
  exception when raise_exception then
    if sqlerrm <> 'Completa los datos del ingreso correctamente' then raise; end if;
  end;
  begin
    perform public.cuotas_registrar_otro_ingreso('interes_libreta_ahorro', '2026-01-01', '1', 'Interés', 1000);
    raise exception 'Se aceptó folio para interés';
  exception when raise_exception then
    if sqlerrm <> 'Completa los datos del ingreso correctamente' then raise; end if;
  end;
end;
$$;
rollback;
