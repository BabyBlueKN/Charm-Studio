export interface StandIn {
  settings: { url: string; token: string; pricePerHour: number; gpu: string; startedAt: string };
  seen: { method: string; url: string; sent: Record<string, unknown> }[];
  /** Can be changed while it runs. `until`: the seconds it was told that it may still run. */
  how: { silent: boolean; /** RunPod refuses to remove it. */ refuse: boolean; /** Done while it is asked to go. */ meanwhile: (() => void) | null; gone: boolean; until: number | null; workMs: number; fail: string };
  end(): Promise<void>;
}
export function standIn(o: { model: Uint8Array; loadMs?: number; workMs?: number; fail?: string; old?: boolean }): Promise<StandIn>;
