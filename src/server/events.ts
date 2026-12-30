import { EventEmitter } from "events";

type ProjectEvent = {
  type: "board" | "comment" | "project";
  projectId: string;
  at: number;
};

const globalForEvents = globalThis as unknown as { crmEvents?: EventEmitter };
const emitter = globalForEvents.crmEvents ?? new EventEmitter();
emitter.setMaxListeners(100);
globalForEvents.crmEvents = emitter;

function channel(projectId: string) {
  return `project:${projectId}`;
}

export function publishProjectEvent(projectId: string, type: ProjectEvent["type"] = "board") {
  emitter.emit(channel(projectId), { type, projectId, at: Date.now() } satisfies ProjectEvent);
}

export function subscribeProject(projectId: string, listener: (event: ProjectEvent) => void) {
  emitter.on(channel(projectId), listener);
  return () => emitter.off(channel(projectId), listener);
}
