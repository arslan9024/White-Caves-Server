export function sumUnreads(chats: any[]): number {
  return chats.reduce((acc: any, c: any) => acc + (c.unreadCount || 0), 0);
}
export default sumUnreads;
