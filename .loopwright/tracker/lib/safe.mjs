// Text that came from outside is shown as data: one line, printable ASCII, cut short. It need not be a string.
export function safe(value, length = 40) {
  const text = typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
  return text.slice(0, length).replace(/[^ -~]/g, '?');
}
