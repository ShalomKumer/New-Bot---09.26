import { createContext } from 'react';
import type { AuthContextValue } from './types.js';

/** The context the auth state travels in; `undefined` outside an `AuthProvider`. */
export const AuthContext = createContext<AuthContextValue | undefined>(undefined);
