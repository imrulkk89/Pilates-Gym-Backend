export const formatDateToStr = (date: Date) => {
  const year = date.getFullYear(); // Get the full year (YYYY)
  const month = String(date.getMonth() + 1).padStart(2, '0'); // Get the month (MM) and pad with leading zero if needed
  const day = String(date.getDate()).padStart(2, '0'); // Get the day of the month (DD) and pad with leading zero if needed

  // Construct the YYYY-MM-DD formatted date string
  const formattedDate = `${year}-${month}-${day}`;

  return formattedDate;
};
