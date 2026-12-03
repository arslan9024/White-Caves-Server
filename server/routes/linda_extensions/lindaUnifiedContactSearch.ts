export function searchContactsInDB(q: string, contacts: any[]) {
  return contacts.filter((c: any) => c.name?.includes(q) || c.phone?.includes(q));
}
export default searchContactsInDB;
