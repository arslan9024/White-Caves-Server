export const whatsappDeepLinkUrl = (phone: string, text: string): string =>
  `https://wa.me/${phone}?text=${text}`;
