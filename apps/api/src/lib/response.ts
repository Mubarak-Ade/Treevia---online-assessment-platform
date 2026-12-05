import { Response } from 'express';

export interface SuccessResponse<T> {
    success: true;
    data: T;
}

export const respond = <T>(res: Response, statusCode: number, data: T): void => {
    const body: SuccessResponse<T> = { success: true, data };
    res.status(statusCode).json(body);
};
