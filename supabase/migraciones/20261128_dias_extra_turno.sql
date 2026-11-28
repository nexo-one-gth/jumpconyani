-- Cobros Yani: días extra fuera del turno.
--
-- Una alumna puede venir, además de los días de su turno, otros días al mismo
-- horario (por ejemplo, turno L-M-V 19:30 y también el martes a las 19:30).
-- Antes la base rechazaba cualquier día que no fuera del turno; ahora acepta
-- cualquier día de la semana y el cupo se controla en todos los días que
-- tengan alumnas (los del turno y los extra), con el mismo cupo del turno.
--
-- Al sacarle un día al turno, se bloquea solo si alguna alumna viene ese día
-- (antes se bloqueaba si alguna alumna tenía cualquier día fuera del turno).

create or replace function verificar_cupo_turno(p_turno_id uuid, p_bajando_cupo boolean default false)
returns void
language plpgsql set search_path to 'public' as $$
declare
  v_turno turnos;
  v_dia text;
  v_ocupados integer;
begin
  select * into v_turno from turnos where id = p_turno_id;
  -- Días del turno + días extra que tenga alguna alumna.
  for v_dia in
    select distinct d from (
      select unnest(v_turno.dias) d
      union
      select unnest(s.dias) from suscripciones s where s.turno_id = p_turno_id and s.activa
    ) dias
  loop
    select count(*) into v_ocupados
      from suscripciones s join alumnas a on a.id = s.alumna_id
     where s.turno_id = p_turno_id and s.activa and a.activa and a.modalidad = 'mensual'
       and v_dia = any(s.dias);
    if v_ocupados > v_turno.cupo then
      if p_bajando_cupo then
        raise exception 'JCY: % ya tiene % alumnas el %. Para bajar el cupo a % primero pasá a alguien a otro turno.',
          etiqueta_turno(v_turno), v_ocupados, replace(v_dia, 'miercoles', 'miércoles'), v_turno.cupo;
      end if;
      raise exception 'JCY: % ya tiene los % lugares ocupados el %. Elegí otro día u otro turno.',
        etiqueta_turno(v_turno), v_turno.cupo, replace(v_dia, 'miercoles', 'miércoles');
    end if;
  end loop;
end $$;

create or replace function trigger_suscripcion() returns trigger
language plpgsql set search_path to 'public' as $$
declare
  v_turno turnos;
begin
  if not new.activa then
    return new;
  end if;
  select * into v_turno from turnos where id = new.turno_id;
  -- Se aceptan días fuera del turno (días extra); solo se valida que sean días de la semana.
  if not (new.dias <@ array['lunes','martes','miercoles','jueves','viernes','sabado','domingo']) then
    raise exception 'JCY: Hay un día que no se reconoce. Recargá la página.';
  end if;
  if not v_turno.activo and (tg_op = 'INSERT' or not old.activa or old.turno_id <> new.turno_id) then
    raise exception 'JCY: % está desactivado. Elegí otro turno.', etiqueta_turno(v_turno);
  end if;
  perform verificar_cupo_turno(new.turno_id);
  return new;
end $$;

create or replace function trigger_turno() returns trigger
language plpgsql set search_path to 'public' as $$
declare
  v_cantidad integer;
  v_sacados text[];
begin
  if old.activo and not new.activo then
    select count(*) into v_cantidad
      from suscripciones s join alumnas a on a.id = s.alumna_id
     where s.turno_id = new.id and s.activa and a.activa;
    if v_cantidad > 0 then
      raise exception 'JCY: Todavía hay % alumna(s) en este turno. Pasalas a otro turno o dalas de baja antes de desactivarlo.', v_cantidad;
    end if;
  end if;
  if new.dias is distinct from old.dias then
    v_sacados := array(select unnest(old.dias) except select unnest(new.dias));
    if cardinality(v_sacados) > 0 and exists (
      select 1 from suscripciones s where s.turno_id = new.id and s.activa and s.dias && v_sacados
    ) then
      raise exception 'JCY: Hay alumnas que vienen un día que le estás sacando al turno. Cambiales los días primero.';
    end if;
  end if;
  if new.cupo < old.cupo then
    perform verificar_cupo_turno(new.id, true);
  end if;
  return new;
end $$;
