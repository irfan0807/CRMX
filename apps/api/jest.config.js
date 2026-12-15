/** Integration tests run against a real MongoDB (see test/README.md). */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  testTimeout: 30000,
  // Tests share one database; run files one at a time.
  maxWorkers: 1,
};
