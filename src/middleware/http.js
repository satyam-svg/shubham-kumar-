import { ZodError } from "zod";
import { AppError } from "../utils/errors.js";

export const asyncHandler = (handler) => (request, response, next) =>
  Promise.resolve(handler(request, response, next)).catch(next);

export const validate = (schema) => (request, _response, next) => {
  try {
    request.validated = schema.parse({
      body: request.body,
      params: request.params,
      query: request.query,
    });
    next();
  } catch (error) {
    next(error);
  }
};

export function adminAuth(request, _response, next) {
  const expected = process.env.ADMIN_API_KEY;
  if (expected && request.header("x-admin-api-key") !== expected) {
    return next(new AppError(401, "UNAUTHORIZED", "Invalid admin API key"));
  }
  return next();
}

export function notFoundHandler(_request, _response, next) {
  next(new AppError(404, "ROUTE_NOT_FOUND", "Route was not found"));
}

export function errorHandler(error, request, response, _next) {
  void _next;
  request.log?.error({ err: error }, "request failed");

  if (error instanceof ZodError) {
    return response.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: error.issues,
      },
    });
  }
  if (error?.name === "CastError") {
    return response.status(400).json({
      error: { code: "INVALID_ID", message: "Invalid resource identifier" },
    });
  }
  if (error?.code === 11000) {
    return response.status(409).json({
      error: { code: "DUPLICATE_RESOURCE", message: "Resource already exists" },
    });
  }

  const status = error.statusCode ?? 500;
  return response.status(status).json({
    error: {
      code: error.code ?? "INTERNAL_ERROR",
      message: status === 500 ? "An unexpected error occurred" : error.message,
      ...(error.details ? { details: error.details } : {}),
    },
  });
}
