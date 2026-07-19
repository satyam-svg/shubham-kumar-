import { AppError } from "../utils/errors.js";

export function notFoundHandler(_request, _response, next) {
  next(new AppError(404, "ROUTE_NOT_FOUND", "Route was not found"));
}
