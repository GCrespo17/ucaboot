import type { HostPresence } from "../../domain/ports/HostPresence.js";
import { hostRoomName } from "./roomNames.js";
import type { GameServer } from "./socket.js";

export class SocketHostPresence implements HostPresence {
  constructor(private readonly io: GameServer) {}

  async hasConnectedHost(pin: string): Promise<boolean> {
    const sockets = await this.io.in(hostRoomName(pin)).fetchSockets();
    return sockets.length > 0;
  }
}
