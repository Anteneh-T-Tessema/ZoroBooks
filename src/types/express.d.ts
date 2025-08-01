import { Request } from 'express';

declare global {
  namespace Express {
    interface Request {
      user?: {
        organizationId: string;
        userId: string;
        email?: string;
        roles?: string[];
      };
      sessionID?: string;
    }
  }
}