import { useCallback, useEffect, useRef, useState } from "react";

/** Ignore obsolete responses when filters, account or route change. */
export function useAsyncData<T>(loader: () => Promise<T>, dependencies: unknown[] = []) {
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const generation = useRef(0);
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const requestId = ++generation.current;
    setLoading(true);
    setError(null);
    try {
      const result = await loaderRef.current();
      if (requestId === generation.current) setData(result);
    } catch (reason) {
      if (requestId === generation.current) setError(reason instanceof Error ? reason.message : "Произошла ошибка");
    } finally {
      if (requestId === generation.current) setLoading(false);
    }
  }, dependencies);
  useEffect(() => {
    setData(null);
    let active = true;
    void Promise.resolve().then(() => { if (active) return reload(); });
    return () => { active = false; generation.current++; };
  }, [reload]);
  return { data, loading, error, reload, setData };
}
export const useResource = useAsyncData;
