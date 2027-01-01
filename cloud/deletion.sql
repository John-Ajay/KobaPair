-- Run only after explicit approval on a test branch first. Requires schema.sql.
-- Keep raw DELETE on users and spaces unavailable to the application role.
BEGIN;
CREATE OR REPLACE FUNCTION public.koba_erase(p_session text,p_email text,p_space text,p_rev integer,p_proof text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE now_ms bigint := floor(extract(epoch from clock_timestamp())*1000);
BEGIN
  IF p_proof IS NULL OR left(p_proof,6)<>'erase:' THEN RETURN false; END IF;
  PERFORM 1 FROM public.users WHERE email=p_email FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.sessions WHERE id=p_session AND email=p_email AND expires>now_ms FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_space IS NULL THEN
    IF EXISTS(SELECT 1 FROM public.spaces WHERE owner=p_email) THEN RETURN false; END IF;
  ELSE
    PERFORM 1 FROM public.spaces s JOIN public.members m ON s.id=m.space
      WHERE s.id=p_space AND s.owner=p_email AND s.rev=p_rev AND m.email=p_email
      AND m.accepted=1 AND m.role='Owner' FOR UPDATE OF s;
    IF NOT FOUND THEN RETURN false; END IF;
  END IF;
  DELETE FROM public.oauth_state WHERE id=p_proof AND expires>floor(extract(epoch from clock_timestamp())*1000);
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_space IS NULL THEN
    UPDATE public.spaces SET rev=rev+1 WHERE id IN (SELECT space FROM public.members WHERE email=p_email);
    DELETE FROM public.members WHERE email=p_email;
    DELETE FROM public.codes WHERE email=p_email;
    DELETE FROM public.sessions WHERE email=p_email;
    DELETE FROM public.users WHERE email=p_email;
  ELSE
    DELETE FROM public.drafts WHERE space=p_space;
    DELETE FROM public.members WHERE space=p_space;
    DELETE FROM public.spaces WHERE id=p_space AND owner=p_email AND rev=p_rev;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deletion cancelled'; END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.koba_erase(text,text,text,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.koba_erase(text,text,text,integer,text) TO kobapair_app;
COMMIT;
