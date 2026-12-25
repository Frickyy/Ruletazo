import { useState } from "react";

/** Preferencia guardada en este navegador (true/false). */
export function useStoredFlag(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored === null ? initial : stored === "true";
    } catch {
      return initial;
    }
  });
  const update = (next) => {
    setValue(next);
    try {
      localStorage.setItem(key, String(next));
    } catch {
      /* almacenamiento bloqueado: la preferencia dura mientras la página esté abierta */
    }
  };
  return [value, update];
}
