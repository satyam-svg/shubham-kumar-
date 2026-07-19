import { AppError } from "../utils/errors.js";

export function adminAuth(request, _response, next) {
  const expected = process.env.ADMIN_API_KEY;
  if (expected && request.header("x-admin-api-key") !== expected) {
    return next(new AppError(401, "UNAUTHORIZED", "Invalid admin API key"));
  }
  return next();
}
