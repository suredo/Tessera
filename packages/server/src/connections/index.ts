// Docs: docs/code/server/connections.md
// Connections to outside services that the person adds; their keys stay here (CAP-02, ADR 0015).
export {
  addConnection,
  allowWrites,
  listConnections,
  removeConnection,
  takeBackWrites,
  writesAllowed,
} from "./connections.ts";
export { addMediaAddress, mediaAddressOffer, type MediaAddressOffer } from "./media-address.ts";
export {
  ConnectionRefusal,
  recentRequests,
  imageThroughConnection,
  pageThroughConnection,
  requestThroughConnection,
  type ConnectionImage,
  CONNECTION_REQUESTS_KEPT,
  type ConnectionRequestOptions,
} from "./requests.ts";
export type { Connection, ConnectionInput } from "@tessera/contracts";
