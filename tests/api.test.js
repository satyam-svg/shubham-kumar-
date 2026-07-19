import request from "supertest";
import app from "../src/app.js";

describe("HTTP API", () => {
  test("exposes a health endpoint", async () => {
    const response = await request(app).get("/api/v1/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  test("returns structured validation errors", async () => {
    const response = await request(app).post("/api/v1/sales").send({
      earningPaise: -1,
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  test("serves interactive API documentation", async () => {
    const response = await request(app).get("/api-docs/");
    expect(response.status).toBe(200);
    expect(response.text).toContain("Swagger UI");
  });
});
