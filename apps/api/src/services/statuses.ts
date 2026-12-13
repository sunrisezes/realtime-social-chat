export function getStatusExpiryDate(publishedAt: Date) {
  return new Date(publishedAt.getTime() + 24 * 60 * 60 * 1000);
}
