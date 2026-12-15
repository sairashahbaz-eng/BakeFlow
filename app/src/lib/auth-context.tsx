import { useCallback, useEffect, useState, type ReactNode } from "react";
import { fetchMe, type MeData } from "./api.ts";
import { authClient } from "./auth-client.ts";
import { AuthContext } from "./auth-hook.ts";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<MeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshMe = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await fetchMe();
      setMe(next);
      return next;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to verify session.";
      setError(message);
      setMe(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    await authClient.signOut();
    setMe(null);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchMe(controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) {
          setMe(next);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Failed to verify session.");
        setMe(null);
        setLoading(false);
      });
    return () => controller.abort();
  }, []);

  return (
    <AuthContext.Provider value={{ me, loading, error, refreshMe, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}
