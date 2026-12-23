export function preferredTextColor(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return '#000000';
  const rgb = [1,3,5].map(i => {
    const x = parseInt(hex.slice(i, i+2), 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  const l = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  return (l + .05) / .05 >= 1.05 / (l + .05) ? '#000000' : '#ffffff';
}
