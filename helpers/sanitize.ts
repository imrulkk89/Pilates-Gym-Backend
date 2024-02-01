export const exclude = (object: any, ...keys: any[]) => {
  for (const key of keys) {
    delete object[key];
  }
  return object;
};
