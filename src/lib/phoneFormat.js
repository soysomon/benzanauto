// Progressive "(809) 000-0000" mask for 10-digit local phone numbers.
// Strips any non-digit character (letters, symbols, pasted formatting) and
// caps at 10 digits, so the input can never hold anything but a valid-shaped
// number as the user types.
export function formatPhoneInput(value) {
  const digits = String(value ?? '').replace(/\D/g, '').slice(0, 10)
  const len = digits.length

  if (len === 0) return ''
  if (len < 4) return `(${digits}`
  if (len < 7) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`
}

export function getPhoneDigits(formattedOrRaw) {
  return String(formattedOrRaw ?? '').replace(/\D/g, '')
}
