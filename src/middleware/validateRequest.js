export const validateRequest = (schema) => (request, _response, next) => {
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
