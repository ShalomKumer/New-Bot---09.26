import { z } from 'zod';

export const userRoleSchema = z.enum(['user', 'admin']);
export type UserRole = z.infer<typeof userRoleSchema>;

/** A suspended user keeps their data but every bot of theirs stops trading. */
export const userStatusSchema = z.enum(['active', 'suspended']);
export type UserStatus = z.infer<typeof userStatusSchema>;

export const isAdmin = (role: UserRole): boolean => role === 'admin';
