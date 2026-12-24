import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { config } from '../lib/config';
import { prisma } from '../lib/prisma';

export const AUTH_COOKIE_NAME = 'stoploss_token';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  groupIds: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export interface JwtPayload {
  sub: number;
  email: string;
  role: UserRole;
}

export function signAuthToken(user: { id: number; email: string; role: UserRole }): string {
  const payload: JwtPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
  };
  return jwt.sign(payload, config.JWT_SECRET, { expiresIn: '12h' });
}

export function extractToken(req: Request): string | null {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const token = extractToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const decoded = jwt.verify(token, config.JWT_SECRET) as unknown as JwtPayload;
    const user = await prisma.user.findUnique({
      where: { id: Number(decoded.sub) },
      include: { userGroups: { select: { groupId: true } } },
    });

    if (!user) {
      res.status(401).json({ error: 'Invalid session.' });
      return;
    }

    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      groupIds: user.userGroups.map((ug) => ug.groupId),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export function requireAnalyst(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.user.role !== 'analyst') {
    res.status(403).json({ error: 'Analyst role required.' });
    return;
  }
  next();
}

export function canAccessGroup(user: AuthUser, groupId: string): boolean {
  if (user.role === 'analyst') return true;
  return user.groupIds.includes(groupId.toUpperCase());
}
