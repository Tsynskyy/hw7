import { NextFunction, Request, Response, Router } from 'express';
import * as reservation from '../services/reservation.service';

export const internalRouter = Router();

internalRouter.post('/reservations', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { items, promo_code } = req.body as { items: reservation.ReserveItem[]; promo_code?: string | null };
    const result = await reservation.reserve(items, promo_code ?? null);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

internalRouter.post('/repricings', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { release_items, reserve_items, promo_code_id } = req.body as {
      release_items: reservation.ReserveItem[];
      reserve_items: reservation.ReserveItem[];
      promo_code_id?: string | null;
    };
    const result = await reservation.reprice(release_items, reserve_items, promo_code_id ?? null);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

internalRouter.post('/releases', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { items, promo_code_id } = req.body as { items: reservation.ReserveItem[]; promo_code_id?: string | null };
    await reservation.release(items, promo_code_id ?? null);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
