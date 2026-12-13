-- Mise à jour du 13 décembre 2026 : codes d'invitation tirés avec un hasard cryptographique.
-- À coller une fois dans Supabase › SQL Editor › Run. Rien d'autre ne change.

create or replace function public.new_invite_code() returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
  r bytea;
  b int;
begin
  loop
    code := '';
    -- Hasard cryptographique : les octets d'un identifiant aléatoire (gen_random_uuid), sans les bits fixes
    -- de version (octets 6 et 8) ; un octet de 248 ou plus est écarté pour que les 31 lettres soient équiprobables.
    while length(code) < 8 loop
      r := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
      for i in 0..15 loop
        continue when i = 6 or i = 8;
        b := get_byte(r, i);
        if b < 248 and length(code) < 8 then
          code := code || substr(alphabet, 1 + b % 31, 1);
        end if;
      end loop;
    end loop;
    exit when not exists (select 1 from public.households h where h.invite_code = code);
  end loop;
  return code;
end;
$$;
