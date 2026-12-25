/** Database và API dùng giờ thập phân; solver và mọi phép cộng dùng phút nguyên để không lệch số lẻ. */
export const toMinutes = (hours: number): number => Math.round(hours * 60);
export const toHours = (minutes: number): number => Math.round((minutes / 60) * 100) / 100;
export const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);
