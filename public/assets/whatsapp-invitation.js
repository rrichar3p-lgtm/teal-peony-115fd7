export function whatsappInvitation(value) {
  if (typeof value !== 'string' || value.length > 512) return null;
  const match = /^https:\/\/chat\.whatsapp\.com\/([\w-]{1,128})\/?(?:\?[^#\s]*)?$/i.exec(value.trim());
  return match ? `https://chat.whatsapp.com/${match[1]}` : null;
}
