export type { Logger } from 'pino';
export type { LoggerOptions } from './logger.js';
export { createLogger, defaultLogger, withCorrelationId } from './logger.js';
export type {
  TelemetryCounter,
  TelemetryGauge,
  TelemetryHistogram,
  TelemetryMeter,
  TelemetryProvider,
  TelemetrySpan,
  TelemetryTracer,
} from './telemetry.js';
export {
  createTaskCounter,
  createTaskDurationHistogram,
  getMeter,
  getTelemetryProvider,
  getTracer,
  NoopSpan,
  setTelemetryProvider,
  withTaskSpan,
} from './telemetry.js';
