jest.mock('src/helpers/exp-backoff', () => ({
  exponentialBackoff: jest.fn((fn) => fn()),
}));
