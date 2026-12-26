import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  profileId?: number;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authentication token' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    const errCode =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    const errMsg = error instanceof Error ? error.message : String(error || '');
    const isAudienceMismatch =
      errCode === 'auth/argument-error' ||
      errMsg.includes('incorrect "aud"') ||
      errMsg.includes('audience');

    if (isAudienceMismatch) {
      console.warn('Firebase ID token project mismatch; asking client to sign in again.');
      res.status(401).json({
        error: 'Your session belonged to a different Firebase project. Please sign in again.',
        code: 'SESSION_MISMATCH',
      });
      return;
    }

    console.warn('Firebase ID token verification failed:', errCode || errMsg);
    res.status(401).json({
      error: 'Unauthorized: Invalid or expired token',
      code: errCode || 'INVALID_TOKEN',
    });
  }
};
