import { ZodError } from "zod";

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
