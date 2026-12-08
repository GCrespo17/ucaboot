import { InMemoryRoomLock } from "../../src/infra/state/inMemoryRoomLock.js";
import { describeRoomLockContract } from "./roomLockContract.js";

describeRoomLockContract("InMemoryRoomLock", () => new InMemoryRoomLock());
