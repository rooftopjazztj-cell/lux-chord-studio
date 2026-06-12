
-- Replace the overly-permissive UPDATE policy with a column-restricted one via trigger.
DROP POLICY IF EXISTS "Users update own credits" ON public.user_demo_credits;

CREATE POLICY "Users update own demos_used"
ON public.user_demo_credits
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- Trigger blocks changes to privileged columns unless performed by service_role.
CREATE OR REPLACE FUNCTION public.prevent_demo_credits_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NEW.is_premium IS DISTINCT FROM OLD.is_premium THEN
    RAISE EXCEPTION 'Not allowed to modify is_premium';
  END IF;

  IF NEW.demos_limit IS DISTINCT FROM OLD.demos_limit THEN
    RAISE EXCEPTION 'Not allowed to modify demos_limit';
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Not allowed to modify user_id';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_demo_credits_escalation ON public.user_demo_credits;
CREATE TRIGGER prevent_demo_credits_escalation
BEFORE UPDATE ON public.user_demo_credits
FOR EACH ROW
EXECUTE FUNCTION public.prevent_demo_credits_privilege_escalation();
