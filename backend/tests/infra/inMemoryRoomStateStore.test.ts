import { InMemoryRoomStateStore } from "../../src/infra/state/inMemoryRoomStateStore.js";
import { describeRoomStateStoreContract } from "./roomStateStoreContract.js";

describeRoomStateStoreContract("InMemoryRoomStateStore", () => new InMemoryRoomStateStore());
