-- El celular de la alumna pasa a ser opcional: por ahora Yani no lo carga.
-- La columna queda NOT NULL con '' por defecto (así el front sigue tratándolo
-- como texto); sin número no se muestra el botón de WhatsApp.

alter table alumnas drop constraint if exists alumnas_telefono_check;
alter table alumnas alter column telefono set default '';
comment on column alumnas.telefono is 'Celular para el WhatsApp (opcional, puede quedar vacío). En Kids es el de la madre o el padre.';

-- Misma función que en producción, sin la validación de "Falta el celular".
CREATE OR REPLACE FUNCTION public.guardar_alumna(p_id uuid, p_nombre text, p_telefono text, p_notas text, p_modalidad text, p_monto_clase integer, p_suscripciones jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid := p_id;
  v_elem jsonb;
  v_turno turnos;
  v_dias text[];
  v_monto integer;
  v_turnos_elegidos uuid[] := '{}';
  v_mes date := mes_actual();
begin
  if coalesce(trim(p_nombre), '') = '' then
    raise exception 'JCY: Falta el nombre.';
  end if;
  if p_modalidad not in ('mensual', 'libre') then
    raise exception 'JCY: Elegí si paga cuota mensual o libre.';
  end if;
  if coalesce(p_monto_clase, 0) < 0 then
    raise exception 'JCY: El precio de la clase no puede ser negativo.';
  end if;
  if p_modalidad = 'mensual' and coalesce(jsonb_array_length(p_suscripciones), 0) = 0 then
    raise exception 'JCY: Elegí al menos un turno.';
  end if;

  if p_modalidad = 'mensual' then
    for v_elem in select * from jsonb_array_elements(p_suscripciones) loop
      select * into v_turno from turnos where id = (v_elem->>'turno_id')::uuid;
      if not found then
        raise exception 'JCY: Uno de los turnos ya no existe. Recargá la página.';
      end if;
      if v_turno.id = any(v_turnos_elegidos) then
        raise exception 'JCY: Elegiste % dos veces.', etiqueta_turno(v_turno);
      end if;
      v_turnos_elegidos := v_turnos_elegidos || v_turno.id;
      select coalesce(array_agg(d), '{}') into v_dias from jsonb_array_elements_text(v_elem->'dias') d;
      if cardinality(v_dias) = 0 then
        raise exception 'JCY: Elegí qué días viene a %.', etiqueta_turno(v_turno);
      end if;
      v_monto := (v_elem->>'monto')::integer;
      if v_monto is null or v_monto <= 0 then
        raise exception 'JCY: Poné cuánto paga por mes en %.', etiqueta_turno(v_turno);
      end if;
    end loop;
  end if;

  if v_id is null then
    insert into alumnas (nombre, telefono, notas, modalidad, monto_acordado)
    values (trim(p_nombre), coalesce(trim(p_telefono), ''), nullif(trim(p_notas), ''), p_modalidad, coalesce(p_monto_clase, 0))
    returning id into v_id;
  else
    update alumnas set
      nombre = trim(p_nombre),
      telefono = coalesce(trim(p_telefono), ''),
      notas = nullif(trim(p_notas), ''),
      modalidad = p_modalidad,
      monto_acordado = coalesce(p_monto_clase, 0),
      actualizada_en = now()
    where id = v_id;
    if not found then
      raise exception 'JCY: No encontramos a esa alumna. Recargá la página.';
    end if;
  end if;

  update suscripciones set activa = false
   where alumna_id = v_id and activa and not (turno_id = any(v_turnos_elegidos));

  if p_modalidad = 'mensual' then
    insert into suscripciones (alumna_id, turno_id, dias, monto, activa)
    select v_id, (e->>'turno_id')::uuid,
           array(select jsonb_array_elements_text(e->'dias')), (e->>'monto')::integer, true
      from jsonb_array_elements(p_suscripciones) e
    on conflict (alumna_id, turno_id) do update
      set dias = excluded.dias, monto = excluded.monto, activa = true;
  end if;

  delete from cuotas c using suscripciones s
   where s.id = c.suscripcion_id and s.alumna_id = v_id and not s.activa
     and c.periodo >= v_mes
     and not exists (select 1 from pagos p where p.cuota_id = c.id);
  update cuotas c set monto = s.monto
    from suscripciones s
   where s.id = c.suscripcion_id and s.alumna_id = v_id and s.activa
     and c.periodo >= v_mes and c.monto <> s.monto
     and not exists (select 1 from pagos p where p.cuota_id = c.id);
  perform generar_cuotas(m.periodo, v_id) from meses m where m.periodo >= v_mes;

  return v_id;
end $function$;
