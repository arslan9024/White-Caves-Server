/**
 * Fallback shim for GoogleContactsBridge when running inside White-Caves-Server.
 */
export class GoogleContactsBridge {
  [key: string]: any;

  async initialize(): Promise<void> {}

  async fetchContacts(..._args: any[]): Promise<any[]> {
    return [];
  }

  async searchContacts(..._args: any[]): Promise<any[]> {
    return [];
  }

  async getContact(..._args: any[]): Promise<any> {
    return null;
  }
}

export default GoogleContactsBridge;
