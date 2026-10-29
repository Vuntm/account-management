import { useEffect, useState } from 'react';
import { getAuth, watchAuth, type User } from './api';

/** undefined while loading, null when logged out. */
export function useAuth() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => {
    getAuth().then((a) => setUser(a?.user ?? null));
    return watchAuth((a) => setUser(a?.user ?? null));
  }, []);
  return user;
}
