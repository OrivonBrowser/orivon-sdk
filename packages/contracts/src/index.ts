// The single import site for the Orivon capability surface. Consumers import
// from here, never from a sibling directly, so the internal file split can
// change without touching any stream.
//
// This directory references only its own siblings -- no electron, no node:*,
// no package -- and emits almost no runtime code; ./limits.js, ./standards.js,
// ./pay.js, ./mark.js, ./integrations.js and ./ipc.js hold the only runtime values. See
// scripts/guards/contracts-pure.mjs and
// docs/planning/repo-and-parallel-work-design.md Part B.
//
// The two specifications this transcribes are the highest-care artefacts in
// the repository (ADR-0002): docs/architecture/capability-api.md and
// docs/architecture/handle-contracts.md. The Electron shell beneath this
// surface is disposable; this interface is not.
//
// Reading order for someone new: errors -> handles -> manifest -> embed ->
// integrations -> account-descriptors -> integration-protocols -> name-gateways -> integration-search -> capability-api -> app -> trust -> fetch -> installed -> mark ->
// standards -> resolve -> ask -> pay -> integration-host -> devices. Those are the product surface; ./limits.ts, ./standards.ts, ./pay.ts, ./mark.ts,
// ./integrations.ts and ./ipc.ts hold its runtime values, and this file re-exports all of them.

export type { OrivonErrorCode, OrivonError } from './errors.ts'

export type {
  Handle,
  TcpSocket,
  SecureTcpSocket,
  SecureHandshake,
  PeerCertificate,
  TcpServer,
  UdpSocket,
  UdpMulticast,
  GroupOptions,
  Datagram,
  SendRefusal,
  LookupAddress,
  FileHandle,
  FileStat,
  DirectoryEntry,
  DirectoryHandle,
  FolderChange,
  FolderWatch,
  FolderWatchOptions,
  IdentityHandle,
  WebContext
} from './handles.ts'

export type {
  Manifest,
  Capabilities,
  NetCapability,
  TcpCapability,
  UdpCapability,
  BindScopes,
  HttpsCapability,
  FsCapability,
  IdCapability,
  WebCapability,
  MediaCapability,
  ClipboardCapability,
  SecretsCapability,
  TrustCapability,
  FetchCapability,
  IntegrationsCapability,
  InstallCapability,
  Grant,
  GrantId,
  CapabilityKind,
  PackageInfo,
  Pattern
} from './manifest.ts'

export type { EmbedCapability } from './embed.ts'

export type {
  IntegrationType,
  IntegrationHosting,
  IntegrationUse,
  IntegrationBase,
  CryptoIntegration,
  AddressListIntegration,
  PaymentIntegration,
  NetworkNodeIntegration,
  TunnelIntegration,
  NameCallShape,
  NameCallArg,
  NameCallRead,
  NameCallFunction,
  NameCallContract,
  NameResolutionIntegration,
  DataGatheringIntegration,
  Web3ScoreIntegration,
  ExtensionIntegration,
  LibraryIntegration,
  StandardIntegration,
  CatalogueIntegration,
  DashboardIntegration,
  LinkSchemeIntegration,
  AiAgentIntegration,
  Integration,
  IntegrationWidget
} from './integrations.ts'
export { INTEGRATION_TYPES, INTEGRATION_LIMITS, PACKAGE_LIMITS, NETWORK_CAPABILITIES, NETWORK_FREE_TYPES } from './integrations.ts'

export type {
  AccountAlgorithm,
  AccountKey,
  AccountContext,
  AccountDescriptor,
  AccountIntegration
} from './account-descriptors.ts'

export type { CallRow, LoadRowDeclaration, ProtocolIntegration } from './integration-protocols.ts'
export { LOAD_ROW_LIMITS } from './integration-protocols.ts'

export type { NameGateway } from './name-gateways.ts'

export type { SearchIntegration } from './integration-search.ts'
export { SEARCH_KEYWORD_PATTERN } from './integration-search.ts'

export type { OrivonFs } from './fs.ts'

export type {
  Orivon,
  OrivonNet,
  OrivonId,
  OrivonWeb,
  EmbedPopup,
  EmbedDownload,
  EmbedEventMap,
  WebContextOptions,
  OrivonSecrets,
  ConnectOptions,
  IpFamily,
  ListenAddress,
  OutgoingPort,
  ResolveOptions,
  DnsRecord,
  DnsRecordType,
  SecureConnectOptions,
  SecureListenOptions,
  BindScope
} from './capability-api.ts'

export type {
  AcceptedHandshake,
  AcceptedSecureSocket,
  SecureTcpServer
} from './secure-listen.ts'

export type { OrivonApp, OrivonSite, CapabilityRequest } from './app.ts'

export type { OrivonTrust, WebsiteScore } from './trust.ts'

export type { OrivonFetch, OrivonFetchInit, OrivonFetchResponse } from './fetch.ts'

export type { InstallOutcome, InstallRequest, InstalledPackage, OrivonIntegrations } from './installed.ts'

export type {
  OrivonMarkAttributes,
  MarkId,
  MarkSize,
  MarkGrade,
  AddedMark,
  MarkResult,
  MarkEventMap
} from './mark.ts'
export { MARK_LIMITS } from './mark.ts'

export type {
  PaymentAmount,
  PaymentAccept,
  PaymentRequest,
  PaymentStatus,
  PaymentReceipt,
  PaymentHandle,
  OrivonPay
} from './pay.ts'
export { PAY_LIMITS } from './pay.ts'

export type {
  StandardCode,
  UseOptions,
  OtherRecordsWord,
  CodeHandle,
  CodeStream,
  UseResult,
  OrivonUse,
  OrivonGetStandards
} from './standards.ts'
export { BUDGET_REASON, USE_LIMITS } from './standards.ts'

export type { OrivonResolve, ResolvedRecord } from './resolve.ts'

export type { OrivonAskAddress, OrivonAskAddresses, OrivonAskCrypto, SharedAddress } from './ask.ts'

export { AGENT_MODES, AGENT_PLAN_LIMITS } from './integration-host.ts'
export type {
  AgentMode,
  AgentPlanStep,
  OrivonAgentHost,
  OrivonIntegrationHost,
  OrivonRouterPort,
  RouterMapping,
  IntegrationCallContext,
  IntegrationFunction,
  IntegrationImplementation,
  TunnelTarget,
  TunnelStream,
  TunnelOpener
} from './integration-host.ts'

export type { DevicesCapability, HidDeviceFilter } from './devices.ts'
export type { ResourcesCapability } from './resources.ts'
export type { ConsentGranularity } from './consent.ts'

export type { LanPort } from './lan.ts'

export type { Limits } from './limits.ts'
export { LIMITS } from './limits.ts'

export type {
  RequestEnvelope,
  ResponseEnvelope,
  DataMessage,
  CreditMessage,
  StreamEndMessage,
  WriteMessage,
  WriteAckMessage,
  WriteFailedMessage,
  WriteEndMessage,
  WriteAbortMessage,
  DatagramMessage,
  DatagramDropMessage,
  DatagramCreditMessage,
  SendMessage,
  SendAckMessage,
  SendFailedMessage,
  AcceptedMessage,
  BrokerToRendererMessage,
  RendererToBrokerMessage,
  PortMessage
} from './ipc.ts'
export {
  CREDIT_COALESCE_BYTES, DATAGRAM_CREDIT_COALESCE, DROP_REPORT_MS,
  WRITE_HEARTBEAT_MS, WRITE_SILENCE_TIMEOUT_MS
} from './ipc.ts'
