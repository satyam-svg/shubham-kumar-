export default {
  testEnvironment: "node",
  transform: {},
  testMatch: ["**/tests/**/*.test.js"],
  testTimeout: 120000,
  collectCoverageFrom: ["src/**/*.js", "!src/server.js"],
};
