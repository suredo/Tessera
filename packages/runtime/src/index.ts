// Docs: docs/code/runtime/package.md
// @tessera/runtime: the sandboxed runtime that runs generated tools, framework-free (RUN-01).
export const packageName = "@tessera/runtime";
export {
  BridgeError,
  clockReading,
  daysLater,
  sampleAnswer,
  placeholderImage,
  openInNewTab,
  pageHasActivation,
  PLACEHOLDER_IMAGE,
  SAMPLE_PICK,
  chooseFileInPage,
  saveInPage,
  serveBridge,
  systemClock,
  type BridgeOptions,
  type BridgeTool,
  type ChosenFile,
  type PickedBytes,
  type SaveOffer,
  type DataCallContext,
  type DataHandlers,
  type HostClock,
  type ServedBridge,
} from "./bridge.ts";
export {
  entryTexts,
  firstSightCheck,
  fold,
  isoWeek,
  pastDates,
  statedEntries,
} from "./first-sight.ts";
export {
  driveTool,
  smokeCheck,
  stubCheck,
  type DriveReport,
  type SmokeReport,
  type CheckContext,
  type CheckOutcome,
  type VerificationCheck,
} from "./checks.ts";
export { profileCheck } from "./profile-checks.ts";
export { acceptanceChecks } from "./acceptance-check.ts";
export { mediaOrigins, TOOL_CSP, TOOL_SANDBOX, toolCsp, wrapperCsp } from "./csp.ts";
export { serverData, type Send } from "./server-data.ts";
export { serverActivation, type Activate } from "./server-activation.ts";
export {
  stageCandidate,
  type Candidate,
  type StagingOptions,
  type StagingResult,
} from "./staging.ts";
export {
  allowFit,
  FIT_CHANGES,
  FIT_HEIGHT_PROPERTY,
  FIT_MAX_PX,
  FIT_QUIET_MS,
  mountTool,
  NEW_FIT,
  nextFit,
  settleFit,
  WATCHDOG_DEFAULTS,
  type Fit,
  type MountedTool,
  type MountEvent,
  type WatchdogOptions,
} from "./host.ts";
export { createRuntime, type RuntimeState, type ToolRuntime } from "./runtime.ts";
export {
  APP_HOST,
  HELLO_MESSAGE,
  MAX_RESTARTS,
  MOUNT_MESSAGE,
  PORT_MESSAGE,
  TOOL_FRAME_PERMISSIONS,
  RUNTIME_HOST,
  runtimeOriginFor,
  TOOL_EVENTS,
  type DriveField,
  type DriveResult,
  type DriveStep,
  type ToolEvent,
} from "./protocol.ts";
