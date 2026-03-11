export const freezeTime = (isoDate = '2030-01-01T00:00:00.000Z') => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(isoDate));
  });

  afterEach(() => {
    jest.useRealTimers();
  });
};
