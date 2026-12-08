export interface HostPresence {
  hasConnectedHost(pin: string): Promise<boolean>;
}
