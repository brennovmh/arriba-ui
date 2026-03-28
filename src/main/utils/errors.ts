import type { AppError } from '../../shared/types';

export class UserFacingError extends Error {
  public readonly details: AppError;

  constructor(details: AppError) {
    super(details.userMessage);
    this.details = details;
    this.name = 'UserFacingError';
  }
}
