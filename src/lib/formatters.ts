export function formatCurrency(amount: number): string {
  return `PKR ${amount.toLocaleString()}`;
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString();
}
