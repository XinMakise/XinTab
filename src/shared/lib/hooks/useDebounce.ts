import { useEffect, useRef, useCallback } from "react";

export function useDebouncedCallback<TArgs extends unknown[]>(
  callback: (...args: TArgs) => void,
  delay: number,
): (...args: TArgs) => void {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingArgsRef = useRef<TArgs | null>(null);
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      if (pendingArgsRef.current) {
        const args = pendingArgsRef.current;
        pendingArgsRef.current = null;
        callbackRef.current(...args);
      }
    };
  }, []);

  const debouncedCallback = useCallback(
    (...args: TArgs) => {
      pendingArgsRef.current = args;
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current);
      }
      timeoutRef.current = setTimeout(() => {
        timeoutRef.current = null;
        const pendingArgs = pendingArgsRef.current;
        pendingArgsRef.current = null;
        if (pendingArgs) callbackRef.current(...pendingArgs);
      }, delay);
    },
    [delay],
  );

  return debouncedCallback;
}
