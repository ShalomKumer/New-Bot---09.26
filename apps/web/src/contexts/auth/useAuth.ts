import { useContext } from 'react';
import { AuthContext } from './authContext.js';
import type { AuthContextValue } from './types.js';

/** The session of the app: who is signed in and what can be asked of the API about it. Only inside an `AuthProvider`. */
export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);
  if (context === undefined) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
