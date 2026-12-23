export function phoneInputDigits(value: string) {
  let digits = value.replace(/\D/g, "");
  if (value.trim().startsWith("+998") || (digits.length === 12 && digits.startsWith("998"))) {
    digits = digits.slice(3);
  }
  return digits.slice(0, 9);
}

export function formatPhoneInput(value: string) {
  const digits = phoneInputDigits(value);
  return (digits ? `(${digits.slice(0, 2)}` : "")
    + (digits.length >= 2 ? ")" : "")
    + (digits.length > 2 ? ` ${digits.slice(2, 5)}` : "")
    + (digits.length > 5 ? `-${digits.slice(5, 7)}` : "")
    + (digits.length > 7 ? `-${digits.slice(7, 9)}` : "");
}

export function formatPhoneNumber(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 9 || (digits.length === 12 && digits.startsWith("998"))) {
    return `+998 ${formatPhoneInput(value)}`;
  }
  return value;
}
