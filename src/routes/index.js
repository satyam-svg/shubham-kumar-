import { Router } from "express";
import { z } from "zod";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { adminAuth } from "../middleware/adminAuth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { validateRequest } from "../middleware/validateRequest.js";
import { paymentProvider } from "../providers/mockPaymentProvider.js";
import {
  createBrand,
  createUser,
  getWallet,
} from "../services/catalogService.js";
import {
  initiateWithProvider,
  runAdvancePayoutJob,
} from "../services/advanceJobService.js";
import {
  createAdvancePayout,
  createWithdrawal,
  listPayouts,
  markPayoutProcessing,
  updatePayoutStatus,
} from "../services/payoutService.js";
import {
  createSale,
  listSales,
  reconcileSale,
} from "../services/saleService.js";

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ObjectId");
const idParams = z.object({ id: objectId });

router.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

router.post(
  "/users",
  validateRequest(
    z.object({
      body: z.object({
        name: z.string().trim().min(1).max(100),
        email: z.string().email(),
      }),
      params: z.object({}),
      query: z.object({}),
    }),
  ),
  asyncHandler(async (request, response) => {
    const user = await createUser(request.validated.body);
    response.status(201).json({ data: user });
  }),
);

router.post(
  "/brands",
  adminAuth,
  validateRequest(
    z.object({
      body: z.object({ name: z.string().trim().min(1).max(100) }),
      params: z.object({}),
      query: z.object({}),
    }),
  ),
  asyncHandler(async (request, response) => {
    const brand = await createBrand(request.validated.body);
    response.status(201).json({ data: brand });
  }),
);

router.post(
  "/sales",
  validateRequest(
    z.object({
      body: z.object({
        externalReference: z.string().trim().min(1).max(100),
        userId: objectId,
        brandId: objectId,
        earningPaise: z.number().int().nonnegative(),
      }),
      params: z.object({}),
      query: z.object({}),
    }),
  ),
  asyncHandler(async (request, response) => {
    const sale = await createSale(request.validated.body);
    response.status(201).json({ data: sale });
  }),
);

router.get(
  "/users/:id/sales",
  validateRequest(
    z.object({
      body: z.any(),
      params: idParams,
      query: z.object({
        status: z.enum(["pending", "approved", "rejected"]).optional(),
      }),
    }),
  ),
  asyncHandler(async (request, response) => {
    const sales = await listSales(
      request.validated.params.id,
      request.validated.query.status,
    );
    response.json({ data: sales });
  }),
);

router.get(
  "/users/:id/wallet",
  validateRequest(
    z.object({ body: z.any(), params: idParams, query: z.object({}) }),
  ),
  asyncHandler(async (request, response) => {
    response.json({ data: await getWallet(request.validated.params.id) });
  }),
);

router.get(
  "/users/:id/ledger",
  validateRequest(
    z.object({ body: z.any(), params: idParams, query: z.object({}) }),
  ),
  asyncHandler(async (request, response) => {
    const entries = await LedgerEntry.find({
      userId: request.validated.params.id,
    })
      .sort({ createdAt: -1 })
      .lean();
    response.json({ data: entries });
  }),
);

router.get(
  "/users/:id/payouts",
  validateRequest(
    z.object({ body: z.any(), params: idParams, query: z.object({}) }),
  ),
  asyncHandler(async (request, response) => {
    response.json({
      data: await listPayouts(request.validated.params.id),
    });
  }),
);

router.post(
  "/users/:id/advance-payouts",
  adminAuth,
  validateRequest(
    z.object({ body: z.any(), params: idParams, query: z.object({}) }),
  ),
  asyncHandler(async (request, response) => {
    const payout = await createAdvancePayout(
      request.validated.params.id,
      request.header("idempotency-key") || undefined,
    );
    const processingPayout = await initiateWithProvider(payout);
    response.status(201).json({ data: processingPayout });
  }),
);

router.post(
  "/users/:id/withdrawals",
  validateRequest(
    z.object({
      body: z.object({ amountPaise: z.number().int().positive() }),
      params: idParams,
      query: z.object({}),
    }),
  ),
  asyncHandler(async (request, response) => {
    const payout = await createWithdrawal(
      request.validated.params.id,
      request.validated.body.amountPaise,
      request.header("idempotency-key"),
    );
    if (payout.status !== "initiated") {
      return response.status(200).json({ data: payout });
    }
    const providerResult = await paymentProvider.initiate({
      payoutId: payout._id.toString(),
      amountPaise: payout.amountPaise,
      idempotencyKey: payout.idempotencyKey,
    });
    const processingPayout = await markPayoutProcessing(
      payout._id,
      providerResult.providerReference,
    );
    return response.status(201).json({ data: processingPayout });
  }),
);

router.post(
  "/admin/sales/:id/reconcile",
  adminAuth,
  validateRequest(
    z.object({
      body: z.object({ status: z.enum(["approved", "rejected"]) }),
      params: idParams,
      query: z.object({}),
    }),
  ),
  asyncHandler(async (request, response) => {
    const sale = await reconcileSale(
      request.validated.params.id,
      request.validated.body.status,
    );
    response.json({ data: sale });
  }),
);

router.post(
  "/admin/jobs/advance-payouts",
  adminAuth,
  asyncHandler(async (_request, response) => {
    response.json({ data: await runAdvancePayoutJob() });
  }),
);

router.post(
  "/webhooks/payment-provider",
  validateRequest(
    z.object({
      body: z.object({
        payoutId: objectId,
        status: z.enum([
          "processing",
          "succeeded",
          "failed",
          "rejected",
          "cancelled",
        ]),
        failureReason: z.string().max(500).optional(),
      }),
      params: z.object({}),
      query: z.object({}),
    }),
  ),
  asyncHandler(async (request, response) => {
    const payout = await updatePayoutStatus(
      request.validated.body.payoutId,
      request.validated.body.status,
      request.validated.body.failureReason,
    );
    response.json({ data: payout });
  }),
);

export default router;
