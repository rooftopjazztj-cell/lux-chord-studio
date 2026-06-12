import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";

export type DemoCredits = {
  demos_used: number;
  demos_limit: number;
  is_premium: boolean;
};

/**
 * Tracks free-demo usage per user. Returns the remaining count plus a
 * `consume()` helper that increments `demos_used` in the database.
 * Until payments are wired, `is_premium` is the flag that unlocks
 * unlimited usage.
 */
export function useDemoCredits() {
  const { user } = useAuth();
  const [credits, setCredits] = useState<DemoCredits | null>(null);
  const [loading, setLoading] = useState(false);

  // Developer/admin accounts — bypass demo limits and unlock premium during
  // development. Real users continue through the normal demo/premium flow.
  const ADMIN_EMAILS = ["rooftopjazztj@gmail.com"];
  const isAdmin = !!user?.email && ADMIN_EMAILS.includes(user.email.toLowerCase());

  const refresh = useCallback(async () => {
    if (!user) {
      setCredits(null);
      return;
    }
    if (isAdmin) {
      setCredits({ demos_used: 0, demos_limit: 9999, is_premium: true });
      return;
    }
    setLoading(true);
    const { data } = await supabase
      .from("user_demo_credits")
      .select("demos_used, demos_limit, is_premium")
      .eq("user_id", user.id)
      .maybeSingle();
    setCredits(data ?? { demos_used: 0, demos_limit: 1, is_premium: false });
    setLoading(false);
  }, [user, isAdmin]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const remaining = credits
    ? credits.is_premium
      ? Infinity
      : Math.max(0, credits.demos_limit - credits.demos_used)
    : 0;

  const canUse = !user ? false : credits?.is_premium || remaining > 0;

  const consume = useCallback(async (): Promise<boolean> => {
    if (!user || !credits) return false;
    if (isAdmin || credits.is_premium) return true;
    if (remaining <= 0) return false;
    const { error } = await supabase
      .from("user_demo_credits")
      .update({ demos_used: credits.demos_used + 1 })
      .eq("user_id", user.id);
    if (error) return false;
    await refresh();
    return true;
  }, [user, credits, remaining, refresh, isAdmin]);

  return { credits, loading, remaining, canUse, consume, refresh, isAdmin };
}
