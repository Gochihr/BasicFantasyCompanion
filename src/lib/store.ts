import { useEffect, useState } from 'react';
import { dbGet, dbPut } from './db';

/** A small persisted global value (kept in IndexedDB under kv/<key>). */
export function createStore<T>(key: string, initial: T) {
  let value = initial;
  let loaded = false;
  // Changes made before the saved value finishes loading are replayed on top of it.
  const pending: ((prev: T) => T)[] = [];
  const listeners = new Set<(v: T) => void>();
  const ready = dbGet<T>('kv', key).then((v) => {
    if (v !== undefined) value = v;
    for (const fn of pending) value = fn(value);
    loaded = true;
    if (pending.length) dbPut('kv', key, value);
    pending.length = 0;
    listeners.forEach((l) => l(value));
  });

  function get() {
    return value;
  }
  function set(next: T | ((prev: T) => T)) {
    const fn = typeof next === 'function' ? (next as (p: T) => T) : () => next;
    value = fn(value);
    if (!loaded) {
      pending.push(fn);
      listeners.forEach((l) => l(value));
      return;
    }
    listeners.forEach((l) => l(value));
    dbPut('kv', key, value);
  }
  function subscribe(fn: (v: T) => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }
  function useValue(): [T, typeof set, boolean] {
    const [v, setV] = useState(value);
    const [isLoaded, setLoaded] = useState(loaded);
    useEffect(() => {
      setV(value);
      setLoaded(loaded);
      return subscribe((nv) => {
        setV(nv);
        setLoaded(true);
      });
    }, []);
    return [v, set, isLoaded];
  }
  return { get, set, subscribe, useValue, ready };
}
