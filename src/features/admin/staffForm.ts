export function createStaffPayload(
  name: string,
  phone: string,
  password: string,
  editing: boolean,
) {
  const trimmedName = name.trim();
  if (!trimmedName || trimmedName.length > 100)
    throw new Error("Xodimning ism-familiyasini kiriting (100 belgigacha).");
  const digits = phone.replace(/[\s()+-]/g, "");
  if (!/^(?:998)?\d{9}$/.test(digits))
    throw new Error("Telefon raqamini to'liq kiriting: +998 va 9 ta raqam.");
  const bytes = Array.from(password).reduce((total, character) => {
    const code = character.codePointAt(0)!;
    return (
      total + (code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4)
    );
  }, 0);
  if (
    (!editing || password) &&
    (Array.from(password).length < 5 || bytes > 72)
  ) {
    throw new Error(
      "Parol kamida 5 belgi va UTF-8 formatida ko'pi bilan 72 bayt bo'lishi kerak.",
    );
  }
  return {
    name: trimmedName,
    phoneNumber: digits.length === 9 ? `+998${digits}` : `+${digits}`,
    ...(password ? { password } : {}),
  };
}
