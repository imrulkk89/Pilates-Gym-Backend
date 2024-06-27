const timeToMinutes = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

export const getTimeDifference = (
  startTime: string,
  endTime: string,
): number => {
  // Convert both times to minutes since midnight
  const startMinutes = timeToMinutes(startTime);
  const endMinutes = timeToMinutes(endTime);

  // Calculate the difference
  const difference = endMinutes - startMinutes;

  // Return the difference
  return difference;
};
