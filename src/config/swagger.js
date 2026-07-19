import swaggerJsdoc from "swagger-jsdoc";

const money = {
  type: "integer",
  description: "Amount in paise (₹1 = 100 paise)",
  example: 4000,
};

export const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: "3.0.3",
    info: {
      title: "User Payout Management API",
      version: "1.0.0",
      description:
        "Affiliate advance payouts, reconciliation, withdrawals and failed payout recovery.",
    },
    servers: [{ url: "http://localhost:3000/api/v1" }],
    components: {
      securitySchemes: {
        AdminApiKey: { type: "apiKey", in: "header", name: "x-admin-api-key" },
        IdempotencyKey: {
          type: "apiKey",
          in: "header",
          name: "Idempotency-Key",
        },
      },
      schemas: {
        SaleInput: {
          type: "object",
          required: ["externalReference", "userId", "brandId", "earningPaise"],
          properties: {
            externalReference: { type: "string", example: "ORDER-1001" },
            userId: { type: "string" },
            brandId: { type: "string" },
            earningPaise: money,
          },
        },
        WithdrawalInput: {
          type: "object",
          required: ["amountPaise"],
          properties: { amountPaise: money },
        },
        Error: {
          type: "object",
          properties: {
            error: {
              type: "object",
              properties: {
                code: { type: "string" },
                message: { type: "string" },
              },
            },
          },
        },
      },
    },
    paths: {
      "/health": {
        get: {
          summary: "Health check",
          responses: { 200: { description: "Service is healthy" } },
        },
      },
      "/users": {
        post: {
          summary: "Create user and wallet",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    email: { type: "string", format: "email" },
                  },
                },
              },
            },
          },
          responses: { 201: { description: "User created" } },
        },
      },
      "/brands": {
        post: {
          summary: "Create brand",
          security: [{ AdminApiKey: [] }],
          responses: { 201: { description: "Brand created" } },
        },
      },
      "/sales": {
        post: {
          summary: "Record a pending affiliate sale",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/SaleInput" },
              },
            },
          },
          responses: { 201: { description: "Sale created" } },
        },
      },
      "/users/{id}/advance-payouts": {
        post: {
          summary: "Create an idempotent 10% advance payout",
          security: [{ AdminApiKey: [] }],
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            201: { description: "Advance payout initiated" },
            409: { description: "No eligible pending sales" },
          },
        },
      },
      "/admin/sales/{id}/reconcile": {
        post: {
          summary: "Approve or reject a pending sale",
          security: [{ AdminApiKey: [] }],
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    status: { type: "string", enum: ["approved", "rejected"] },
                  },
                },
              },
            },
          },
          responses: { 200: { description: "Sale reconciled" } },
        },
      },
      "/users/{id}/withdrawals": {
        post: {
          summary: "Withdraw available balance",
          security: [{ IdempotencyKey: [] }],
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/WithdrawalInput" },
              },
            },
          },
          responses: {
            201: { description: "Withdrawal initiated" },
            429: { description: "24-hour cooldown active" },
          },
        },
      },
      "/webhooks/payment-provider": {
        post: {
          summary: "Apply a provider payout status",
          responses: { 200: { description: "Status applied idempotently" } },
        },
      },
    },
  },
  apis: [],
});
